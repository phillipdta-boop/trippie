// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { startPolling, pickRelay } from '../js/core.js';

const setHidden = (v) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
};
afterEach(() => { vi.useRealTimers(); setHidden(false); });

describe('startPolling', () => {
  it('runs now and every interval, pauses while hidden, catches up when shown, stops', () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const stop = startPolling(fn, 1000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(fn).toHaveBeenCalledTimes(3);
    setHidden(true);
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(3);
    setHidden(false);
    expect(fn).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(4);
  });
  it('passes alive() so a response that lands after stop() is dropped', async () => {
    const releases = [];
    const drawn = [];
    const poll = async (alive) => {
      await new Promise((r) => releases.push(r));
      drawn.push(alive());
    };
    const stopA = startPolling(poll, 1000);
    releases[0]();   // response arrives while the screen is still open
    await new Promise((r) => setTimeout(r, 0));
    const stopB = startPolling(poll, 1000);
    stopB();         // user leaves the screen while the request is in flight
    releases[1]();
    await new Promise((r) => setTimeout(r, 0));
    stopA();
    expect(drawn).toEqual([true, false]);
  });
});

describe('pickRelay', () => {
  const DEF = 'https://default.relay';
  it('ignores ?relay= from a link on the published site', () => {
    expect(pickRelay({ search: '?relay=https://evil.example', hostname: 'phillipdta-boop.github.io', stored: null, fallback: DEF }))
      .toEqual({ url: DEF, store: null });
  });
  it('keeps a relay the user saved in Settings', () => {
    expect(pickRelay({ search: '?relay=https://evil.example', hostname: 'phillipdta-boop.github.io', stored: 'https://mine.workers.dev', fallback: DEF }))
      .toEqual({ url: 'https://mine.workers.dev', store: null });
  });
  it('accepts ?relay= on localhost and remembers it', () => {
    expect(pickRelay({ search: '?relay=http://localhost:8787', hostname: 'localhost', stored: null, fallback: DEF }))
      .toEqual({ url: 'http://localhost:8787', store: 'http://localhost:8787' });
    expect(pickRelay({ search: '', hostname: '127.0.0.1', stored: 'http://localhost:8787', fallback: DEF }))
      .toEqual({ url: 'http://localhost:8787', store: null });
  });
});
