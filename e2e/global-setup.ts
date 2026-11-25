/**
 * Playwright `globalSetup` for the root e2e suite. It runs before every run of the suite.
 *
 * The unmocked-/api guard lives in the `test` that `e2e/fixtures.ts` exports. A spec that imports
 * `test` from `@playwright/test` instead runs unguarded and silently green, so this scan fails the
 * run, naming the file, when any `e2e/*.spec.ts` has a value import (not `import type`) from, or a
 * `require` of, `@playwright/test`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const VALUE_IMPORT = /import\s+(?!type\s)[^;]*?from\s*['"]@playwright\/test['"]/;
const REQUIRE = /require\(\s*['"]@playwright\/test['"]\s*\)/;

function unguardedSpecs(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.spec.ts'))
    .filter((f) => {
      const src = readFileSync(join(dir, f), 'utf8');
      return VALUE_IMPORT.test(src) || REQUIRE.test(src);
    })
    .sort();
}

export default function globalSetup(): void {
  const bad = unguardedSpecs(join(__dirname));
  if (bad.length > 0) {
    throw new Error(
      `e2e specs import a value from '@playwright/test' and so skip the unmocked-/api guard: ${bad.map((f) => `e2e/${f}`).join(', ')}. ` +
        `Import test and expect from './fixtures' instead (import type from '@playwright/test' is fine).`,
    );
  }
}
