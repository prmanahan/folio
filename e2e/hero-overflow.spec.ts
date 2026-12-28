/**
 * E2E regression test for the hero hub vertical-overflow bug.
 *
 * Spec: docs/specs/2026-04-13-hero-hub-vertical-overflow.md (task #382)
 *
 * The original bug: with a 700-char single-paragraph elevator_pitch, the
 * .hero section grew past the viewport on iPhone SE / iPhone 14 / iPad
 * landscape / 13" laptop, pushing the .skills-banner below the fold. The fix
 * caps .hero at 100svh − nav-height, renders only pitch_short on the hub
 * (≤280 chars), and lifts the SkillsBanner out of .hero into the parent layout
 * so its position is determined by document flow.
 *
 * This spec uses an inline mock that mirrors the live-profile fixture
 * shipped at libs/site-core/db/fixtures/live_profile.json. It is intentionally
 * a static copy — keep the two in sync if the live fixture changes.
 */

import type { Page } from '@playwright/test';
import { test, expect, mockPublicApi, REALISTIC_SKILLS } from './fixtures';

// pitch_long is the actual 700+ char pitch from peter.manahan.io captured
// 2026-04-13. pitch_short is a representative ≤280-char tweet-length pitch
// used for the regression — Peter writes the real one as content work post-merge.
const LIVE_PROFILE = {
  name: 'Peter Manahan',
  email: 'prmanahan@pm.me',
  title: 'Software Architect',
  location: 'Fredericton, NB, Canada',
  phone: '506.292.4897',
  linkedin_url: 'https://www.linkedin.com/in/peter-manahan-4181839/',
  github_url: 'https://github.com/prmanahan',
  twitter_url: '',
  pitch_short:
    '15+ years across the full software delivery chain. Took teams from daily broken builds to predictable, high-frequency delivery. Builds developer productivity tooling and installation infrastructure used by 160 IBM products.',
  pitch_long:
    '15+ years across the full software delivery chain: developer, tester, release lead, installation architect, development manager, product owner, TPM, software architect. Led Agile teams building back-end services for security intelligence platforms. Took teams from daily broken builds to predictable, high-frequency delivery. Built developer productivity tooling including Backstage-based hubs, launched cloud-based offerings, designed automated systems that replaced manual quality gates, and delivered installation infrastructure used by 160 IBM products.',
  availability_status: 'available',
  availability_date: '',
  remote_preference: 'Remote or Fredericton, NB, Canada',
};

const LIVE_LINKS = [
  { id: 1, label: 'LinkedIn', url: 'https://linkedin.com/in/pmanahan', icon: 'linkedin', sort_order: 1 },
  { id: 2, label: 'GitHub', url: 'https://github.com/prmanahan', icon: 'github', sort_order: 2 },
  { id: 3, label: 'Email', url: 'mailto:prmanahan@pm.me', icon: 'mail', sort_order: 3 },
];

async function mockLiveProfile(page: Page) {
  // The layout's other calls (faq suggestions etc.) first, then the live data on top.
  await mockPublicApi(page);
  await page.route('**/api/profile', (route) => route.fulfill({ json: LIVE_PROFILE }));
  await page.route('**/api/links', (route) => route.fulfill({ json: LIVE_LINKS }));
  await page.route('**/api/skills', (route) => route.fulfill({ json: REALISTIC_SKILLS }));
}

// Test matrix from spec §Test Expectations — the seven viewports the bug
// matrix called out, including the borderline laptop and the wide desktop.
const VIEWPORTS = [
  { name: 'iPhone SE',     width: 375,  height: 667 },
  { name: 'iPhone 14',     width: 390,  height: 844 },
  { name: 'iPad portrait', width: 820,  height: 1180 },
  { name: 'iPad landscape',width: 1180, height: 820 },
  { name: '13" MBP',       width: 1440, height: 900 },
  { name: '16" MBP',       width: 1728, height: 1117 },
  { name: '27" monitor',   width: 2560, height: 1440 },
];

test.describe('hero hub vertical overflow regression (task #382)', () => {
  for (const vp of VIEWPORTS) {
    test(`hero fits within viewport at ${vp.name} (${vp.width}×${vp.height})`, async ({ page }) => {
      await mockLiveProfile(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: /Peter Manahan/i })).toBeVisible({
        timeout: 10000,
      });

      // .hero must not exceed the viewport height. We allow up to viewport
      // height (some breathing room for the nav is already accounted for via
      // 100svh − var(--nav-height)). The assertion is strict: the hero's
      // bottom edge must be ≤ viewport height.
      const hero = page.locator('.hero');
      await expect(hero).toBeVisible();
      const heroBox = await hero.boundingBox();
      expect(heroBox).not.toBeNull();
      expect(heroBox!.height).toBeLessThanOrEqual(vp.height);
    });

    test(`skills banner sits within initial viewport at ${vp.name}`, async ({ page }) => {
      await mockLiveProfile(page);
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await expect(page.getByRole('heading', { name: /Peter Manahan/i })).toBeVisible({
        timeout: 10000,
      });

      // SkillsBanner is now a sibling of .hero. The banner's bottom edge
      // (top + height) must be visible in the initial viewport with no scroll.
      // Some pixel slop accounts for sub-pixel layout differences across
      // browsers — 8px is generous and well within "no visible scroll needed".
      const banner = page.locator('.skills-banner');
      await expect(banner).toBeVisible();
      const bannerBox = await banner.boundingBox();
      expect(bannerBox).not.toBeNull();
      const bannerBottom = bannerBox!.y + bannerBox!.height;
      expect(bannerBottom).toBeLessThanOrEqual(vp.height + 8);
    });
  }

  // #5143: the checks above measure the .hero box, whose height is fixed in CSS, so they pass while
  // its content is clipped inside it. These measure the content. The wheel stands in for a swipe:
  // unlike scrollIntoView, it cannot scroll an `overflow: hidden` box.
  const PHONES = [
    { width: 390, height: 844 },
    { width: 375, height: 667 },
    { width: 320, height: 568 },
    { width: 844, height: 390 }, // held sideways: two-column layout (#5177)
  ];
  for (const vp of PHONES) {
    test(`name and Contact card are not cut off at ${vp.width}×${vp.height}`, async ({ page }) => {
      await mockLiveProfile(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(vp);
      await page.goto('/');
      await expect(page.locator('.banner-track')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);

      // The name, measured on its characters (nowrap text can run past its own box).
      const header = (await page.locator('header').boundingBox())!;
      const chars = await page.locator('.hero-name .char').evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).map((r) => ({ top: r.top, left: r.left, right: r.right })),
      );
      expect(Math.min(...chars.map((c) => c.top)), 'name top, below the header').toBeGreaterThanOrEqual(header.y + header.height);
      expect(Math.min(...chars.map((c) => c.left)), 'name left edge').toBeGreaterThanOrEqual(0);
      expect(Math.max(...chars.map((c) => c.right)), 'name right edge').toBeLessThanOrEqual(vp.width);

      // Swipe up over the hero until the whole Contact card is above the skills strip.
      await page.mouse.move(vp.width / 2, vp.height / 2);
      await expect
        .poll(async () => {
          await page.mouse.wheel(0, 150);
          const card = (await page.getByTestId('card-contact').boundingBox())!;
          const banner = (await page.locator('.skills-banner').boundingBox())!;
          return Math.round(card.y + card.height - banner.y);
        }, { message: 'px of the Contact card hidden under the skills strip', timeout: 5000 })
        .toBeLessThanOrEqual(0);
      const card = (await page.getByTestId('card-contact').boundingBox())!;
      expect(card.y, 'card top, below the header').toBeGreaterThanOrEqual(header.y + header.height);
      expect(card.x + card.width, 'card right edge').toBeLessThanOrEqual(vp.width);
    });
  }

  // #5142 F2: with 44 skills the conveyor has to stay readable. Speed = half the track / duration.
  for (const vp of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    test(`banner scrolls at a readable speed with 44 skills at ${vp.width}px`, async ({ page }) => {
      await mockLiveProfile(page);
      await page.setViewportSize(vp);
      await page.goto('/');
      const track = page.locator('.banner-track');
      await expect(track.locator('.skill-name')).toHaveCount(88);
      await expect
        .poll(() => track.evaluate((el: HTMLElement) => el.offsetWidth / 2 / parseFloat(getComputedStyle(el).animationDuration)))
        .toBeLessThanOrEqual(100);
      const speed = await track.evaluate((el: HTMLElement) => el.offsetWidth / 2 / parseFloat(getComputedStyle(el).animationDuration));
      expect(speed).toBeGreaterThanOrEqual(40);
    });
  }

  test('SkillsBanner is a DOM sibling of .hero, not a descendant', async ({ page }) => {
    await mockLiveProfile(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Peter Manahan/i })).toBeVisible({
      timeout: 10000,
    });

    // Structural assertion R2: .hero must NOT contain .skills-banner.
    const bannerInsideHero = await page.locator('.hero .skills-banner').count();
    expect(bannerInsideHero).toBe(0);

    // And .skills-banner must exist somewhere on the page.
    const bannerCount = await page.locator('.skills-banner').count();
    expect(bannerCount).toBe(1);
  });

  test('hub renders pitch_short, not pitch_long', async ({ page }) => {
    await mockLiveProfile(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Peter Manahan/i })).toBeVisible({
      timeout: 10000,
    });

    // pitch_short fragment present
    await expect(page.getByText(/15\+ years across the full software delivery chain/i).first()).toBeVisible();
    // pitch_long-only fragment must NOT appear (text from the long version)
    await expect(page.getByText(/installation architect, development manager/i)).toHaveCount(0);
  });
});
