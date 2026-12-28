use axum::Router;
use axum::extract::{Path, State};
use axum::http::{HeaderValue, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::any;
use tower_http::services::{ServeDir, ServeFile};

use crate::error::AppError;
use crate::middleware::articles_redirect::hex_value;

/// Fallback header CSP for the static fallback, served only when
/// `csp-header.txt` is unusable (see [`load_csp_header`]).
///
/// Deliberately has no script/style/default directive: the HTML's own CSP is a
/// `<meta http-equiv>` tag with per-build script hashes, and a header CSP is
/// enforced IN ADDITION (the intersection wins), so any script directive here
/// could block the hashed inline scripts. Only the directives a `<meta>` CSP
/// cannot carry (`frame-ancestors`) or that are safe to repeat live here.
pub(crate) const STATIC_CSP: &str = "frame-ancestors 'none'; object-src 'none'; base-uri 'none'";

/// File the frontend build writes next to `index.html`: the exact header value
/// (the page's meta policy plus `; frame-ancestors 'none'`). The build-time
/// guard owns its validation; the server only transports it.
const CSP_HEADER_FILE: &str = "csp-header.txt";

/// Response-extension marker: "this response came from the static service",
/// carrying the `Content-Security-Policy` value to send. Crate-private, so
/// only code in this crate can claim the static policy.
/// `app::security_headers` is the only CSP writer and reads it.
#[derive(Clone)]
pub(crate) struct FromStaticService(pub(crate) HeaderValue);

/// CSP, applied to every response of the static service and keyed on WHERE the
/// response came from, not its `Content-Type`: the response is marked with the
/// policy to send, and `text/html` gets its charset. A 304 carries no
/// `Content-Type` and its headers update the cached response, so a 304 with a
/// weaker CSP would downgrade the cached page; non-SvelteKit HTML would
/// otherwise miss the policy too. This sets no CSP header itself.
///
/// Every HTML page also gets `Cache-Control: no-cache` (#5147): a stored page
/// is revalidated before reuse, so it cannot outlive a deploy. Other files get
/// no `Cache-Control` here.
async fn mark_static_response(
    State(policy): State<HeaderValue>,
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> Response {
    let uri = request.uri().clone();
    let mut response = next.clone().run(request).await;
    // A 304 names no `Content-Type`. An unconditional GET of the same URI asks
    // the file service what the revalidated copy is, so its resolution of the
    // path is not repeated here. GET even for a HEAD: the two resolve
    // differently for a NUL byte and for an unreadable file.
    let is_html = if response.status() == StatusCode::NOT_MODIFIED {
        let mut probe = axum::extract::Request::default();
        *probe.uri_mut() = uri;
        has_html_content_type(&next.run(probe).await)
    } else {
        has_html_content_type(&response)
    };
    if is_html {
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    }
    // Exact match only: other content types, and values that already name a
    // charset, are left alone.
    if response
        .headers()
        .get(header::CONTENT_TYPE)
        .is_some_and(|v| v.as_bytes() == b"text/html")
    {
        response.headers_mut().insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/html; charset=utf-8"),
        );
    }
    response.extensions_mut().insert(FromStaticService(policy));
    response
}

/// True for the `text/html` the file service sends, with or without parameters.
fn has_html_content_type(response: &Response) -> bool {
    response
        .headers()
        .get(header::CONTENT_TYPE)
        .is_some_and(|v| v.as_bytes().starts_with(b"text/html"))
}

/// True when a request path names something under `/_app/`, the frontend's
/// build output. The path is read as `ServeDir` reads it: percent-decoded once
/// (an invalid escape stays literal), with leading empty and `.` segments
/// skipped. Some spellings `ServeDir` refuses to resolve count too (`..` or
/// non-UTF-8 after `_app/`, an encoded leading slash), so none of them answers
/// with a page.
fn is_under_app_dir(raw_path: &str) -> bool {
    let decoded = percent_decode_lenient(raw_path);
    let mut segments = decoded
        .split(|&b| b == b'/')
        .skip_while(|s| s.is_empty() || *s == b".");
    // A segment must follow `_app`: bare `/_app` is not under it.
    segments.next() == Some(b"_app".as_slice()) && segments.next().is_some()
}

/// Percent-decoding that keeps a `%` not followed by two hex digits.
fn percent_decode_lenient(path: &str) -> Vec<u8> {
    let mut rest = path.as_bytes();
    let mut out = Vec::with_capacity(rest.len());
    while let Some((&first, tail)) = rest.split_first() {
        let escaped = match (first, tail) {
            (b'%', [hi, lo, ..]) => hex_value(*hi).zip(hex_value(*lo)),
            _ => None,
        };
        match escaped {
            Some((hi, lo)) => {
                out.push(hi << 4 | lo);
                rest = &tail[2..];
            }
            None => {
                out.push(first);
                rest = tail;
            }
        }
    }
    out
}

/// Runs only when no file matched. Under `/_app/` a miss is a missing build
/// file, not a client-side route: answer 404, so a page from an older deploy
/// never receives HTML for one of its modules (#4820). `no-store` keeps a
/// cache from holding the miss under the asset URL.
async fn missing_app_file_is_404(
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> Response {
    if is_under_app_dir(request.uri().path()) {
        return (
            StatusCode::NOT_FOUND,
            [(header::CACHE_CONTROL, "no-store")],
            "Not found",
        )
            .into_response();
    }
    next.run(request).await
}

/// Why `csp-header.txt` was not usable.
#[derive(Debug)]
enum CspHeaderError {
    Unreadable(std::io::Error),
    Empty,
    InvalidHeaderValue(axum::http::header::InvalidHeaderValue),
}

impl std::fmt::Display for CspHeaderError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Unreadable(e) => write!(f, "unreadable: {e}"),
            Self::Empty => write!(f, "empty"),
            Self::InvalidHeaderValue(e) => write!(f, "not a valid header value: {e}"),
        }
    }
}

/// Reads `<static_dir>/csp-header.txt` verbatim: no trim, no policy parsing.
fn read_csp_header(static_dir: &std::path::Path) -> Result<HeaderValue, CspHeaderError> {
    let bytes =
        std::fs::read(static_dir.join(CSP_HEADER_FILE)).map_err(CspHeaderError::Unreadable)?;
    if bytes.is_empty() {
        return Err(CspHeaderError::Empty);
    }
    HeaderValue::from_bytes(&bytes).map_err(CspHeaderError::InvalidHeaderValue)
}

/// The header CSP for static responses: the build-validated file, or
/// [`STATIC_CSP`] after one error log naming the path and the reason (log and
/// stay up, like [`check_csp_meta`]; the post-deploy check runs after traffic has
/// moved and turns the deploy job red if the fallback is served).
fn load_csp_header(static_dir: &str) -> HeaderValue {
    let path = std::path::Path::new(static_dir);
    match read_csp_header(path) {
        Ok(value) => value,
        Err(e) => {
            tracing::error!(
                path = %path.join(CSP_HEADER_FILE).display(),
                reason = %e,
                "csp-header.txt unusable: static responses fall back to the minimal \
                 header CSP, so the page is not protected by the build-validated header policy. \
                 A plain rebuild does not write the file: run `npm run check:csp` in \
                 frontend/ (or `just frontend-build`)."
            );
            HeaderValue::from_static(STATIC_CSP)
        }
    }
}

/// Unknown `/api` paths are API misses, not SPA routes: a JSON 404, never the
/// index page.
async fn api_not_found() -> AppError {
    AppError::NotFound("Not found".to_string())
}

/// Create a static file service with SPA fallback.
///
/// All requests that don't match a route fall through to this service. If the
/// requested file doesn't exist, it serves `index.html` with 200 so the SPA
/// router can handle client-side routing (#4718); `.fallback` keeps the
/// inner service's status, where `.not_found_service` forced 404. Two
/// exceptions: under `/api` the answer is a JSON 404, and a missing file under
/// `/_app/` is a plain-text 404 (#4820). Static responses carry the policy from
/// `csp-header.txt` (read once, here), or [`STATIC_CSP`] if it is unusable; the
/// JSON 404 does not (it gets the full policy).
pub fn static_file_service(static_dir: &str) -> Router {
    let index = format!("{}/index.html", static_dir);
    let misses = Router::new()
        .fallback_service(ServeFile::new(index))
        .layer(axum::middleware::from_fn(missing_app_file_is_404));
    let files = Router::new()
        .fallback_service(ServeDir::new(static_dir).fallback(misses))
        .layer(axum::middleware::from_fn_with_state(
            load_csp_header(static_dir),
            mark_static_response,
        ));
    Router::new()
        .route("/api", any(api_not_found))
        .route("/api/", any(api_not_found))
        .route("/api/{*rest}", any(api_not_found))
        .fallback_service(files)
}

/// True when `html` contains a `<meta http-equiv="content-security-policy">`.
fn has_csp_meta(html: &str) -> bool {
    let lower = html.to_ascii_lowercase();
    ["\"", "'"]
        .iter()
        .any(|q| lower.contains(&format!("http-equiv={q}content-security-policy{q}")))
}

/// Log at error level (no panic: report and stay up) when the built
/// `index.html` lacks the CSP meta tag, since HTML relies on it alone for
/// script restrictions. Returns whether the tag was found.
fn check_csp_meta(index: &std::path::Path) -> bool {
    match std::fs::read_to_string(index) {
        Ok(html) if has_csp_meta(&html) => true,
        Ok(_) => {
            tracing::error!(
                index = %index.display(),
                "index.html has NO content-security-policy meta tag: HTML pages are \
                 served without a script CSP. Rebuild the frontend (svelte.config.js kit.csp)."
            );
            false
        }
        Err(e) => {
            tracing::error!(index = %index.display(), error = %e,
                "could not read index.html to check for its CSP meta tag");
            false
        }
    }
}

/// Why the static directory cannot be served. Operator configuration only.
#[derive(Debug, PartialEq, Eq)]
pub enum StaticDirError {
    NotADirectory(String),
    NoIndex(String),
}

impl std::fmt::Display for StaticDirError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            StaticDirError::NotADirectory(path) => write!(
                f,
                "STATIC_DIR '{path}' does not exist or is not a directory. \
                 Set STATIC_DIR to the path containing your built frontend."
            ),
            StaticDirError::NoIndex(path) => write!(
                f,
                "STATIC_DIR '{path}' exists but contains no index.html. \
                 Run the frontend build first."
            ),
        }
    }
}

impl std::error::Error for StaticDirError {}

/// Validate that the static directory and its index.html exist at startup.
///
/// # Errors
/// [`StaticDirError`] when either is missing. The caller logs it and exits;
/// this does not panic, so the process panic hook never has to carry it.
pub fn validate_static_dir(path: &str) -> Result<(), StaticDirError> {
    let dir = std::path::Path::new(path);
    if !dir.is_dir() {
        return Err(StaticDirError::NotADirectory(path.to_string()));
    }
    let index = dir.join("index.html");
    if !index.is_file() {
        return Err(StaticDirError::NoIndex(path.to_string()));
    }
    check_csp_meta(&index);
    Ok(())
}

/// Serve an avatar image from `AVATAR_DIR` (default `data/avatars`).
///
/// `filename` is sanitized against path traversal: only alphanumerics,
/// `-`, `_` and `.` are allowed, and a leading dot or an embedded `..` is
/// rejected before the path is ever joined and read.
pub async fn serve_avatar(Path(filename): Path<String>) -> Response {
    if !filename
        .chars()
        .all(|c| c.is_alphanumeric() || c == '-' || c == '_' || c == '.')
        || filename.starts_with('.')
        || filename.contains("..")
    {
        return (StatusCode::BAD_REQUEST, "Invalid filename").into_response();
    }

    let avatar_dir = std::env::var("AVATAR_DIR").unwrap_or_else(|_| "data/avatars".to_string());
    let path = std::path::Path::new(&avatar_dir).join(&filename);

    match tokio::fs::read(&path).await {
        Ok(bytes) => {
            let mime = mime_guess::from_path(&filename)
                .first_or_octet_stream()
                .to_string();
            (
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, mime),
                    (header::CACHE_CONTROL, "public, max-age=86400".to_string()),
                ],
                bytes,
            )
                .into_response()
        }
        Err(_) => (StatusCode::NOT_FOUND, "Avatar not found").into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io;
    use std::sync::{Arc, Mutex};
    use tracing_subscriber::fmt::MakeWriter;

    #[test]
    fn csp_meta_is_found_in_either_quote_style_and_any_case() {
        for html in [
            r#"<meta http-equiv="content-security-policy" content="script-src 'sha256-x'">"#,
            r#"<META HTTP-EQUIV="Content-Security-Policy" content="x">"#,
            "<meta http-equiv='content-security-policy' content='x'>",
        ] {
            assert!(has_csp_meta(html), "{html}");
        }
    }

    #[test]
    fn csp_meta_is_not_found_in_plain_html_or_unrelated_meta() {
        for html in [
            "",
            "<html><body>no meta</body></html>",
            r#"<meta http-equiv="refresh" content="0">"#,
            r#"<meta name="content-security-policy" content="x">"#,
        ] {
            assert!(!has_csp_meta(html), "{html}");
        }
    }

    #[derive(Clone, Default)]
    struct LogBuf(Arc<Mutex<Vec<u8>>>);
    impl io::Write for LogBuf {
        fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
            self.0
                .lock()
                .map_err(|_| io::Error::other("poisoned"))?
                .extend_from_slice(buf);
            Ok(buf.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }
    impl<'a> MakeWriter<'a> for LogBuf {
        type Writer = LogBuf;
        fn make_writer(&'a self) -> Self::Writer {
            self.clone()
        }
    }

    #[test]
    fn missing_meta_logs_one_error_and_does_not_panic() {
        let dir = std::env::temp_dir().join(format!("folio-csp-meta-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("index.html"), "<html></html>").unwrap();

        let buf = LogBuf::default();
        let subscriber = tracing_subscriber::fmt()
            .with_writer(buf.clone())
            .with_ansi(false)
            .finish();
        let found = tracing::subscriber::with_default(subscriber, || {
            validate_static_dir(dir.to_str().unwrap()).unwrap();
            check_csp_meta(&dir.join("index.html"))
        });
        assert!(!found);
        let log = String::from_utf8(buf.0.lock().unwrap().clone()).unwrap();
        // validate_static_dir logged once, the direct call logged once more.
        assert_eq!(log.matches("ERROR").count(), 2, "{log}");
        assert!(log.contains("NO content-security-policy meta tag"), "{log}");

        std::fs::write(
            dir.join("index.html"),
            r#"<meta http-equiv="content-security-policy" content="x">"#,
        )
        .unwrap();
        assert!(check_csp_meta(&dir.join("index.html")));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_missing_directory_is_an_error_naming_it_not_a_panic() {
        let missing = std::env::temp_dir().join(format!("folio-no-such-{}", std::process::id()));
        let path = missing.to_str().unwrap();
        let err = validate_static_dir(path).unwrap_err();
        assert_eq!(err, StaticDirError::NotADirectory(path.to_string()));
        assert!(err.to_string().contains(path) && err.to_string().contains("STATIC_DIR"));
    }

    #[test]
    fn a_directory_without_index_html_is_an_error_naming_it_not_a_panic() {
        let dir = std::env::temp_dir().join(format!("folio-no-index-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.to_str().unwrap();
        assert_eq!(
            validate_static_dir(path).unwrap_err(),
            StaticDirError::NoIndex(path.to_string())
        );
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
