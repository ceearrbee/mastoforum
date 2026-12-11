import AxeBuilder from "@axe-core/playwright";
import type { Locator, Page } from "@playwright/test";

/**
 * Shared e2e harness: seeded fake session, stubbed Mastodon API, axe helper.
 * Stubs are anchored to FAKE because an unanchored api glob also matches the
 * app's Vite modules under src/hooks/api/ and serves them as JSON.
 */

export const FAKE = "https://fake.test";

export const ACCOUNT = {
  id: "acc1",
  acct: "ada@social",
  username: "ada",
  displayName: "Ada Lovelace",
  avatar: "",
  note: "<p>First programmer.</p>",
  emojis: [],
  bot: false,
  locked: false,
  createdAt: "2019-03-08T00:00:00.000Z",
  followersCount: 0,
  followingCount: 0,
  statusesCount: 0,
  fields: [],
};

// The signed-in viewer; a different account from ACCOUNT so profiles render as someone else's.
export const VIEWER = {
  ...ACCOUNT,
  id: "me",
  acct: "grace",
  username: "grace",
  displayName: "Grace Hopper",
};

export async function seedSession(page: Page) {
  await page.addInitScript((url) => {
    localStorage.setItem("masto_instance", url);
    localStorage.setItem("masto_access_token", "faketoken");
    localStorage.setItem("masto_client_id", "fake");
    localStorage.setItem("mastoforum_active_instance", url);
    localStorage.setItem(
      "mastoforum_accounts",
      JSON.stringify({ [url]: { url, token: "faketoken", clientId: "fake" } }),
    );
  }, FAKE);
}

/**
 * Seeds `masto_settings` (the key in src/utils/storage.ts). Pass partial
 * settings; they merge over defaults on app boot.
 */
export async function seedSettings(
  page: Page,
  settings: Record<string, unknown>,
) {
  await page.addInitScript((s) => {
    localStorage.setItem("masto_settings", JSON.stringify(s));
  }, settings);
}

export async function stubApi(page: Page) {
  // Catch-all empty first; specific overrides registered after (last wins).
  await page.route(`${FAKE}/api/**`, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: "[]" }),
  );
  await page.route(`${FAKE}/api/v1/accounts/verify_credentials**`, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(VIEWER),
    }),
  );
  await page.route(`${FAKE}/api/v1/accounts/lookup**`, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(ACCOUNT),
    }),
  );
  await page.route(`${FAKE}/api/v2/search**`, (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        accounts: [ACCOUNT],
        statuses: [],
        hashtags: [{ name: "linux" }],
      }),
    }),
  );
}

export const axeScan = (page: Page) =>
  new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]);

// The four themes reachable through settings: Carbon white / g90 / white+hc /
// g100+hc. g10 is not user-reachable in this app.
export const THEMES = ["light", "dark", "hc-light", "hc-dark"] as const;
export const ROUTES = ["/", "/@ada@social"] as const;

export const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  mobile: { width: 375, height: 800 },
} as const;

export type Viewport = keyof typeof VIEWPORTS;

// HC themes only run on desktop: their borders behave the same at both
// breakpoints, and this bounds the matrix runtime.
export const viewportsFor = (theme: string): Viewport[] =>
  theme === "hc-light" || theme === "hc-dark"
    ? ["desktop"]
    : ["desktop", "mobile"];

/** Element that is visible only once the signed-in page for `route` has rendered. */
export const signedInLandmark = (page: Page, route: string): Locator =>
  route === "/"
    ? page.getByPlaceholder(/Search people, posts/i)
    : page.getByRole("heading", { name: ACCOUNT.displayName });
