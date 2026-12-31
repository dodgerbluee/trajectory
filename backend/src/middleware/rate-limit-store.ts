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

/**
 * Keeps a limited number of counters. When they are all in use, none is thrown out, because then
 * junk could wipe the count of someone who is guessing. New visitors share a fixed set of spare
 * counters until old ones run out.
 */
export class BoundedStore implements Store {
  localKeys = true;
  private windowMs = 60_000;
  // Every counter lasts equally long, so the oldest is always first.
  private readonly counters = new Map<string, { totalHits: number; resetTime: Date }>();
  private readonly spare = new Map<string, { totalHits: number; resetTime: Date }>();

  constructor(
    private readonly max = 10_000,
    private readonly spares = 1024
  ) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  get size(): number {
    return this.counters.size + this.spare.size;
  }

  private dropExpired(): void {
    const now = Date.now();
    for (const [key, { resetTime }] of this.counters) {
      if (resetTime.getTime() > now) break;
      this.counters.delete(key);
    }
  }

  private place(key: string): [Map<string, { totalHits: number; resetTime: Date }>, string] {
    if (this.counters.has(key) || this.counters.size < this.max) return [this.counters, key];
    return [this.spare, String(crypto.createHash('sha256').update(key).digest().readUInt32BE() % this.spares)];
  }

  increment(key: string): ClientRateLimitInfo {
    this.dropExpired();
    const [counters, name] = this.place(key);
    let counter = counters.get(name);
    if (!counter || counter.resetTime.getTime() <= Date.now()) {
      counter = { totalHits: 0, resetTime: new Date(Date.now() + this.windowMs) };
      counters.set(name, counter);
    }
    counter.totalHits++;
    return { ...counter };
  }

  decrement(key: string): void {
    const [counters, name] = this.place(key);
    const counter = counters.get(name);
    if (counter && counter.totalHits > 0) counter.totalHits--;
  }

  resetKey(key: string): void {
    const [counters, name] = this.place(key);
    counters.delete(name);
  }
}
