/** Lets only a few passwords be hashed at once: each one takes 19 MiB and a good part of a processor. */

import { AppError } from '../../../middleware/error-handler.js';

const AT_ONCE = 3;
const WAITING = 12;

let running = 0;
const waiting: (() => void)[] = [];

export async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running < AT_ONCE) running++;
  else if (waiting.length < WAITING) await new Promise<void>((go) => waiting.push(go));
  else throw new AppError(429, 'Too many people are signing in right now. Try again in a moment.');
  try {
    return await work();
  } finally {
    // Whoever waited longest takes over this place
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}
