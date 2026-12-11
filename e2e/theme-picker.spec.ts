import { test, expect } from '@playwright/test';
import { stubApi } from './helpers';

/**
 * The theme picker is a RadioTile group inside the Preferences side panel
 * (role complementary). On a mobile viewport every tile must be visible and a
 * real click must persist the theme.
 */
test('theme picker tiles are visible and selectable on a mobile viewport', async ({ page }) => {
  await stubApi(page);
  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();

  const panel = page.getByRole('complementary', { name: 'Preferences' });
  await expect(panel).toBeVisible();
  const group = panel.getByRole('group', { name: 'Theme' });
  for (const name of [
    'System default',
    'Light',
    'Dark',
    'High contrast (light)',
    'High contrast (dark)',
  ]) {
    await expect(group.getByRole('radio', { name, exact: true })).toBeVisible();
  }

  // Click the tile label (the radio input itself is visually hidden by Carbon).
  await group.getByText('Dark', { exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('masto_settings') ?? '{}').theme))
    .toBe('dark');
  await expect(group.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked();
});
