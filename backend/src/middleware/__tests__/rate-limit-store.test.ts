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
  const hit = (store: BoundedStore, key: string, times = 1) => {
    let hits = 0;
    for (let i = 0; i < times; i++) hits = store.increment(key).totalHits;
    return hits;
  };

  it('stays within its size and keeps the counts that reached the limit when junk arrives', () => {
    const store = new BoundedStore(5, 1000, 10);
    hit(store, 'guesser', 5);
    for (let i = 0; i < 5000; i++) hit(store, `junk${i}`);
    expect(store.size).toBe(10);
    expect(hit(store, 'guesser')).toBe(6);
  });

  it('drops the oldest count below the limit first', () => {
    const store = new BoundedStore(5, 1000, 2);
    hit(store, 'old', 2);
    hit(store, 'newer', 2);
    hit(store, 'newest');
    expect(hit(store, 'newer')).toBe(3);
    expect(hit(store, 'old')).toBe(1);
  });

  it('never takes tries away from someone new, even when every count reached the limit', () => {
    const store = new BoundedStore(2, 1000, 3);
    for (const key of ['a', 'b', 'c']) hit(store, key, 2);
    expect(hit(store, 'someone', 20)).toBe(1);
    expect(hit(store, 'a')).toBe(3);
    expect(store.size).toBe(3);
  });

  it('makes room when counts run out', () => {
    vi.useFakeTimers();
    try {
      const store = new BoundedStore(1, 1000, 2);
      hit(store, 'a');
      hit(store, 'b');
      vi.advanceTimersByTime(1001);
      expect(hit(store, 'c')).toBe(1);
      expect(store.size).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
