import { test, expect, type Page } from '@playwright/test';
import { seedSession, seedSettings, stubApi } from './helpers';

/**
 * Carbon UIShell variant (VITE_CARBON_UISHELL, or ?uishell in dev builds). A
 * real browser checks skip-to-content, nav routing, the mobile drawer and the
 * keepNavOpen pin, which jsdom cannot lay out.
 */

const UISHELL = (route: string) => `${route}?uishell`;
const PHONE = { width: 500, height: 800 };

async function setup(page: Page, settings: Record<string, unknown> = {}) {
  await seedSession(page);
  if (Object.keys(settings).length) await seedSettings(page, settings);
  await stubApi(page);
}

async function menuButton(page: Page) {
  return page.locator('.cds--header__menu-toggle');
}

test('renders Carbon UIShell chrome: header, side nav, content', async ({ page }) => {
  await setup(page);
  await page.goto(UISHELL('/'));

  await expect(page.locator('header.cds--header')).toBeVisible();
  const nav = page.locator('nav.cds--side-nav');
  await expect(nav).toBeVisible();
  // Desktop: the rail is persistent, not an overlay drawer.
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
  await expect(page.locator('main#main.cds--content')).toBeVisible();
  // The persistent rail offsets the content by its 16rem width.
  await expect(page.locator('main#main')).toHaveCSS('margin-left', '256px');

  // Without isCollapsible Carbon hides the toggle at >= 66rem, so check it
  // still collapses the rail on desktop.
  const toggle = await menuButton(page);
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(nav).toHaveClass(/cds--side-nav--collapsed/);
  await expect(nav).not.toHaveClass(/cds--side-nav--expanded/);
  await expect(page.locator('main#main')).toHaveCSS('margin-left', '0px');
  await toggle.click();
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
});

test('skip-to-content link takes focus on first Tab and jumps to main', async ({ page }) => {
  await setup(page);
  await page.goto(UISHELL('/'));
  await expect(page.locator('header.cds--header')).toBeVisible();

  await page.keyboard.press('Tab');
  await expect(page.locator('.cds--skip-to-content')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});

test('nav routes and the active link matches the route', async ({ page }) => {
  await setup(page);
  await page.goto(UISHELL('/'));

  const nav = page.locator('nav.cds--side-nav');
  await nav.getByRole('link', { name: 'Feed' }).click();
  await expect(page).toHaveURL(/\/feed$/);
  await expect(nav.getByRole('link', { name: 'Feed' })).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current');

  await nav.getByRole('link', { name: 'Explore' }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(nav.getByRole('link', { name: 'Explore' })).toHaveAttribute('aria-current', 'page');
});

test('mobile drawer: opens with focus inside, Escape closes and returns focus', async ({ page }) => {
  await setup(page);
  await page.setViewportSize(PHONE);
  await page.goto(UISHELL('/'));

  const toggle = await menuButton(page);
  const nav = page.locator('nav.cds--side-nav');
  const main = page.locator('main#main');
  await expect(toggle).toBeVisible();
  // A closed drawer is inert, and the content is not inset (Carbon's
  // `.cds--side-nav ~ .cds--content` margin would waste 48px on a phone).
  await expect(nav).toHaveAttribute('inert', '');
  await expect(main).toHaveCSS('margin-left', '0px');

  await toggle.click();
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
  await expect(page.locator('.cds--side-nav__overlay-active')).toBeVisible();
  await expect(nav.locator('a[href], button').first()).toBeFocused();
  // The drawer overlays the content instead of shifting it.
  await expect(main).toHaveCSS('margin-left', '0px');

  await page.keyboard.press('Escape');
  await expect(nav).not.toHaveClass(/cds--side-nav--expanded/);
  await expect(toggle).toBeFocused();
  await expect(main).toHaveCSS('margin-left', '0px');

  // Reopen and close via the overlay.
  await toggle.click();
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
  // Click the overlay right of the 256px drawer.
  await page.locator('.cds--side-nav__overlay-active').click({ position: { x: 400, y: 5 }, force: true });
  await expect(nav).not.toHaveClass(/cds--side-nav--expanded/);
  await expect(toggle).toBeFocused();
});

test('resizing phone->desktop with the drawer open promotes the rail (no stale overlay)', async ({ page }) => {
  await setup(page);
  await page.setViewportSize(PHONE);
  await page.goto(UISHELL('/'));

  const nav = page.locator('nav.cds--side-nav');
  const main = page.locator('main#main');
  const toggle = await menuButton(page);
  await toggle.click();
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);

  // Crossing to desktop leaves navOpen unchanged, so React skips the state
  // update; the rail must still switch from overlay to persistent.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(main).toHaveCSS('margin-left', '256px');
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
  await expect(nav).not.toHaveAttribute('inert');

  // The first rail click after the resize must not close or inert the rail.
  await nav.getByRole('link', { name: 'Explore' }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
  await expect(nav).not.toHaveAttribute('inert');
});

test('keepNavOpen pins the nav open even on a phone viewport', async ({ page }) => {
  await setup(page, { keepNavOpen: true });
  await page.setViewportSize(PHONE);
  await page.goto(UISHELL('/'));

  const nav = page.locator('nav.cds--side-nav');
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
  // A pinned nav is persistent, with no drawer overlay.
  await expect(page.locator('.cds--side-nav__overlay-active')).toHaveCount(0);
  // Navigating must not close a pinned nav.
  await nav.getByRole('link', { name: 'Explore' }).click();
  await expect(page).toHaveURL(/\/explore$/);
  await expect(nav).toHaveClass(/cds--side-nav--expanded/);
});
