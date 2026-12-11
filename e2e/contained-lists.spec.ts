import { test, expect } from '@playwright/test';
import { FAKE, seedSession, stubApi } from './helpers';

/**
 * The account and tag list pages replace Carbon's absolute 64px action slot
 * with a grid. jsdom has no layout, so a real browser checks that row text
 * stays clear of the buttons and the buttons stay vertically centered.
 */

// 120 characters: wider than the name column at a 500px viewport, so it ellipsizes.
const LONG_NAME = `${'Ann With A Rather Long Display Name '.repeat(3)}Overflowing!`;

const blockedAccount = {
  id: '1',
  acct: 'ann@elsewhere.social',
  username: 'ann',
  display_name: LONG_NAME,
  avatar: '',
  emojis: [],
  url: `${FAKE}/@ann`,
};

test('block list rows keep actions beside the text and vertically centered', async ({ page }) => {
  await seedSession(page);
  await stubApi(page);
  await page.route(`${FAKE}/api/v1/blocks**`, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([blockedAccount]) }),
  );
  await page.setViewportSize({ width: 500, height: 800 });
  await page.goto('/blocks');

  const button = page.getByRole('button', { name: 'Unblock @ann@elsewhere.social' });
  // EmojiText wraps the text in an inline span; its parent is the clipped, ellipsizing box.
  const name = page.getByText(LONG_NAME, { exact: true }).locator('xpath=..');
  await name.waitFor();

  // The name must actually be clipped, or the overlap check below proves nothing.
  expect(await name.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

  const btnBox = (await button.boundingBox())!;
  const nameBox = (await name.boundingBox())!;
  expect(btnBox.x).toBeGreaterThanOrEqual(nameBox.x + nameBox.width);

  // Vertical centering: the button's center sits on the row's center.
  const row = page.locator('li', { has: button });
  const rowBox = (await row.boundingBox())!;
  const buttonCenter = btnBox.y + btnBox.height / 2;
  const rowCenter = rowBox.y + rowBox.height / 2;
  expect(Math.abs(buttonCenter - rowCenter)).toBeLessThan(3);
});
