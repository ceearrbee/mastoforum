import { test, expect } from '@playwright/test';
import {
  ROUTES,
  THEMES,
  VIEWPORTS,
  axeScan,
  seedSession,
  seedSettings,
  signedInLandmark,
  stubApi,
  viewportsFor,
  type Viewport,
} from './helpers';

/**
 * Accessibility matrix: axe (wcag2a + wcag2aa, incl. contrast, which jsdom
 * cannot check) over routes x themes x viewports. Any violation fails the test.
 */

async function scan(
  page: import('@playwright/test').Page,
  theme: string,
  viewport: Viewport,
  route: string,
) {
  await seedSession(page);
  await seedSettings(page, { theme });
  await stubApi(page);
  await page.setViewportSize(VIEWPORTS[viewport]);
  await page.goto(route);
  await page.waitForLoadState('networkidle');
  // networkidle can fire before React paints; scan only once signed-in UI is up.
  await expect(signedInLandmark(page, route)).toBeVisible();
  const { violations } = await axeScan(page).analyze();
  return violations.map((v) => ({
    id: v.id,
    targets: v.nodes.map((n) => n.target.join(' ')).sort(),
  }));
}

for (const theme of THEMES) {
  for (const viewport of viewportsFor(theme)) {
    for (const route of ROUTES) {
      test(`axe: ${theme}|${viewport}|${route}`, async ({ page }) => {
        const violations = await scan(page, theme, viewport, route);
        expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
      });
    }
  }
}
