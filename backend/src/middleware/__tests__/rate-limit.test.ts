import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { errorHandler } from '../error-handler.js';
import { createRequestLimiter } from '../rate-limit.js';

it('stops an address that sends more than 1000 requests a minute', async () => {
  const app = express();
  app.use(createRequestLimiter());
  app.get('/', (_req, res) => res.sendStatus(204));
  app.use(errorHandler);
  const server = app.listen(0);
  try {
    for (let i = 0; i < 20; i++) {
      const batch = await Promise.all(Array.from({ length: 50 }, () => request(server).get('/')));
      expect(batch.every((res) => res.status === 204)).toBe(true);
    }
    const refused = await request(server).get('/');
    expect(refused.status).toBe(429);
    expect(refused.body.error.message).toMatch(/too many requests/i);
  } finally {
    server.close();
  }
});
