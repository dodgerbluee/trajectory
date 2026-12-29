import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import request from 'supertest';

jest.mock('../../db/connection.js');
jest.mock('../../middleware/auth.js', () => {
  const asUser = (req: { userId?: number }, _res: unknown, next: () => void) => {
    req.userId = 7;
    next();
  };
  const pass = (_req: unknown, _res: unknown, next: () => void) => next();
  return {
    authenticate: asUser,
    authenticateHeaderOrQuery: asUser,
    optionalAuthenticate: pass,
    requireInstanceAdmin: pass,
  };
});

import { query } from '../../db/connection.js';
import { createApp } from '../../app.js';

const mockQuery = query as jest.MockedFunction<typeof query>;
const row = (accent: string | null) =>
  ({ rows: [{ theme: 'dark', date_format: null, accent }] }) as never;

describe('/api/users/me/preferences', () => {
  beforeEach(() => mockQuery.mockReset());

  it('returns null for an accent that was never picked', async () => {
    mockQuery.mockResolvedValue(row(null));
    const res = await request(createApp()).get('/api/users/me/preferences').expect(200);
    expect(res.body.data).toEqual({ theme: 'dark', date_format: 'MM/DD/YYYY', accent: null });
  });

  it('saves an accent for the signed-in user', async () => {
    mockQuery.mockResolvedValue(row('jade'));
    const res = await request(createApp())
      .patch('/api/users/me/preferences')
      .send({ accent: 'jade' })
      .expect(200);
    expect(mockQuery).toHaveBeenCalledWith('UPDATE users SET accent = $1 WHERE id = $2', ['jade', '7']);
    expect(res.body.data.accent).toBe('jade');
  });

  it.each(['neon', null, 5])('rejects %p', async (accent) => {
    await request(createApp()).patch('/api/users/me/preferences').send({ accent }).expect(400);
    expect(mockQuery).not.toHaveBeenCalledWith(expect.stringContaining('UPDATE'), expect.anything());
  });
});
