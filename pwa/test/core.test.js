// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { startPolling } from '../js/core.js';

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
});
