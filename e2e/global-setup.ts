/**
 * Playwright `globalSetup` for the root e2e suite. It runs before every run of the suite.
 *
 * The unmocked-/api guard lives in the `test` that `e2e/fixtures.ts` exports. A spec that takes
 * `test` from `@playwright/test` (or its alias `playwright/test`) instead runs unguarded and silently
 * green, so this scan fails the run, naming the file, when a source file under `e2e/` names either
 * module in an import, re-export, `import()` or `require`.
 *
 * It reads every JS/TS file at any depth, not only specs. That is a superset of what Playwright
 * collects from `testDir` under its default `testMatch`, and it also reaches helpers a spec imports.
 * Only the two files in EXEMPT are skipped. Not seen: a helper outside `e2e/`, a module name
 * assembled at run time, and a module name in a bare template literal or in a template literal after
 * a comment inside `import()`. This catches mistakes; it is not a sandbox.
 *
 * `frontend/scripts/e2e-guard-scan.spec.mjs` pins the forms.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SOURCE_FILE = /\.[cm]?[jt]sx?$/i;
/** Paths relative to the scanned root. fixtures.ts must import `test` to wrap it. */
const EXEMPT = new Set(['fixtures.ts', 'global-setup.ts']);

const MODULE = String.raw`['"](?:@playwright/test|playwright/test)['"]`;

/** Forms erased at compile time. Removed before the search, so they stay allowed. */
const TYPE_ONLY = [
  // import type { A } from, import type * as a from, export type { A } from
  String.raw`\b(?:import|export)\s+type\s+(?:\{[^{}]*\}|\*\s*as\s+[\w$]+|[\w$]+)\s*from\s*${MODULE}`,
  // import { type A, type B as C } from
  String.raw`\bimport\s*\{(?:\s*type\s+[\w$]+(?:\s+as\s+[\w$]+)?\s*,?)+\s*\}\s*from\s*${MODULE}`,
  // import('…').Page, a type query: no run-time export of the module starts with a capital.
  String.raw`\bimport\(\s*${MODULE}\s*\)\s*\.\s*[A-Z][\w$]*`,
].map((source) => new RegExp(source, 'g'));

/** The module named as a string, or as a template literal passed to a call. */
const NAMES_MODULE = /(?:['"]|\(\s*`)(?:@playwright\/test|playwright\/test)(?:\/[^'"`]*)?['"`]/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sourceFiles(path);
    return entry.isFile() && SOURCE_FILE.test(entry.name) ? [path] : [];
  });
}

/** The files under `root` that would skip the guard, as paths relative to it, sorted. */
export function unguardedFiles(root: string): string[] {
  return sourceFiles(root)
    .map((path) => relative(root, path))
    .filter((file) => !EXEMPT.has(file))
    .filter((file) => {
      const src = TYPE_ONLY.reduce((rest, form) => rest.replace(form, ''), readFileSync(join(root, file), 'utf8'));
      return NAMES_MODULE.test(src);
    })
    .sort();
}

export default function globalSetup(): void {
  const bad = unguardedFiles(__dirname);
  if (bad.length > 0) {
    throw new Error(
      `e2e files take a value from '@playwright/test' or 'playwright/test' and so skip the unmocked-/api guard: ${bad.map((f) => `e2e/${f}`).join(', ')}. ` +
        `Import test and expect from './fixtures' instead (import type is fine).`,
    );
  }
}
