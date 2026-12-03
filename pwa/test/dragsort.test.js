import { describe, it, expect } from 'vitest';
import { slotFor, pickList } from '../js/dragsort.js';

describe('slotFor: where a dragged row lands among the others', () => {
  it('before the first row whose middle is below the finger', () => {
    expect(slotFor([10, 30, 50], 5)).toBe(0);
    expect(slotFor([10, 30, 50], 31)).toBe(2);
    expect(slotFor([10, 30, 50], 99)).toBe(3);
    expect(slotFor([], 99)).toBe(0);
  });
});
describe('pickList: which list (loose trips or a folder) the finger is over', () => {
  const zones = [{ top: 0, bottom: 100 }, { top: 120, bottom: 200 }, { top: 220, bottom: 260 }];
  it('the one under the finger', () => { expect(pickList(zones, 150)).toBe(1); });
  it('in a gap or past the ends, the nearest one', () => {
    expect(pickList(zones, 112)).toBe(1);
    expect(pickList(zones, 108)).toBe(0);
    expect(pickList(zones, 400)).toBe(2);
    expect(pickList(zones, -50)).toBe(0);
  });
});
