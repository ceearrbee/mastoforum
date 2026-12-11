import { test, expect } from '@playwright/test';
import { ROUTES, THEMES, VIEWPORTS, seedSession, seedSettings, stubApi, viewportsFor } from './helpers';

/**
 * Visual snapshot matrix: routes x themes x viewports. The first run records
 * baselines, later runs fail on any difference. Snapshots depend on fonts and
 * GPU; regenerate with `npx playwright test visual-matrix --update-snapshots`.
 */

for (const theme of THEMES) {
  for (const viewport of viewportsFor(theme)) {
    for (const route of ROUTES) {
      test(`visual: ${theme}|${viewport}|${route}`, async ({ page }) => {
        await seedSession(page);
        await seedSettings(page, { theme });
        await stubApi(page);
        await page.setViewportSize(VIEWPORTS[viewport]);
        await page.goto(route);
        // Empty stubbed feeds keep the content static (no relative timestamps).
        await page.waitForLoadState('networkidle');
        // The footer build chip changes with the working tree. Hide it instead
        // of masking: a mask covers only the current bbox, so a width change
        // leaves an unmasked sliver.
        await page.addStyleTag({ content: 'footer p[class*="build"] { visibility: hidden; }' });
        await expect(page).toHaveScreenshot(`${theme}-${viewport}-${route === '/' ? 'home' : 'profile'}.png`, {
          fullPage: true,
          animations: 'disabled',
        });
      });
    }
  }
}
