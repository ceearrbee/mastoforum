/**
 * Single source of truth for app-level configuration.
 *
 * Branding / external links can be overridden at build time via Vite env vars
 * (`.env`, `.env.local`); everything else is a constant baked into the bundle.
 */

export const APP_CONFIG = {
  appName: import.meta.env.VITE_APP_NAME || 'mastoforum',
  repoUrl: import.meta.env.VITE_REPO_URL || 'https://github.com/ceearrbee/mastoforum',
} as const;

/**
 * Version stamp baked in at build time by Vite's `define` (see vite.config.ts),
 * so a deployed page can be tied back to the commit it was built from. The
 * `typeof` guards keep this importable outside a Vite build, where the
 * identifiers are simply absent.
 */
export const BUILD_INFO = {
  version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0',
  commit: typeof __BUILD_COMMIT__ === 'string' ? __BUILD_COMMIT__ : 'dev',
  /** ISO-8601 UTC timestamp of the build. */
  time: typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__ : '',
} as const;

/** OAuth scopes requested from the Mastodon instance. */
export const SCOPES = 'read write';

/** How many topic rows to fetch per Board page. */
export const BOARD_PAGE_SIZE = 40;

/** How many statuses to fetch per Feed page (before replies are filtered out). */
export const FEED_PAGE_SIZE = 40;

/** How many entries to keep in the recent-threads list. */
export const RECENT_THREADS_LIMIT = 15;

/** Featured tags a Mastodon account may have; the server rejects more. */
export const FEATURED_TAGS_LIMIT = 10;

/** How many watched threads are kept. */
export const WATCHED_THREADS_LIMIT = 50;

/** Watched threads whose context the left rail refreshes in the background. */
export const WATCH_REFRESH_LIMIT = 10;

/** Staleness and polling interval for watched-thread context (ms). */
export const WATCH_REFRESH_MS = 5 * 60_000;

/** Followed tags listed in the left rail before "Show all". */
export const RAIL_TAGS_LIMIT = 10;

/** Thread post count above which the post list is windowed (rendered on demand). */
export const THREAD_VIRTUALIZE_THRESHOLD = 60;

/** Board/Feed topic count above which the topic list is windowed. */
export const TOPIC_VIRTUALIZE_THRESHOLD = 100;

/** Character cap when generating a topic preview from a status. */
export const TOPIC_PREVIEW_CHARS = 60;

/** Fallback image upload limit when the instance config isn't cached. */
export const DEFAULT_IMAGE_SIZE_LIMIT = 8_388_608;

/** Fallback video upload limit when the instance config isn't cached. */
export const DEFAULT_VIDEO_SIZE_LIMIT = 41_943_040;

/** Breakpoint at which the side rail becomes an in-flow column (px). */
export const RAIL_BREAKPOINT = 1024;

/**
 * Viewport width (px) at which pages add a right column: the 240px rail,
 * the 780px reading column, a 280px aside, gaps and padding fit from here.
 */
export const ASIDE_BREAKPOINT = 1400;

/**
 * Broad, evergreen hashtags offered as starter "boards" on the first-run
 * screen. Instance-agnostic (no reliance on a trends API), so they work
 * everywhere — including servers that don't expose trending.
 */
export const STARTER_TAGS = [
  'introductions',
  'fediverse',
  'art',
  'photography',
  'books',
  'music',
  'technology',
  'science',
  'news',
  'writing',
  'gaming',
  'film',
] as const;
