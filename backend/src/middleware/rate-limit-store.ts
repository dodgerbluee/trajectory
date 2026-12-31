/** Counts for the rate limits, in memory that cannot grow without end. */

import crypto from 'crypto';
import { isIP } from 'net';
import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';

/** The same short length whatever was sent. */
export const shortKey = (...parts: string[]): string =>
  crypto.createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 24);

/** A connection usually gets a whole /64 of IPv6 addresses, so those count as one. */
export function addressKey(ip: string | undefined): string {
  const address = (ip ?? '').replace(/%.*$/, '').toLowerCase();
  if (isIP(address) !== 6) return address;
  // An IPv4 address at the end takes the place of two groups
  const plain = address.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/, (_all, a, b, c, d) =>
    [(+a << 8) | +b, (+c << 8) | +d].map((group) => group.toString(16)).join(':')
  );
  const [start, end] = plain.split('::').map((half) => (half ? half.split(':') : []));
  const zeros = Array<string>(end ? 8 - start.length - end.length : 0).fill('0');
  const groups = [...start, ...zeros, ...(end ?? [])].map((group) => parseInt(group, 16));
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return groups.slice(6).flatMap((group) => [group >> 8, group & 255]).join('.');
  }
  return `${groups.slice(0, 4).map((group) => group.toString(16)).join(':')}::/64`;
}

interface Counter {
  totalHits: number;
  resetTime: Date;
}

/**
 * Keeps a limited number of counters. When they are all in use, the oldest one still below the limit
 * makes room, so junk can't push out someone who has reached it. If every counter has reached it, new
 * ones are not counted at all: junk must never use up the tries of someone else.
 */
export class BoundedStore implements Store {
  localKeys = true;
  // Every counter lasts equally long, so the oldest is always first.
  private readonly counters = new Map<string, Counter>();

  constructor(
    private readonly limit: number,
    private windowMs = 60_000,
    private readonly max = 10_000
  ) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  get size(): number {
    return this.counters.size;
  }

  private dropExpired(): void {
    const now = Date.now();
    for (const [key, { resetTime }] of this.counters) {
      if (resetTime.getTime() > now) break;
      this.counters.delete(key);
    }
  }

  private makeRoom(): boolean {
    if (this.counters.size < this.max) return true;
    for (const [key, { totalHits }] of this.counters) {
      if (totalHits < this.limit) return this.counters.delete(key);
    }
    return false;
  }

  increment(key: string): ClientRateLimitInfo {
    this.dropExpired();
    let counter = this.counters.get(key);
    if (!counter) {
      counter = { totalHits: 0, resetTime: new Date(Date.now() + this.windowMs) };
      if (this.makeRoom()) this.counters.set(key, counter);
    }
    counter.totalHits++;
    return { ...counter };
  }

  decrement(key: string): void {
    const counter = this.counters.get(key);
    if (counter && counter.totalHits > 0) counter.totalHits--;
  }

  resetKey(key: string): void {
    this.counters.delete(key);
  }
}
