/**
 * Pins `unguardedFiles` (e2e/global-setup.ts), the scan that keeps the root Playwright suite on the
 * guarded `test` from e2e/fixtures.ts (#5064). Kept here because vitest runs in CI and Playwright
 * does not.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { unguardedFiles } from '../../e2e/global-setup';

let root;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'e2e-guard-'));
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

function seed(file, source) {
	mkdirSync(dirname(join(root, file)), { recursive: true });
	writeFileSync(join(root, file), source);
}

const bypasses = [
	['a named import', "import { test } from '@playwright/test';"],
	['a default import', "import pw from '@playwright/test';"],
	['a namespace import', 'import * as pw from "@playwright/test";'],
	['a side-effect import', "import '@playwright/test';"],
	['the playwright/test alias', "import { test } from 'playwright/test';"],
	['a subpath', "import { test } from '@playwright/test/index';"],
	['a re-export', "export { test } from '@playwright/test';"],
	['a star re-export', "export * from '@playwright/test';"],
	['a mixed type and value import', "import { type Page, test } from '@playwright/test';"],
	['a dynamic import', "const { test } = await import('@playwright/test');"],
	['a member of a dynamic import', "const t = (await import('playwright/test')).test;"],
	['a then on a dynamic import', "import('@playwright/test').then(({ test }) => test);"],
	['a template literal import', 'const pw = await import(`@playwright/test`);'],
	['a require', "const { test } = require('@playwright/test');"],
	['a require of the alias', 'const { test } = require("playwright/test");'],
	['a type import followed by a value import', "import type { A } from './a'\nimport { test } from '@playwright/test'"],
];

const allowed = [
	['import type', "import type { Page, Route } from '@playwright/test';"],
	['import type over several lines', "import type {\n  Page,\n} from 'playwright/test';"],
	['a type namespace import', "import type * as pw from '@playwright/test';"],
	['a type re-export', "export type { Page } from '@playwright/test';"],
	['inline type specifiers only', "import { type Page, type Route as R } from '@playwright/test';"],
	['a type query', "async function f(page: import('@playwright/test').Page) {}"],
	['the guarded import', "import { test, expect } from './fixtures';"],
	['a comment in backticks', '// not from `@playwright/test`'],
];

describe('unguardedFiles', () => {
	it.each(bypasses)('reports %s', (_form, source) => {
		seed('bad.spec.ts', source);
		expect(unguardedFiles(root)).toEqual(['bad.spec.ts']);
	});

	it.each(allowed)('allows %s', (_form, source) => {
		seed('good.spec.ts', source);
		expect(unguardedFiles(root)).toEqual([]);
	});

	it('reads every JS or TS file at any depth, and exempts only the two root files', () => {
		const source = "import { test } from '@playwright/test';";
		const read = [
			'a.test.ts',
			'b.spec.js',
			'c.spec.mjs',
			'd.test.cjs',
			'e.spec.cts',
			'f.spec.mts',
			'g.spec.tsx',
			'h.test.jsx',
			'helper.ts',
			'nested/deeper/i.spec.ts',
			'nested/fixtures.ts',
		];
		for (const file of [...read, 'fixtures.ts', 'global-setup.ts', 'notes.md', 'node_modules/x/index.js']) {
			seed(file, source);
		}
		expect(unguardedFiles(root)).toEqual([...read].sort());
	});

	it('passes the real e2e directory', () => {
		expect(unguardedFiles(resolve(import.meta.dirname, '../../e2e'))).toEqual([]);
	});
});
