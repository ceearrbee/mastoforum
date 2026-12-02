import { afterEach, describe, expect, it } from 'vitest';
import {
  getMastodonApiVersion,
  getMastodonVersion,
  getMaxCharacters,
  getMediaLimits,
  getPollConfig,
  getStreamingUrl,
  isMastodonAtLeast,
  supportsGroupedNotifications,
  supportsLocalOnly,
  supportsQuotes,
  translationEnabled,
} from './instanceConfig';
import { DEFAULT_IMAGE_SIZE_LIMIT, DEFAULT_VIDEO_SIZE_LIMIT } from '../config';

function setConfig(config: unknown) {
  localStorage.setItem('masto_instance_config', JSON.stringify(config));
}

afterEach(() => {
  localStorage.clear();
});

describe('getMaxCharacters', () => {
  it('reads statuses.max_characters from the cached config', () => {
    setConfig({ statuses: { max_characters: 4096 } });
    expect(getMaxCharacters()).toBe(4096);
  });

  it('falls back to 500 when no config is cached', () => {
    expect(getMaxCharacters()).toBe(500);
  });

  it('falls back to 500 when the config is malformed', () => {
    localStorage.setItem('masto_instance_config', 'not json');
    expect(getMaxCharacters()).toBe(500);
  });
});

describe('getMediaLimits', () => {
  it('reads media attachment size limits', () => {
    setConfig({ media_attachments: { image_size_limit: 100, video_size_limit: 200 } });
    expect(getMediaLimits()).toEqual({ imageSizeLimit: 100, videoSizeLimit: 200 });
  });

  it('falls back to config defaults when missing', () => {
    expect(getMediaLimits()).toEqual({
      imageSizeLimit: DEFAULT_IMAGE_SIZE_LIMIT,
      videoSizeLimit: DEFAULT_VIDEO_SIZE_LIMIT,
    });
  });
});

describe('getPollConfig', () => {
  it('reads poll constraints from the cached config', () => {
    setConfig({
      polls: {
        max_options: 5,
        max_characters_per_option: 80,
        min_expiration: 60,
        max_expiration: 1000,
      },
    });
    expect(getPollConfig()).toEqual({
      maxOptions: 5,
      maxCharactersPerOption: 80,
      minExpiration: 60,
      maxExpiration: 1000,
    });
  });

  it('falls back to Mastodon defaults when missing', () => {
    expect(getPollConfig()).toEqual({
      maxOptions: 4,
      maxCharactersPerOption: 50,
      minExpiration: 300,
      maxExpiration: 2629746,
    });
  });
});

describe('supportsLocalOnly', () => {
  it('is true when the instance advertises misskey markdown support', () => {
    setConfig({ statuses: { supported_mime_types: ['text/plain', 'text/x.misskeymarkdown'] } });
    expect(supportsLocalOnly()).toBe(true);
  });

  it('is false for a vanilla Mastodon instance', () => {
    setConfig({ statuses: { max_characters: 500 } });
    expect(supportsLocalOnly()).toBe(false);
  });

  it('is false when no config is cached', () => {
    expect(supportsLocalOnly()).toBe(false);
  });
});

describe('getStreamingUrl', () => {
  it('reads urls.streaming from the cached config', () => {
    setConfig({ urls: { streaming: 'wss://stream.example/api/v1/streaming' } });
    expect(getStreamingUrl()).toBe('wss://stream.example/api/v1/streaming');
  });

  it('returns null when the instance advertises no streaming URL', () => {
    setConfig({ statuses: { max_characters: 500 } });
    expect(getStreamingUrl()).toBeNull();
  });

  it('returns null when no config is cached', () => {
    expect(getStreamingUrl()).toBeNull();
  });
});

describe('server version', () => {
  it('parses a Mastodon version with a suffix', () => {
    setConfig({ version: '4.4.2+glitch' });
    expect(getMastodonVersion()).toEqual([4, 4]);
    expect(isMastodonAtLeast(4, 4)).toBe(true);
    expect(isMastodonAtLeast(4, 5)).toBe(false);
    expect(isMastodonAtLeast(3, 9)).toBe(true);
  });

  it('treats compatible servers and missing versions as unknown', () => {
    setConfig({ version: '4.4.0 (compatible; GoToSocial 0.19.1)' });
    expect(getMastodonVersion()).toBeNull();
    expect(isMastodonAtLeast(4, 0)).toBe(false);
    setConfig({});
    expect(getMastodonVersion()).toBeNull();
  });

  it('reads api_versions.mastodon, defaulting to 0', () => {
    setConfig({ api_versions: { mastodon: 6 } });
    expect(getMastodonApiVersion()).toBe(6);
    setConfig({});
    expect(getMastodonApiVersion()).toBe(0);
  });
});

describe('translationEnabled', () => {
  it('reads configuration.translation.enabled', () => {
    setConfig({ translation: { enabled: true } });
    expect(translationEnabled()).toBe(true);
    setConfig({ translation: { enabled: false } });
    expect(translationEnabled()).toBe(false);
  });

  it('is off when the server reports nothing', () => {
    expect(translationEnabled()).toBe(false);
    setConfig({ statuses: { max_characters: 500 } });
    expect(translationEnabled()).toBe(false);
  });
});

describe('supportsGroupedNotifications', () => {
  it('is on from Mastodon 4.3, including forks and prereleases', () => {
    for (const version of ['4.3.0', '4.5.1', '4.4.0-alpha.2', '4.3.1+glitch', '5.0.0']) {
      setConfig({ version, api_versions: { mastodon: 1 } });
      expect(supportsGroupedNotifications(), version).toBe(true);
    }
  });

  it('is off before 4.3, whatever api_versions says', () => {
    setConfig({ version: '4.2.10' });
    expect(supportsGroupedNotifications()).toBe(false);
    setConfig({ version: '4.2.10', api_versions: { mastodon: 1 } });
    expect(supportsGroupedNotifications()).toBe(false);
  });

  it('is off on servers that imitate Mastodon, even when they report api_versions', () => {
    setConfig({ version: '0.0.0 (compatible; GoToSocial 0.19.1)', api_versions: { mastodon: 2 } });
    expect(supportsGroupedNotifications()).toBe(false);
    setConfig({ version: '2.7.2 (compatible; Pleroma 2.8.0)' });
    expect(supportsGroupedNotifications()).toBe(false);
  });

  it('falls back to api_versions when the version string cannot be parsed', () => {
    setConfig({ version: 'nightly', api_versions: { mastodon: 1 } });
    expect(supportsGroupedNotifications()).toBe(true);
  });

  it('is off when the config predates version detection', () => {
    expect(supportsGroupedNotifications()).toBe(false);
    setConfig({ statuses: { max_characters: 500 } });
    expect(supportsGroupedNotifications()).toBe(false);
  });
});

describe('supportsQuotes', () => {
  it.each([
    ['4.5.0', true],
    ['4.5.3+glitch', true],
    ['4.6.0', true],
    ['5.0.0', true],
    ['4.4.9', false],
    ['4.3.0', false],
  ])('Mastodon %s -> %s', (version, expected) => {
    setConfig({ version });
    expect(supportsQuotes()).toBe(expected);
  });

  it('is off for servers that only imitate Mastodon', () => {
    setConfig({ version: '4.5.0 (compatible; GoToSocial 0.20.0)' });
    expect(supportsQuotes()).toBe(false);
  });

  it('is off when no config is cached', () => {
    expect(supportsQuotes()).toBe(false);
  });
});
