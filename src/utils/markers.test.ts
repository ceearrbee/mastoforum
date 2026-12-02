import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { mastodon } from 'masto';
import {
  createMarkerWriter,
  fetchServerMarker,
  getLocalMarker,
  isMarkersUnsupported,
  laterId,
  markersUnsupported,
  newestId,
  saveLocalMarker,
} from './markers';

const httpError = (statusCode: number) => Object.assign(new Error(`HTTP ${statusCode}`), { statusCode });
let instance = 0;

beforeEach(() => {
  // A fresh instance per test, because "unsupported" is remembered per instance.
  instance += 1;
  localStorage.setItem('mastoforum_active_instance', `https://i${instance}.example`);
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('laterId and newestId', () => {
  it('compares numerically by length, not as strings', () => {
    expect(laterId('99', '100')).toBe('100');
    expect(laterId('100', '99')).toBe('100');
    expect(newestId(['9', '110', '25'])).toBe('110');
  });

  it('prefers a present id over a missing one', () => {
    expect(laterId(undefined, '5')).toBe('5');
    expect(laterId('5', null)).toBe('5');
    expect(laterId(null, undefined)).toBeUndefined();
    expect(newestId([])).toBeUndefined();
  });
});

describe('isMarkersUnsupported', () => {
  it('is true for 404, 405, 501 and 403', () => {
    for (const status of [404, 405, 501, 403]) expect(isMarkersUnsupported(httpError(status))).toBe(true);
  });

  it('is false for network errors and server faults worth retrying', () => {
    expect(isMarkersUnsupported(new Error('offline'))).toBe(false);
    expect(isMarkersUnsupported(httpError(500))).toBe(false);
    expect(isMarkersUnsupported(httpError(409))).toBe(false);
  });
});

describe('local marker', () => {
  it('stores the first id and moves only forward', () => {
    expect(saveLocalMarker('home', '100')).toBe(true);
    expect(saveLocalMarker('home', '99')).toBe(false);
    expect(saveLocalMarker('home', '100')).toBe(false);
    expect(getLocalMarker('home')).toBe('100');
    expect(saveLocalMarker('home', '101')).toBe(true);
    expect(getLocalMarker('home')).toBe('101');
  });

  it('keeps the two timelines apart', () => {
    saveLocalMarker('home', '5');
    expect(getLocalMarker('notifications')).toBeUndefined();
  });

  it('keeps instances apart, since ids belong to one server', () => {
    saveLocalMarker('home', '5');
    localStorage.setItem('mastoforum_active_instance', 'https://other.example');
    expect(getLocalMarker('home')).toBeUndefined();
  });

  it('ignores corrupt storage', () => {
    localStorage.setItem('mastoforum_markers', '[1]');
    expect(getLocalMarker('home')).toBeUndefined();
    localStorage.setItem('mastoforum_markers', 'nope');
    expect(saveLocalMarker('home', '3')).toBe(true);
  });
});

describe('fetchServerMarker', () => {
  const clientWith = (fetch: () => Promise<unknown>) =>
    ({ v1: { markers: { fetch } } }) as unknown as mastodon.rest.Client;

  it('requests only the timeline it needs and returns its id', async () => {
    const fetch = vi.fn(async () => ({ home: { lastReadId: '7' } }));
    expect(await fetchServerMarker(clientWith(fetch), 'home')).toBe('7');
    expect(fetch).toHaveBeenCalledWith({ timeline: ['home'] });
  });

  it('returns null when the server has no marker yet', async () => {
    expect(await fetchServerMarker(clientWith(async () => ({})), 'home')).toBeNull();
  });

  it('returns null on 404 and does not ask that instance again', async () => {
    const fetch = vi.fn(async () => {
      throw httpError(404);
    });
    const client = clientWith(fetch);
    expect(await fetchServerMarker(client, 'home')).toBeNull();
    expect(markersUnsupported()).toBe(true);
    expect(await fetchServerMarker(client, 'notifications')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('rethrows other failures and does not mark the server unsupported', async () => {
    const client = clientWith(async () => {
      throw httpError(500);
    });
    await expect(fetchServerMarker(client, 'home')).rejects.toThrow('HTTP 500');
    expect(markersUnsupported()).toBe(false);
  });
});

describe('createMarkerWriter', () => {
  it('sends only the newest id once the delay passes without another call', async () => {
    vi.useFakeTimers();
    const write = vi.fn(async () => {});
    const writer = createMarkerWriter(write, 2000);
    writer.schedule('10');
    vi.advanceTimersByTime(1500);
    writer.schedule('12');
    writer.schedule('11');
    vi.advanceTimersByTime(1999);
    expect(write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('12');
  });

  it('never sends an id that is not newer than the last one acknowledged', async () => {
    const write = vi.fn(async () => {});
    const writer = createMarkerWriter(write, 0);
    writer.schedule('20');
    await writer.flush();
    writer.schedule('20');
    writer.schedule('19');
    await writer.flush();
    writer.schedule('21');
    await writer.flush();
    expect(write.mock.calls).toEqual([['20'], ['21']]);
  });

  it('never goes behind the id the server already holds', async () => {
    const write = vi.fn(async () => {});
    const writer = createMarkerWriter(write, 0);
    writer.noteServer('50');
    writer.schedule('40');
    writer.schedule('50');
    await writer.flush();
    expect(write).not.toHaveBeenCalled();
    writer.schedule('51');
    await writer.flush();
    expect(write).toHaveBeenCalledWith('51');
  });

  it('drops a queued id once the server marker turns out to be newer', async () => {
    const write = vi.fn(async () => {});
    const writer = createMarkerWriter(write, 0);
    writer.schedule('40');
    writer.noteServer('50');
    await writer.flush();
    expect(write).not.toHaveBeenCalled();
  });

  it('flush sends at once and does nothing when nothing is queued', async () => {
    const write = vi.fn(async () => {});
    const writer = createMarkerWriter(write, 60_000);
    await writer.flush();
    expect(write).not.toHaveBeenCalled();
    writer.schedule('5');
    await writer.flush();
    expect(write).toHaveBeenCalledWith('5');
  });

  it('stops writing for good after the server rejects the API', async () => {
    const write = vi.fn(async () => {
      throw httpError(404);
    });
    const writer = createMarkerWriter(write, 0);
    writer.schedule('1');
    await writer.flush();
    writer.schedule('2');
    await writer.flush();
    expect(write).toHaveBeenCalledTimes(1);
    expect(markersUnsupported()).toBe(true);
  });

  it('keeps the id after a transient failure and sends it with the next one', async () => {
    const write = vi
      .fn<(id: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(undefined);
    const writer = createMarkerWriter(write, 0);
    writer.schedule('8');
    await writer.flush();
    expect(markersUnsupported()).toBe(false);
    await writer.flush();
    expect(write.mock.calls).toEqual([['8'], ['8']]);
  });

  it('sends writes one at a time, in order', async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    const write = vi.fn(async (id: string) => {
      order.push(`start ${id}`);
      if (id === '1') await new Promise<void>((resolve) => (release = resolve));
      order.push(`end ${id}`);
    });
    const writer = createMarkerWriter(write, 0);
    writer.schedule('1');
    const first = writer.flush();
    await vi.waitFor(() => expect(order).toEqual(['start 1']));
    writer.schedule('2');
    const second = writer.flush();
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
  });
});
