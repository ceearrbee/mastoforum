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
  type Viewport,
} from './helpers';

/**
 * Axe matrix for the Carbon UIShell variant (?uishell), over the same routes,
 * themes and viewports as a11y.spec.ts. Any violation fails the test.
 */

const UISHELL = (route: string) => `${route}?uishell`;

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
  await page.goto(UISHELL(route));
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
  for (const viewport of Object.keys(VIEWPORTS) as Viewport[]) {
    for (const route of ROUTES) {
      test(`axe (uishell): ${theme}|${viewport}|${route}`, async ({ page }) => {
        const violations = await scan(page, theme, viewport, route);
        expect(violations, JSON.stringify(violations, null, 2)).toEqual([]);
      });
    }
  }
}
