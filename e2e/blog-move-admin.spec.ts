/**
 * BM-PW-5 (test plan docs/test-plans/2026-11-18-blog-move-test-plan.md), spec R-27:
 * the admin UI shows no articles surface after the blog move.
 *
 * The admin API is mocked (`mockAdminApi` in fixtures.ts): no backend, no real password,
 * no token.
 */
import { test, expect, expectDashboardCards, mockAdminApi, seedAdminSession } from './fixtures';

test.describe('Blog move — admin UI has no articles surface (R-27)', () => {
  test('dashboard and sidebar show no articles link, label, count or quick action', async ({ page }) => {
    // Given a logged-in admin session
    await mockAdminApi(page);
    await seedAdminSession(page, '/admin');

    // When the dashboard renders
    await expect(page.getByRole('heading', { name: /dashboard/i })).toBeVisible({ timeout: 10000 });
    // The counts have loaded: every card in <main> shows the number the mock served (control, so
    // absence below is not a blank page, and the sidebar's same-named links cannot satisfy it).
    await expectDashboardCards(page);

    // Then nothing points at, names or counts articles
    await expect(page.locator('a[href^="/admin/articles"]')).toHaveCount(0);
    await expect(page.getByText(/articles/i)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /new article/i })).toHaveCount(0);
  });
});
