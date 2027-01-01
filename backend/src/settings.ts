/**
 * Checks the environment before anything starts, and names the variable that is wrong. JWT secrets are
 * checked in features/auth/service/secrets.ts.
 */

import express from 'express';
import { parseTrustProxy } from './app.js';
import { log } from './middleware/error-logger.js';

const isZone = (zone: string): boolean => {
  try {
    return !!new Intl.DateTimeFormat('en', { timeZone: zone });
  } catch {
    return false;
  }
};

export function checkSettings(env: NodeJS.ProcessEnv): { port: number } {
  const port = env.APP_PORT?.trim() || '5017';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error(`APP_PORT is '${port}'. Use a number from 1 to 65535.`);
  }
  // The driver also takes the parts from PGHOST and the like
  if (!env.DATABASE_URL?.trim() && !env.PGHOST) {
    throw new Error('DATABASE_URL is not set. It looks like postgresql://user:password@host:5432/database');
  }
  const proxies = parseTrustProxy(env.TRUST_PROXY);
  if (typeof proxies === 'string') {
    try {
      express().set('trust proxy', proxies);
    } catch {
      throw new Error(`TRUST_PROXY is '${proxies}'. Use the number of reverse proxies in front, usually 1, or their addresses.`);
    }
  }
  // Servers have run with this, in the database's zone, so it must not stop one after an update
  if (env.TZ && !isZone(env.TZ)) {
    log.warn(`TZ is '${env.TZ}', which is no known time zone, so days may start at the wrong time. Use a name such as America/New_York.`);
  }
  return { port: Number(port) };
}
