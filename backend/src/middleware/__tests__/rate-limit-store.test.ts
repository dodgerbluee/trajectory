import { describe, expect, it, vi } from 'vitest';
import { addressKey, BoundedStore, shortKey } from '../rate-limit-store.js';

describe('an address', () => {
  it.each([
    ['192.0.2.7', '192.0.2.7'],
    ['::ffff:192.0.2.7', '192.0.2.7'],
    ['::ffff:c000:207', '192.0.2.7'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:0DB8:1:2::9', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['fe80::1%en0', 'fe80:0:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
  ])('%s counts as %s', (ip, key) => expect(addressKey(ip)).toBe(key));

  it('keeps other networks apart', () => {
    expect(addressKey('2001:db8:1:3::1')).not.toBe(addressKey('2001:db8:1:2::1'));
  });
});

it('makes keys of one short length that differ with every part', () => {
  expect(shortKey('a', 'x'.repeat(1_000_000))).toHaveLength(24);
  expect(shortKey('a|b', 'c')).not.toBe(shortKey('a', 'b|c'));
});

describe('the store', () => {
  const make = (max: number, spares: number) => {
    const store = new BoundedStore(max, spares);
    store.init({ windowMs: 1000 } as never);
    return store;
  };

  it('stays within its size and keeps the counts it had when junk arrives', () => {
    const store = make(10, 4);
    for (let i = 0; i < 4; i++) store.increment('guesser');
    for (let i = 0; i < 5000; i++) store.increment(`junk${i}`);
    expect(store.size).toBeLessThanOrEqual(14);
    expect(store.increment('guesser').totalHits).toBe(5);
  });

  it('still counts someone new when it is full', () => {
    const store = make(1, 1);
    store.increment('first');
    store.increment('second');
    expect(store.increment('second').totalHits).toBe(2);
    store.decrement('second');
    expect(store.increment('second').totalHits).toBe(2);
  });

  it('makes room when counts run out', () => {
    vi.useFakeTimers();
    try {
      const store = make(2, 1);
      store.increment('a');
      store.increment('b');
      vi.advanceTimersByTime(1001);
      expect(store.increment('c').totalHits).toBe(1);
      expect(store.size).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
