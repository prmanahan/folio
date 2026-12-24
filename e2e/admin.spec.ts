import { test, expect, expectDashboardCards, FAKE_ADMIN_PASSWORD, mockAdminApi, seedAdminSession } from './fixtures';

/**
 * Admin UI e2e. The admin API is mocked (`mockAdminApi` in fixtures.ts): no backend, no real
 * ADMIN_PASSWORD, no token. Each test builds its own state; none depends on another.
 */

const SKILL = {
  skill_name: 'Seeded Skill', category: 'Testing', years_experience: 2, last_used: '2026',
  self_rating: 3, evidence: '', honest_notes: '',
};

function seedSkill(store: Awaited<ReturnType<typeof mockAdminApi>>, name = SKILL.skill_name) {
  store.skills.push({ id: 100, created_at: '2026-01-01T00:00:00Z', ...SKILL, skill_name: name });
}

test.describe('Admin — authentication', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApi(page);
  });

  test('login page loads', async ({ page }) => {
    await page.goto('/admin/login');
    await expect(page.getByText('Portfolio Admin')).toBeVisible();
    await expect(page.getByPlaceholder(/password/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();
  });

  test('login with correct password succeeds and redirects to dashboard', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByPlaceholder(/password/i).fill(FAKE_ADMIN_PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page).toHaveURL('/admin', { timeout: 10000 });
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible({ timeout: 10000 });
  });

  test('login with wrong password shows error', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByPlaceholder(/password/i).fill('wrongpassword');
    await page.getByRole('button', { name: /sign in/i }).click();
    // Should stay on login page and show the server's rejection
    await expect(page).toHaveURL('/admin/login');
    // Regex, not exact text: the page shows the raw JSON body today (#4965); tighten to exact text once fixed.
    await expect(page.getByText(/invalid password/i)).toBeVisible({ timeout: 5000 });
  });

  test('accessing /admin without auth redirects to login', async ({ page }) => {
    // Navigate without setting any token
    await page.goto('/admin');
    // The layout should redirect to /admin/login
    await expect(page).toHaveURL(/\/admin\/login/, { timeout: 10000 });
  });

  test('logout works', async ({ page }) => {
    await seedAdminSession(page, '/admin');
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /logout/i }).click();
    await expect(page).toHaveURL(/\/admin\/login/, { timeout: 10000 });
  });
});

test.describe('Admin — dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await mockAdminApi(page);
    await seedAdminSession(page, '/admin');
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible({ timeout: 10000 });
  });

  test('dashboard shows content count cards', async ({ page }) => {
    // Wait for counts to load, then every card shows the number the mock served (3/0/5/7/11/13/17, all distinct)
    await expect(page.getByText('Loading…')).toHaveCount(0, { timeout: 10000 });
    await expectDashboardCards(page);
  });

  test('can navigate to skills management', async ({ page }) => {
    // The sidebar has a "Skills" nav link — use the sidebar nav specifically
    await page.locator('aside').getByRole('link', { name: 'Skills' }).click();
    await expect(page).toHaveURL('/admin/skills');
  });
});

test.describe('Admin — skills CRUD', () => {
  test('skills list page loads', async ({ page }) => {
    const store = await mockAdminApi(page);
    seedSkill(store);
    await seedAdminSession(page, '/admin/skills');
    await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: '+ Add New' })).toBeVisible();
    // The seeded skill is listed
    await expect(page.getByText('Seeded Skill', { exact: true })).toBeVisible();
  });

  test('can create a new skill', async ({ page }) => {
    const store = await mockAdminApi(page);
    await seedAdminSession(page, '/admin/skills');
    await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: '+ Add New' }).click();

    // Form should appear with heading "New Skill"
    await expect(page.getByRole('heading', { name: 'New Skill' })).toBeVisible({ timeout: 5000 });

    // Fill in the skill name field
    await page.locator('#field-skill-name').fill('E2E Test Skill');
    await page.locator('#field-category').fill('Testing');
    await expect(page.getByLabel('Area')).toHaveValue('Testing');
    await expect(page.getByLabel(/years|last used|rating/i)).toHaveCount(0);

    // Save
    await page.getByRole('button', { name: 'Save' }).click();

    // Should return to list and show the new skill
    await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('E2E Test Skill', { exact: true })).toBeVisible({ timeout: 5000 });
    // The body the page sent is a valid SkillInput (the mock answers 422 otherwise)
    expect(store.lastBody).toMatchObject({ skill_name: 'E2E Test Skill', category: 'Testing' });
  });

  test('can edit a skill', async ({ page }) => {
    const store = await mockAdminApi(page);
    seedSkill(store, 'E2E Test Skill');
    await seedAdminSession(page, '/admin/skills');
    await expect(page.getByText('E2E Test Skill', { exact: true })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Edit' }).click();

    await expect(page.getByRole('heading', { name: 'Edit Skill' })).toBeVisible({ timeout: 5000 });

    // Modify the name
    await page.locator('#field-skill-name').fill('E2E Test Skill Updated');
    await page.getByRole('button', { name: 'Save' }).click();

    // Should return to list with updated name
    await expect(page.getByText('E2E Test Skill Updated', { exact: true })).toBeVisible({ timeout: 10000 });
    // The old name is gone and the store still holds exactly one row (updated, not duplicated)
    await expect(page.getByText('E2E Test Skill', { exact: true })).toHaveCount(0);
    expect(store.skills.map((s) => s.skill_name)).toEqual(['E2E Test Skill Updated']);
  });

  test('can delete a skill', async ({ page }) => {
    const store = await mockAdminApi(page);
    seedSkill(store, 'E2E Test Skill Updated');
    await seedAdminSession(page, '/admin/skills');
    await expect(page.getByText('E2E Test Skill Updated', { exact: true })).toBeVisible({ timeout: 10000 });

    // Delete is a two-step inline confirm ("Are you sure?" then "Yes, delete")
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Yes, delete' }).click();

    // The delete went through (not a 401 bounce to login): success toast, still on Skills, store emptied
    await expect(page.getByText('Skill deleted', { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible();
    await expect.poll(() => store.skills.length).toBe(0);
    // Skill should no longer appear
    await expect(page.getByText('E2E Test Skill Updated', { exact: true })).toHaveCount(0, { timeout: 10000 });
  });
});
