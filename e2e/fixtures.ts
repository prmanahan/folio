/**
 * Shared test fixtures for E2E tests.
 *
 * Provides mock API responses that match the seeded DB data ("Alex Rivera" profile).
 * Every spec fakes its `/api/*` calls with `page.route` (Peter's ruling, 2026-11-25:
 * "server calls mocked"): the suite needs no Rust backend, no ADMIN_PASSWORD and no token.
 *
 * The mock data is intentionally pinned to the seed values — changes to seed data
 * require updating these fixtures.
 *
 * Response shapes come from the backend route handlers' serde structs:
 *  - public: libs/site-core/models/{experience,education,faq,skill}.rs (ExperiencePublic,
 *    Education, FaqSuggestion, SkillPublic); profile and links as already pinned below.
 *  - admin: libs/site-core/auth.rs (LoginResponse {token, expires_at}; 401 body {"error": msg}),
 *    libs/site-core/routes/admin/dashboard.rs (DashboardCounts), libs/site-core/models/skill.rs (SkillFull).
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page, Route } from '@playwright/test';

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

export const SEEDED_SKILLS: { id: number; skill_name: string; category: string; years_experience: number; last_used: string }[] = [];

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

/** The projects list document the real endpoint serves (committed fixture, shared with vitest). */
export const PROJECTS_LIST = JSON.parse(
  readFileSync(resolve(__dirname, '../frontend/scripts/projects-fixtures/list-expected.json'), 'utf8'),
);

/**
 * Mock all public API routes with seeded fixture data.
 * Call this in beforeEach for test suites that navigate to `/`.
 * Prevents rate-limit exhaustion when many tests run in sequence.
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
  await page.route('**/api/faq/suggestions', (route) =>
    route.fulfill({ json: SEEDED_FAQ_SUGGESTIONS })
  );
  await page.route('**/api/lists/projects', (route) =>
    route.fulfill({ json: PROJECTS_LIST })
  );
}

/** A fake credential, generated per run: no real or committed secret (the backend is never reached). */
export const FAKE_ADMIN_PASSWORD = `pw-${Math.random().toString(36).slice(2)}`;
const FAKE_ADMIN_TOKEN = `tok-${Math.random().toString(36).slice(2)}`;

/** One year ahead, in the backend's fixed-width UTC form (libs/site-core/auth.rs `format_utc`). */
function fakeExpiry(): string {
  return new Date(Date.now() + 24 * 3600 * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
}

type SkillRow = {
  id: number; created_at: string; skill_name: string; category: string; years_experience: number;
  last_used: string; self_rating: number; evidence: string; honest_notes: string;
};

/**
 * Mock the admin API: login (accepts only FAKE_ADMIN_PASSWORD, else 401 `{"error": ...}`), logout, dashboard
 * counts, and an in-memory skills CRUD. State is per call, so each test gets a fresh store.
 * Any other `/api/admin/*` call is answered 404 so an unmocked admin call fails loudly.
 */
export async function mockAdminApi(page: Page): Promise<{ skills: SkillRow[] }> {
  const store = { skills: [] as SkillRow[] };
  let nextId = 1;

  await page.route('**/api/admin/**', async (route: Route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api\/admin/, '');
    const method = req.method();
    const authed = req.headers()['authorization'] === `Bearer ${FAKE_ADMIN_TOKEN}`;

    if (path === '/login' && method === 'POST') {
      const body = req.postDataJSON() as { password?: string };
      if (body.password !== FAKE_ADMIN_PASSWORD) {
        return route.fulfill({ status: 401, json: { error: 'Invalid password' } });
      }
      return route.fulfill({ json: { token: FAKE_ADMIN_TOKEN, expires_at: fakeExpiry() } });
    }
    if (!authed) return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });

    if (path === '/logout' && method === 'POST') return route.fulfill({ status: 204 });
    if (path === '/dashboard' && method === 'GET') {
      return route.fulfill({
        json: {
          experiences: 3, skills: store.skills.length, education: 1, links: 3,
          faq_responses: 2, gaps_weaknesses: 1, ai_instructions: 4,
        },
      });
    }
    if (path === '/skills' && method === 'GET') return route.fulfill({ json: store.skills });
    if (path === '/skills' && method === 'POST') {
      const row: SkillRow = { id: nextId++, created_at: '2026-01-01T00:00:00Z', ...req.postDataJSON() };
      store.skills.push(row);
      return route.fulfill({ status: 201, json: row });
    }
    const m = path.match(/^\/skills\/(\d+)$/);
    if (m) {
      const idx = store.skills.findIndex((s) => s.id === Number(m[1]));
      if (idx < 0) return route.fulfill({ status: 404, json: { error: 'Not found' } });
      if (method === 'PUT') {
        store.skills[idx] = { ...store.skills[idx], ...req.postDataJSON() };
        return route.fulfill({ json: store.skills[idx] });
      }
      if (method === 'DELETE') {
        store.skills.splice(idx, 1);
        return route.fulfill({ status: 204 });
      }
    }
    return route.fulfill({ status: 404, json: { error: `unmocked admin call: ${method} ${path}` } });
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
