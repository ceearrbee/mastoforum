import { test, expect, type Page } from '@playwright/test';

/**
 * The preferences SidePanel in a real browser (jsdom has no layout): an aside
 * labelled by its title, not role=dialog; beside the page on desktop, full
 * width on a phone; Escape closes it and returns focus to the launcher.
 */

const PHONE = { width: 500, height: 800 };

// Guest state: the header gear is the launcher. A signed-in session opens
// settings from a menu item that unmounts on click.
async function openSettings(page: Page) {
  const gear = page.getByRole('button', { name: 'Settings' });
  await gear.waitFor();
  await gear.click();
  return gear;
}

async function assertPanelOpen(page: Page) {
  const panel = page.locator('.cds--side-panel--open');
  await expect(panel).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Preferences' })).toBeVisible();
  // A panel must not claim modal dialog semantics.
  await expect(page.locator('.cds--modal.is-visible')).toHaveCount(0);
  return panel;
}

test('settings opens as a side panel beside the page and returns focus', async ({ page }) => {
  await page.goto('/');
  const gear = await openSettings(page);

  const panel = await assertPanelOpen(page);
  // The panel slides in with a transform, so wait for its resting position.
  const vw = page.viewportSize()!.width;
  let box: { x: number; width: number } | null = null;
  await expect(async () => {
    const b = await panel.boundingBox();
    expect(b, 'panel rendered').not.toBeNull();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(vw + 1);
    box = { x: b!.x, width: b!.width };
  }).toPass({ timeout: 5_000 });
  // The panel leaves the feed visible beside it on desktop.
  expect(box!.width).toBeLessThan(vw - 100);
  await expect(page.locator('#main')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(gear).toBeFocused();
});

test('settings panel spans a phone viewport', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  const gear = await openSettings(page);

  const panel = await assertPanelOpen(page);
  // Carbon's md panel is a fixed 480px, so it nearly fills a 500px viewport.
  let box: { x: number; width: number } | null = null;
  await expect(async () => {
    const b = await panel.boundingBox();
    expect(b, 'panel rendered').not.toBeNull();
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(PHONE.width + 1);
    box = { x: b!.x, width: b!.width };
  }).toPass({ timeout: 5_000 });
  expect(box!.width).toBeGreaterThanOrEqual(PHONE.width - 24);
  // Focus moves into the panel on open (Done action).
  const focusedTag = await page.evaluate(() => document.activeElement?.closest('.cds--side-panel')?.tagName ?? null);
  expect(focusedTag, 'focus inside panel').not.toBeNull();

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(gear).toBeFocused();
});
