/**
 * Shared test fixtures for E2E tests.
 *
 * Provides mock API responses. Every spec fakes its `/api/*` calls with `page.route`
 * (Peter's ruling, 2026-11-25: "server calls mocked"): the suite needs no Rust backend,
 * no ADMIN_PASSWORD and no token.
 *
 * Every spec imports `test` and `expect` from here, not from `@playwright/test`. `test` carries an
 * auto fixture that registers a catch-all `**\/api/**` route on the browser context, so popups are
 * covered too (every `page.route` mock takes precedence over it), answers any call that reaches it
 * with 599, and fails the test after it ends, naming the calls. An unmocked `/api/*` call made while
 * the test runs can no longer pass silently (a call the page makes after the test body ends is not
 * seen). `e2e/global-setup.ts` fails the run if a file under `e2e/` takes a value from
 * `@playwright/test` instead, which would skip the guard.
 *
 * SEEDED_PROFILE and SEEDED_LINKS are pinned to the seeded DB ("Alex Rivera"); changes to the seed
 * data require updating them. SEEDED_EXPERIENCE, SEEDED_EDUCATION and SEEDED_FAQ_SUGGESTIONS are
 * invented content that follows the real shapes.
 *
 * Response shapes come from the backend route handlers' serde structs:
 *  - public: libs/site-core/models/{experience,education,faq,skill}.rs (ExperiencePublic,
 *    Education, FaqSuggestion, SkillPublic {id, skill_name, category}, and the patents shape from the task #5142 contract); profile and links as already pinned below.
 *  - admin: libs/site-core/auth.rs (LoginResponse {token, expires_at}; 401 body {"error": msg}),
 *    libs/site-core/routes/admin/dashboard.rs (DashboardCounts), libs/site-core/models/skill.rs
 *    (SkillFull for responses, SkillInput for request bodies).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test as base, expect, type Page, type Route } from '@playwright/test';

export { expect };

/** Names every `/api/*` call no specific mock claimed, then fails the test. See the file header. */
export const test = base.extend<{ unmockedApiGuard: void }>({
  unmockedApiGuard: [
    async ({ context }, use) => {
      const unmocked: string[] = [];
      await context.route('**/api/**', (route) => {
        const req = route.request();
        unmocked.push(`${req.method()} ${req.url()}`);
        return route.fulfill({ status: 599, body: 'unmocked /api call' });
      });
      await use();
      expect(unmocked, `unmocked /api/* calls (mock them with page.route): ${unmocked.join(', ')}`).toEqual([]);
    },
    { auto: true },
  ],
});

export const SEEDED_PROFILE = {
  name: 'Alex Rivera',
  email: 'alex@example.com',
  title: 'Software Architect / Engineering Manager',
  location: 'Vancouver, BC',
  phone: '604-555-0199',
  linkedin_url: 'https://linkedin.com/in/alex-rivera-example',
  github_url: 'https://github.com/alex-rivera-example',
  twitter_url: '',
  pitch_short:
    'Software architect with 12 years building distributed systems. Backend Java to architecture and team leadership.',
  pitch_long:
    'Software architect with 12 years building distributed systems. Started in backend Java, evolved into architecture and team leadership. Track record of shipping reliable systems at scale while growing engineering teams.',
  availability_status: 'open',
  availability_date: '',
  remote_preference: 'remote',
};

export const SEEDED_LINKS = [
  { id: 3, label: 'LinkedIn', url: 'https://linkedin.com/in/alex-rivera-example', icon: 'linkedin', sort_order: 1 },
  { id: 4, label: 'GitHub', url: 'https://github.com/alex-rivera-example', icon: 'github', sort_order: 2 },
  { id: 5, label: 'Email', url: 'mailto:alex@example.com', icon: 'mail', sort_order: 3 },
];

export const SEEDED_SKILLS: { id: number; skill_name: string; category: string }[] = [];

/** The long name quoted by task #5142: the widest pill the page has to wrap at 320px. */
export const LONG_SKILL_NAME =
  'Security architecture (authentication and authorization at the edge and the API gateway, mTLS between services)';

/** 44 invented skills in 7 areas, the shape and size of the real list. Areas arrive in non-alphabetical order. */
export const REALISTIC_AREAS: [string, string[]][] = [
  ['Languages', ['Rust', 'Java', 'TypeScript', 'Python', 'Go', 'SQL', 'Shell scripting']],
  ['Architecture', ['Distributed systems', 'Domain-driven design', 'Event-driven architecture', 'API design', 'Data modelling', 'Migration planning', 'Architecture decision records']],
  ['Security', [LONG_SKILL_NAME, 'Threat modelling', 'Secrets management', 'Dependency auditing', 'OAuth and OpenID Connect', 'Least-privilege access design']],
  ['Delivery', ['Continuous integration', 'Continuous delivery', 'Release engineering', 'Trunk-based development', 'Test automation', 'Build systems', 'Developer platforms']],
  ['Cloud and infrastructure', ['Kubernetes', 'Docker', 'Infrastructure as code', 'Observability', 'Fly.io', 'Linux']],
  ['Data', ['PostgreSQL', 'SQLite', 'Kafka', 'Elasticsearch', 'Schema migration']],
  ['AI-assisted development', ['Agent orchestration', 'Prompt design', 'Evaluation harnesses', 'Model Context Protocol', 'Retrieval pipelines', 'Guardrail design']],
];

export const REALISTIC_SKILLS = REALISTIC_AREAS.flatMap(([category, names]) => names.map((skill_name) => ({ skill_name, category })))
  .map((skill, i) => ({ id: i + 1, ...skill }));

/** GET /api/patents shape (task #5142 contract), invented content. */
export const SEEDED_PATENTS = [
  { id: 1, number: 'US 0,000,001 B1', title: 'Example invention for remote software setup', granted: '2001', assignee: 'Example Corp' },
  { id: 2, number: 'US 0,000,002 B2', title: 'Second example invention', granted: '2002', assignee: 'Example Corp' },
];

/** ExperiencePublic (libs/site-core/models/experience.rs). */
export const SEEDED_EXPERIENCE = [
  {
    id: 1,
    company_name: 'Example Systems',
    title: 'Engineering Manager',
    location: 'Vancouver, BC',
    start_date: '2019-03',
    end_date: null,
    is_current: true,
    summary: 'Leads a platform team.',
    bullet_points: ['Grew the team from 4 to 11 engineers.', 'Shipped the event pipeline rewrite.'],
    display_order: 1,
  },
];

/** Education (libs/site-core/models/education.rs). */
export const SEEDED_EDUCATION = [
  { id: 1, degree: 'BSc Computer Science', institution: 'Example University', location: 'Vancouver, BC', start_year: '2008', end_year: '2012' },
];

/** FaqSuggestion (libs/site-core/models/faq.rs). */
export const SEEDED_FAQ_SUGGESTIONS = [{ id: 1, question: 'What are you looking for next?' }];

export type ListFile = { fetched_at: string; groups: { owner: string; repos: { name: string; description: string }[] }[] };

/** The projects list document the real endpoint serves (committed fixture, shared with vitest). */
export const PROJECTS_LIST: ListFile = JSON.parse(
  readFileSync(resolve(__dirname, '../frontend/scripts/projects-fixtures/list-expected.json'), 'utf8'),
);

/**
 * Mock all public API routes with seeded fixture data.
 * Call this in beforeEach for test suites that navigate to a public page, so the page's
 * calls are answered from fixtures and none reaches the unmocked-call guard.
 */
export async function mockPublicApi(page: Page): Promise<void> {
  await page.route('**/api/profile', (route) =>
    route.fulfill({ json: SEEDED_PROFILE })
  );
  await page.route('**/api/links', (route) =>
    route.fulfill({ json: SEEDED_LINKS })
  );
  await page.route('**/api/skills', (route) =>
    route.fulfill({ json: SEEDED_SKILLS })
  );
  await page.route('**/api/experience', (route) =>
    route.fulfill({ json: SEEDED_EXPERIENCE })
  );
  await page.route('**/api/education', (route) =>
    route.fulfill({ json: SEEDED_EDUCATION })
  );
  await page.route('**/api/patents', (route) =>
    route.fulfill({ json: SEEDED_PATENTS })
  );
  await page.route('**/api/faq/suggestions', (route) =>
    route.fulfill({ json: SEEDED_FAQ_SUGGESTIONS })
  );
  await page.route('**/api/lists/projects', (route) =>
    route.fulfill({ json: PROJECTS_LIST })
  );
}

/** A fake credential, generated per run: no real or committed secret (the backend is never reached). */
export const FAKE_ADMIN_PASSWORD = `pw-${crypto.randomUUID()}`;
const FAKE_ADMIN_TOKEN = `tok-${crypto.randomUUID()}`;

/** 24 hours ahead (the backend's session lifetime), in its fixed-width UTC form (libs/site-core/auth.rs `format_utc`). */
function fakeExpiry(): string {
  return new Date(Date.now() + 24 * 3600 * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
}

type SkillRow = {
  id: number; created_at: string; skill_name: string; category: string; years_experience: number;
  last_used: string; self_rating: number; evidence: string; honest_notes: string;
};

/** Dashboard counts the mock serves (DashboardCounts, libs/site-core/routes/admin/dashboard.rs); `skills` is the store size. */
export function dashboardCounts(skills: number) {
  // Seven distinct values (skills is the store size, 0 when fresh), so two cards swapped cannot pass unseen.
  return { experiences: 3, skills, education: 5, links: 7, faq_responses: 11, gaps_weaknesses: 13, ai_instructions: 17 };
}

/** Card label and DashboardCounts key, in the order the dashboard page renders them (frontend/src/routes/admin/+page.svelte). */
const DASHBOARD_CARDS = [
  ['Experience', 'experiences'], ['Skills', 'skills'], ['Education', 'education'], ['Links', 'links'],
  ['FAQ Responses', 'faq_responses'], ['Gaps & Weaknesses', 'gaps_weaknesses'], ['AI Instructions', 'ai_instructions'],
] as const;

/**
 * Assert every dashboard card shows the number the mock served for `skills` stored skills. Scoped to
 * `main`, so the sidebar's same-named links (and their badges) cannot satisfy it.
 */
export async function expectDashboardCards(page: Page, skills = 0): Promise<void> {
  const counts = dashboardCounts(skills);
  for (const [label, key] of DASHBOARD_CARDS) {
    const card = page.getByRole('main').getByRole('link').filter({ has: page.getByText(label, { exact: true }) });
    await expect(card).toHaveText(new RegExp(`^${label}\\s*${counts[key]}\\s*→ Manage$`), { timeout: 10000 });
  }
}

export type AdminStore = { skills: SkillRow[]; lastBody: unknown };

/** Why a skill body does not match SkillInput (libs/site-core/models/skill.rs), or null when it does. */
function skillInputError(body: unknown): string | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return 'body is not an object';
  const strings = ['skill_name', 'category', 'evidence', 'honest_notes'];
  const rec = body as Record<string, unknown>;
  // Exact key set. (serde would ignore an extra key; the mock is stricter so a UI drift shows.)
  const keys = Object.keys(rec).sort().join(',');
  if (keys !== [...strings].sort().join(',')) return `keys are ${keys}`;
  for (const k of strings) if (typeof rec[k] !== 'string') return `${k} is not a string`;
  return null;
}

/**
 * Mock the admin API: login (accepts only FAKE_ADMIN_PASSWORD, else 401 `{"error": ...}`), logout, dashboard
 * counts, and an in-memory skills CRUD whose POST and PUT bodies are validated against SkillInput (422 on
 * mismatch, like the real Json extractor; the mock does not check Content-Type, which the real one would
 * reject with 415). State is per call, so each test gets a fresh store;
 * `lastBody` is the last skill body accepted. Any other admin call is passed on with `fallback()` to the
 * unmocked-call guard, which records it and fails the test.
 */
export async function mockAdminApi(page: Page): Promise<AdminStore> {
  const store: AdminStore = { skills: [], lastBody: undefined };
  let nextId = 1;

  await page.route('**/api/admin/**', async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api\/admin/, '');
    const method = req.method();
    const skillId = path.match(/^\/skills\/(\d+)$/);
    const known =
      (path === '/login' && method === 'POST') ||
      (path === '/logout' && method === 'POST') ||
      (path === '/dashboard' && method === 'GET') ||
      (path === '/skills' && (method === 'GET' || method === 'POST')) ||
      (skillId !== null && (method === 'PUT' || method === 'DELETE'));
    if (!known) return route.fallback();

    if (path === '/login') {
      const body = req.postDataJSON() as { password?: string };
      if (body.password !== FAKE_ADMIN_PASSWORD) {
        return route.fulfill({ status: 401, json: { error: 'Invalid password' } });
      }
      return route.fulfill({ json: { token: FAKE_ADMIN_TOKEN, expires_at: fakeExpiry() } });
    }
    if (req.headers()['authorization'] !== `Bearer ${FAKE_ADMIN_TOKEN}`) {
      return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
    }

    if (path === '/logout') return route.fulfill({ status: 204 });
    if (path === '/dashboard') return route.fulfill({ json: dashboardCounts(store.skills.length) });
    if (path === '/skills' && method === 'GET') return route.fulfill({ json: store.skills });

    // POST /skills and PUT /skills/{id}: the body must be a SkillInput.
    if (method === 'POST' || method === 'PUT') {
      const body = req.postDataJSON();
      const bad = skillInputError(body);
      if (bad) return route.fulfill({ status: 422, body: `Failed to deserialize the JSON body: ${bad}` });
      // What the backend stores, on create and on update alike: the area name trimmed, and the three columns
      // the UI no longer sends at their column defaults (SkillInput, libs/site-core/models/skill.rs).
      const stored = { ...body, category: (body.category as string).trim(), years_experience: 0, last_used: '', self_rating: 3 };
      if (method === 'POST') {
        store.lastBody = body;
        const row: SkillRow = { id: nextId++, created_at: '2026-01-01T00:00:00Z', ...stored };
        store.skills.push(row);
        return route.fulfill({ status: 201, json: row });
      }
      const idx = store.skills.findIndex((s) => s.id === Number(skillId![1]));
      if (idx < 0) return route.fulfill({ status: 404, json: { error: 'Not found' } });
      store.lastBody = body; // only a body that was accepted and applied is recorded
      store.skills[idx] = { ...store.skills[idx], ...stored };
      return route.fulfill({ json: store.skills[idx] });
    }
    const idx = store.skills.findIndex((s) => s.id === Number(skillId![1]));
    if (idx < 0) return route.fulfill({ status: 404, json: { error: 'Not found' } });
    store.skills.splice(idx, 1);
    return route.fulfill({ status: 204 });
  });

  return store;
}

/**
 * Put the fake session in localStorage the way a login would (origin first, then storage), so a test that
 * starts from an authenticated state needs no UI login. Pair with `mockAdminApi`.
 */
export async function seedAdminSession(page: Page, goto = '/admin'): Promise<void> {
  await page.goto('/admin/login');
  await page.evaluate(({ token, expires }) => {
    localStorage.setItem('admin_token', token);
    localStorage.setItem('admin_token_expires', expires);
  }, { token: FAKE_ADMIN_TOKEN, expires: fakeExpiry() });
  await page.goto(goto);
}

/** Profile name regex for assertions. */
export const PROFILE_NAME = /Alex Rivera/i;
/** Expected monogram initials for seeded profile. */
export const PROFILE_INITIALS = 'AR';
