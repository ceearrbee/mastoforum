import { test, expect } from '@playwright/test';
import { ACCOUNT, FAKE, seedSession, stubApi } from './helpers';

/**
 * Carbon PageHeader stacks pageActions under the title on narrow viewports.
 * jsdom has no layout, so a real browser checks that the Board, Profile and
 * Search headers and their actions stay inside a phone-size viewport.
 */

const PHONE = { width: 500, height: 800 };

async function assertInViewport(box: { x: number; y: number; width: number; height: number } | null) {
  expect(box, 'element rendered').not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(PHONE.width + 1);
  expect(box!.y + box!.height).toBeLessThanOrEqual(PHONE.height + 1);
}

test('board header keeps its actions on screen on a phone viewport', async ({ page }) => {
  await seedSession(page);
  await stubApi(page);
  await page.route(`${FAKE}/api/v1/tags/dnd`, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        name: 'dnd',
        url: `${FAKE}/tags/dnd`,
        history: [],
        following: false,
      }),
    }),
  );
  await page.setViewportSize(PHONE);
  await page.goto('/board/dnd');

  await expect(page.getByRole('heading', { name: '#dnd', level: 1 })).toBeVisible();
  const newTopic = page.locator('#main').getByRole('button', { name: 'New topic' });
  await newTopic.waitFor();
  await assertInViewport(await newTopic.boundingBox());
});

test('profile header keeps its actions on screen on a phone viewport', async ({ page }) => {
  await seedSession(page);
  await stubApi(page);
  // verify_credentials must match the routed account, or Profile shows the
  // guest action menu instead of Edit profile.
  await page.route(`${FAKE}/api/v1/accounts/verify_credentials**`, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ACCOUNT) }),
  );
  await page.setViewportSize(PHONE);
  await page.goto('/@ada@social');

  await expect(page.getByRole('heading', { name: 'Ada Lovelace', level: 1 })).toBeVisible();
  const edit = page.getByRole('button', { name: 'Edit profile' });
  await edit.waitFor();
  await assertInViewport(await edit.boundingBox());
});

test('search header title renders on a phone viewport', async ({ page }) => {
  await seedSession(page);
  await stubApi(page);
  await page.setViewportSize(PHONE);
  await page.goto('/search?q=linux');

  await expect(page.getByRole('heading', { name: 'Results for “linux”', level: 1 })).toBeVisible();
});
