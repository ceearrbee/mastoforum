import { test, expect } from '@playwright/test';
import { FAKE, seedSession, seedSettings, stubApi } from './helpers';

/**
 * Skeleton motion checks on real computed styles (jsdom has none): the
 * animation is `none` under prefers-reduced-motion and runs otherwise. The
 * /blocks request is held open so the skeleton stays on screen.
 */

let releaseBlocks: () => void = () => {};

test.beforeEach(async ({ page }) => {
  await seedSession(page);
  await stubApi(page);
  // Hold /blocks until the test releases it.
  const gate = new Promise<void>((resolve) => {
    releaseBlocks = resolve;
  });
  await page.route(`${FAKE}/api/v1/blocks**`, async (r) => {
    await gate;
    await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
});

test.afterEach(() => releaseBlocks());

async function skeletonAnimationName(page: import('@playwright/test').Page) {
  await page.goto('/blocks');
  const skeleton = page.locator('[class*="cds--skeleton"]').first();
  await skeleton.waitFor({ state: 'visible', timeout: 5_000 });
  // Carbon animates the ::before pseudo-element, not the element itself.
  return skeleton.evaluate((el) => getComputedStyle(el, '::before').animationName);
}

test('skeleton animation is disabled under prefers-reduced-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await skeletonAnimationName(page)).toBe('none');
});

test('skeleton animates normally and is a Carbon skeleton', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const name = await skeletonAnimationName(page);
  expect(name).not.toBe('none');
});

test('avatar placeholder clips its shimmer layer to a circle', async ({ page }) => {
  // Carbon's shimmer is a ::before layer that ignores border-radius; without
  // overflow:hidden its square corners overhang the circle.
  await page.goto('/blocks');
  const avatar = page.locator('[class*="cds--skeleton__placeholder"]').first();
  await avatar.waitFor({ state: 'visible', timeout: 5_000 });
  const clip = await avatar.evaluate((el) => {
    const cs = getComputedStyle(el);
    const before = getComputedStyle(el, '::before');
    return {
      radius: cs.borderRadius,
      overflow: cs.overflow,
      beforeWidth: before.width,
      beforeHeight: before.height,
      ownWidth: cs.width,
      ownHeight: cs.height,
    };
  });
  expect(clip.radius).toBe('50%');
  expect(clip.overflow).toBe('hidden');
  expect(clip.ownWidth).toBe('32px');
  expect(clip.ownHeight).toBe('32px');
  expect(clip.beforeWidth).toBe('32px');
  expect(clip.beforeHeight).toBe('32px');
});

test('skeleton renders correctly in the dark theme', async ({ page }) => {
  // The visual matrix waits for networkidle, after the skeleton is gone, so
  // the dark-theme loading state is captured here. threshold: 0 because the
  // default YIQ tolerance absorbs dark-on-dark layout shifts.
  await seedSettings(page, { theme: 'dark' });
  await page.goto('/blocks');
  const avatar = page.locator('[class*="cds--skeleton__placeholder"]').first();
  await avatar.waitFor({ state: 'visible', timeout: 5_000 });
  // Every skeleton line (body and meta) must have Carbon's block margins zeroed.
  const margins = await page.$$eval('.cds--skeleton__text', (els) =>
    els.map((el) => getComputedStyle(el).marginBlockEnd),
  );
  expect(margins.length).toBeGreaterThanOrEqual(12); // 4 rows x 3 lines
  expect(new Set(margins)).toEqual(new Set(['0px']));
  await expect(page).toHaveScreenshot('skeleton-dark-blocks.png', {
    animations: 'disabled',
    threshold: 0,
  });
});
