import { expect, it } from 'vitest';
import { inTurn } from '../hash-queue.js';

it('does three at once, lets twelve wait and refuses the rest', async () => {
  let running = 0;
  let most = 0;
  const work = async () => {
    most = Math.max(most, ++running);
    await new Promise((go) => setTimeout(go, 5));
    running--;
  };
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => inTurn(work)));
  expect(most).toBe(3);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(15);
  for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ statusCode: 429 });
});

it('gives the place back after a failure', async () => {
  for (let i = 0; i < 4; i++) await expect(inTurn(() => Promise.reject(new Error('no')))).rejects.toThrow('no');
  expect(await inTurn(async () => 'done')).toBe('done');
});
