//! What a returning visitor's browser is told about static responses, through
//! `site_core::app::build_app`.
//!
//! - #5147: every HTML page the static service sends carries `Cache-Control: no-cache`,
//!   so a stored page is revalidated after a deploy.
//! - #4820: a missing file under `/_app/` is a real 404, not the index page.

mod common;

use axum::http::{HeaderMap, Method, StatusCode};
use axum_test::{TestResponse, TestServer};
use common::{EDGE_AUTH_HEADER, TEST_EDGE_SECRET};

const FAR_FUTURE: &str = "Fri, 01 Jan 2100 00:00:00 GMT";
const INDEX_MARK: &str = "origin-lock test fixture index";
const ASSET_PATH: &str = "/_app/immutable/entry/app.js";
const ASSET_BODY: &str = "export const fixture = 1;\n";

/// A temp static site holding the fixture index plus one built asset. The
/// directory is removed when the value drops.
struct Site {
    dir: std::path::PathBuf,
    server: TestServer,
}

impl Drop for Site {
    fn drop(&mut self) {
        // Best effort: a leftover temp directory must not mask the test result.
        drop(std::fs::remove_dir_all(&self.dir));
    }
}

fn site(tag: &str) -> Site {
    let dir = common::temp_static_site(tag, None);
    std::fs::create_dir_all(dir.join("_app/immutable/entry")).unwrap();
    std::fs::write(dir.join("_app/immutable/entry/app.js"), ASSET_BODY).unwrap();
    let server = common::build_app_server(&dir);
    Site { dir, server }
}

async fn send(site: &Site, method: Method, path: &str, extra: &[(&str, &str)]) -> TestResponse {
    let mut request = site
        .server
        .method(method, path)
        .add_header(EDGE_AUTH_HEADER, TEST_EDGE_SECRET);
    for (name, value) in extra {
        request = request.add_header(*name, *value);
    }
    request.await
}

fn values<'a>(headers: &'a HeaderMap, name: &str) -> Vec<&'a str> {
    headers
        .get_all(name)
        .iter()
        .map(|v| v.to_str().unwrap())
        .collect()
}

/// Spellings that reach the index page: the root, the file itself, SPA routes,
/// and paths that only look like `/_app/`.
const PAGE_PATHS: &[&str] = &[
    "/",
    "//",
    "/index.html",
    "//index%2Ehtml",
    "/resume",
    "/some/client/side/route",
    "/_appx/missing.js",
    "/_app.js",
    "/x/_app/missing.js",
    "/resume%2F_app%2Fx",
];

#[tokio::test]
async fn every_html_page_get_and_head_carries_exactly_one_no_cache() {
    let site = site("cache-page");
    for &path in PAGE_PATHS {
        for method in [Method::GET, Method::HEAD] {
            let response = send(&site, method.clone(), path, &[]).await;
            let what = format!("{method} {path}");
            assert_eq!(response.status_code(), StatusCode::OK, "{what}");
            assert_eq!(
                response.header("content-type"),
                "text/html; charset=utf-8",
                "{what}"
            );
            if method == Method::GET {
                assert!(response.text().contains(INDEX_MARK), "{what}");
            }
            assert_eq!(
                values(response.headers(), "cache-control"),
                ["no-cache"],
                "{what}"
            );
        }
    }
}

#[tokio::test]
async fn every_html_page_304_carries_exactly_one_no_cache() {
    let site = site("cache-304");
    for &path in PAGE_PATHS {
        for method in [Method::GET, Method::HEAD] {
            let response = send(
                &site,
                method.clone(),
                path,
                &[("if-modified-since", FAR_FUTURE)],
            )
            .await;
            let what = format!("{method} {path}");
            assert_eq!(response.status_code(), StatusCode::NOT_MODIFIED, "{what}");
            assert_eq!(
                values(response.headers(), "cache-control"),
                ["no-cache"],
                "{what}"
            );
        }
    }
}

/// GET resolves a NUL byte to the index page where HEAD does not, so the 304
/// must be classified the way the GET itself was.
#[tokio::test]
async fn a_nul_byte_page_304_carries_exactly_one_no_cache() {
    let site = site("cache-304-nul");
    let response = send(
        &site,
        Method::GET,
        "/%00",
        &[("if-modified-since", FAR_FUTURE)],
    )
    .await;
    assert_eq!(response.status_code(), StatusCode::NOT_MODIFIED);
    assert_eq!(values(response.headers(), "cache-control"), ["no-cache"]);
}

#[tokio::test]
async fn a_ranged_page_request_carries_exactly_one_no_cache() {
    let site = site("cache-206");
    let response = send(&site, Method::GET, "/", &[("range", "bytes=0-3")]).await;
    assert_eq!(response.status_code(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(values(response.headers(), "cache-control"), ["no-cache"]);
}

#[tokio::test]
async fn existing_files_that_are_not_html_get_no_cache_control() {
    let site = site("cache-asset");
    for path in ["/asset.txt", ASSET_PATH] {
        for method in [Method::GET, Method::HEAD] {
            for (extra, status) in [
                (&[][..], StatusCode::OK),
                (
                    &[("if-modified-since", FAR_FUTURE)][..],
                    StatusCode::NOT_MODIFIED,
                ),
                (&[("range", "bytes=0-3")][..], StatusCode::PARTIAL_CONTENT),
            ] {
                let response = send(&site, method.clone(), path, extra).await;
                let what = format!("{method} {path} {extra:?}");
                assert_eq!(response.status_code(), status, "{what}");
                assert!(
                    values(response.headers(), "cache-control").is_empty(),
                    "{what}: {:?}",
                    response.headers()
                );
            }
        }
    }
}

#[tokio::test]
async fn an_existing_app_file_is_served_as_before_in_every_spelling() {
    let site = site("app-served");
    for path in [
        ASSET_PATH,
        "//_app/immutable/entry/app.js",
        "/_app//immutable/entry/app.js",
        "/%5Fapp/immutable/entry/app.js",
        "/_app%2Fimmutable%2Fentry%2Fapp.js",
    ] {
        let response = send(&site, Method::GET, path, &[]).await;
        assert_eq!(response.status_code(), StatusCode::OK, "{path}");
        assert_eq!(response.text(), ASSET_BODY, "{path}");
        assert_eq!(response.header("content-type"), "text/javascript", "{path}");
    }
    let partial = send(&site, Method::GET, ASSET_PATH, &[("range", "bytes=0-5")]).await;
    assert_eq!(partial.status_code(), StatusCode::PARTIAL_CONTENT);
    assert_eq!(partial.text(), "export");
    assert_eq!(
        partial.header("content-range"),
        format!("bytes 0-5/{}", ASSET_BODY.len())
    );
}

/// The 404 contract: not the index page, never stored, and still carrying the
/// headers every response carries.
fn assert_missing_app_file(response: &TestResponse, method: &Method, what: &str) {
    assert_eq!(response.status_code(), StatusCode::NOT_FOUND, "{what}");
    if method == Method::GET {
        assert_eq!(response.text(), "Not found", "{what}");
    }
    let headers = response.headers();
    for (name, value) in [
        ("content-type", "text/plain; charset=utf-8"),
        ("cache-control", "no-store"),
        (
            "content-security-policy",
            "default-src 'self'; script-src 'self' 'sha256-FIXTURE+hash='; object-src 'none'; frame-ancestors 'none'",
        ),
        ("x-content-type-options", "nosniff"),
        ("x-frame-options", "DENY"),
        ("referrer-policy", "strict-origin-when-cross-origin"),
        (
            "permissions-policy",
            "camera=(), microphone=(), geolocation=()",
        ),
        (
            "strict-transport-security",
            "max-age=31536000; includeSubDomains",
        ),
    ] {
        assert_eq!(values(headers, name), [value], "{what}: {name}");
    }
}

#[tokio::test]
async fn a_missing_app_file_is_a_404_for_get_and_head_in_every_spelling() {
    let site = site("app-missing");
    for path in [
        "/_app/immutable/entry/missing.js",
        "/_app/missing",
        "/_app/",
        "/_app/immutable/",
        "//_app/missing.js",
        "/_app//missing.js",
        "/%5Fapp/missing.js",
        "/_%61pp/missing.js",
        "/_app%2Fmissing.js",
        "/%2F_app/missing.js",
        "/%2E%2F_app/missing.js",
        "/_app/%zz.js",
        "/_app/%FF.js",
        "/_app/..%2Findex.html",
        "/_app/immutable/entry/app.js/x",
        "/_app/immutable/entry/missing.html",
        "/_app/missing.js?v=1",
    ] {
        for method in [Method::GET, Method::HEAD] {
            for extra in [
                &[][..],
                &[("if-modified-since", FAR_FUTURE)][..],
                &[("range", "bytes=0-3")][..],
            ] {
                let response = send(&site, method.clone(), path, extra).await;
                assert_missing_app_file(&response, &method, &format!("{method} {path} {extra:?}"));
            }
        }
    }
}

/// GET only: tower-http answers HEAD with 500 for a NUL byte in any static path,
/// before the fallback this service owns is reached. A path segment over 255
/// bytes gets a 500 on GET and HEAD alike (#5149).
#[tokio::test]
async fn a_nul_byte_under_app_is_a_404_for_get() {
    let site = site("app-nul");
    let response = send(&site, Method::GET, "/_app/%00.js", &[]).await;
    assert_missing_app_file(&response, &Method::GET, "/_app/%00.js");
}

/// xorshift64: a fixed seed gives the same spellings on every run.
struct Rng(u64);

impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

/// Respells a path: any byte may be percent-encoded (either hex case) and any
/// `/` may be doubled. The leading `/` stays literal so it is still a path.
fn respell(path: &str, rng: &mut Rng) -> String {
    let mut out = String::from("/");
    for b in path.bytes().skip(1) {
        let slashes = if b == b'/' && rng.below(3) == 0 { 2 } else { 1 };
        for _ in 0..slashes {
            match rng.below(6) {
                0 => out.push_str(&format!("%{b:02X}")),
                1 => out.push_str(&format!("%{b:02x}")),
                _ => out.push(char::from(b)),
            }
        }
    }
    out
}

/// Whatever spelling reaches a built file, the same spelling of a missing name
/// is a 404. The first half proves the spellings really resolve under `/_app/`.
#[tokio::test]
async fn any_spelling_that_reaches_an_app_file_is_a_404_when_the_file_is_missing() {
    let site = site("app-property");
    let mut rng = Rng(0x4820);
    for _ in 0..200 {
        let mut twin = Rng(rng.0);
        let present = respell(ASSET_PATH, &mut rng);
        let response = send(&site, Method::GET, &present, &[]).await;
        assert_eq!(response.status_code(), StatusCode::OK, "{present}");
        assert_eq!(response.text(), ASSET_BODY, "{present}");

        // Same draws, so the same transform, on a name of the same shape.
        let absent = respell("/_app/immutable/entry/apq.js", &mut twin);
        let response = send(&site, Method::GET, &absent, &[]).await;
        assert_missing_app_file(&response, &Method::GET, &absent);
    }
}
