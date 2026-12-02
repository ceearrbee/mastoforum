/**
 * Typed readers over the instance configuration cached at sign-in.
 *
 * `auth.ts::handleMastodonCallback` stores the raw `configuration` object from
 * `GET /api/v2/instance` under `masto_instance_config` (snake_case JSON, not
 * masto-normalised). These helpers parse it defensively and fall back to
 * sensible Mastodon defaults so every caller gets a usable value.
 */
import { DEFAULT_IMAGE_SIZE_LIMIT, DEFAULT_VIDEO_SIZE_LIMIT } from '../config';
import { STORAGE_KEYS } from './storage';

const STORAGE_KEY = STORAGE_KEYS.instanceConfig;

/** Mastodon's documented default status length. */
export const DEFAULT_MAX_CHARACTERS = 500;

interface RawConfig {
  statuses?: {
    max_characters?: number;
    supported_mime_types?: string[];
  };
  media_attachments?: {
    image_size_limit?: number;
    video_size_limit?: number;
  };
  polls?: {
    max_options?: number;
    max_characters_per_option?: number;
    min_expiration?: number;
    max_expiration?: number;
  };
  urls?: {
    streaming?: string;
  };
  translation?: {
    enabled?: boolean;
  };
  /** Copied from the top level of `GET /api/v2/instance` at sign-in. */
  version?: string;
  api_versions?: Record<string, number>;
}

export interface MediaLimits {
  imageSizeLimit: number;
  videoSizeLimit: number;
}

export interface PollConfig {
  maxOptions: number;
  maxCharactersPerOption: number;
  minExpiration: number;
  maxExpiration: number;
}

function readConfig(): RawConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as RawConfig;
  } catch {
    return {};
  }
}

export function getMaxCharacters(): number {
  return readConfig().statuses?.max_characters ?? DEFAULT_MAX_CHARACTERS;
}

export function getMediaLimits(): MediaLimits {
  const media = readConfig().media_attachments ?? {};
  return {
    imageSizeLimit: media.image_size_limit ?? DEFAULT_IMAGE_SIZE_LIMIT,
    videoSizeLimit: media.video_size_limit ?? DEFAULT_VIDEO_SIZE_LIMIT,
  };
}

export function getPollConfig(): PollConfig {
  const polls = readConfig().polls ?? {};
  return {
    maxOptions: polls.max_options ?? 4,
    maxCharactersPerOption: polls.max_characters_per_option ?? 50,
    minExpiration: polls.min_expiration ?? 300,
    maxExpiration: polls.max_expiration ?? 2629746,
  };
}

/**
 * Heuristic for instances that support local-only (`visibility: 'local'`)
 * posting — Pleroma/Akkoma/glitch-style servers advertise the misskey
 * markdown mime type. Vanilla Mastodon does not, so we keep the option hidden.
 */
export function supportsLocalOnly(): boolean {
  const types = readConfig().statuses?.supported_mime_types ?? [];
  return types.includes('text/x.misskeymarkdown');
}

/**
 * The instance's WebSocket streaming endpoint (`configuration.urls.streaming`
 * from `GET /api/v2/instance`), or `null` when the instance doesn't advertise
 * one — in which case live updates simply don't connect.
 */
export function getStreamingUrl(): string | null {
  const url = readConfig().urls?.streaming;
  return typeof url === 'string' && url.length > 0 ? url : null;
}

/**
 * The server's Mastodon version as [major, minor], or null when unknown or when
 * another server (GoToSocial, Pleroma) reports a "compatible" version string.
 */
export function getMastodonVersion(): [number, number] | null {
  const version = readConfig().version;
  if (typeof version !== 'string' || version.includes('compatible')) return null;
  const match = /^(\d+)\.(\d+)/.exec(version);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/** True on Mastodon `major.minor` or later; false when the version is unknown. */
export function isMastodonAtLeast(major: number, minor: number): boolean {
  const version = getMastodonVersion();
  if (!version) return false;
  return version[0] > major || (version[0] === major && version[1] >= minor);
}

/** `api_versions.mastodon` (Mastodon 4.3+), or 0 when the server does not report it. */
export function getMastodonApiVersion(): number {
  const value = readConfig().api_versions?.mastodon;
  return typeof value === 'number' ? value : 0;
}

/** True when the server offers `POST /api/v1/statuses/:id/translate` (`configuration.translation.enabled`). */
export function translationEnabled(): boolean {
  return readConfig().translation?.enabled === true;
}

/**
 * Grouped notifications (`GET /api/v2/notifications`) arrived with Mastodon 4.3,
 * the first release to report `api_versions`. Servers that only imitate
 * Mastodon (GoToSocial, Pleroma) say "compatible" and stay on v1.
 */
export function supportsGroupedNotifications(): boolean {
  if (getMastodonVersion()) return isMastodonAtLeast(4, 3);
  const version = readConfig().version;
  const imitation = typeof version === 'string' && version.includes('compatible');
  return !imitation && getMastodonApiVersion() >= 1;
}

/**
 * Quote posts (`quoted_status_id`, `quote_approval_policy`, `status.quote`)
 * arrived with Mastodon 4.5. Servers that imitate Mastodon report no version
 * here, so they never offer quote authoring.
 */
export function supportsQuotes(): boolean {
  return isMastodonAtLeast(4, 5);
}
