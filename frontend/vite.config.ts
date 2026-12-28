import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { csp } from './csp-config.js';

export default defineConfig(({ mode }) => {
	// Task #3558: the backend rejects any request without the origin
	// lock's shared secret. Read it from the repo-root `.env` (not
	// `frontend/.env` — `loadEnv`'s third argument, an empty prefix,
	// is what exposes a non-`VITE_`-prefixed var here). This value is
	// used only inside this Node-side config, never passed to
	// `define`/`import.meta.env`, so it never reaches client bundle code.
	const env = loadEnv(mode, path.resolve(import.meta.dirname, '..'), '');

	return {
		plugins: [
			tailwindcss(),
			sveltekit({
				preprocess: vitePreprocess(),
				adapter: adapter({ fallback: 'index.html' }),
				// Page CSP: single source in ./csp-config.js (also read by the guard).
				csp,
				// Kit 3 defaults this to an hourly version.json poll; kit 2 never polled. 0 disables only that
				// timer; kit 3 still checks /_app/version.json when the tab regains focus or becomes visible.
				version: { pollInterval: 0 }
			})
		],
		server: {
			proxy: {
				'/api': {
					// The root e2e suite sets FOLIO_E2E_CLOSED_API: nothing listens on port 9.
					target: process.env.FOLIO_E2E_CLOSED_API ? 'http://127.0.0.1:9' : 'http://localhost:3000',
					changeOrigin: true,
					configure: (proxy) => {
						proxy.on('proxyReq', (proxyReq) => {
							if (env.EDGE_AUTH_TOKEN) {
								proxyReq.setHeader('X-Folio-Edge-Auth', env.EDGE_AUTH_TOKEN);
							}
						});
					}
				}
			}
		}
	};
});
