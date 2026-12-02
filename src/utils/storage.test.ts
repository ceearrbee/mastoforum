import { afterEach, describe, expect, it, vi } from 'vitest';
import { safeSetItem, STORAGE_KEYS } from './storage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('safeSetItem', () => {
  it('stores the value and returns true', () => {
    expect(safeSetItem('k', 'v')).toBe(true);
    expect(localStorage.getItem('k')).toBe('v');
  });

  it('returns false instead of throwing when the write is refused', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(safeSetItem('k', 'v')).toBe(false);
  });
});

describe('STORAGE_KEYS', () => {
  it('keeps the strings browsers already hold', () => {
    expect(STORAGE_KEYS).toMatchObject({
      settings: 'masto_settings',
      watchedThreads: 'watched_threads',
      recentThreads: 'recent_threads',
      boardVisits: 'board_visits',
      threadRead: 'mastoforum_thread_read',
      postCollapse: 'mastoforum_post_collapse',
      markers: 'mastoforum_markers',
      speakers: 'mastoforum_speakers',
      draftPrefix: 'mastoforum_draft:',
      instanceConfig: 'masto_instance_config',
      accounts: 'mastoforum_accounts',
      activeInstance: 'mastoforum_active_instance',
      guestInstance: 'mastoforum_guest_instance',
    });
  });

  it('has no two names sharing a value', () => {
    const values = Object.values(STORAGE_KEYS);
    expect(new Set(values).size).toBe(values.length);
  });
});
