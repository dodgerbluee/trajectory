import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp, parseTrustProxy } from '../app.js';
import { getLogBuffer } from '../middleware/error-logger.js';
import { as, createScene, PASSWORD } from '../test/helpers.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trajectory-frontend-'));
let api: ReturnType<typeof request>;

beforeAll(() => {
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'index.html'), '<title>Trajectory</title>');
  fs.writeFileSync(path.join(dir, 'assets', 'app-abc123.js'), '1');
  fs.writeFileSync(path.join(dir, 'assets', 'index-abc123.js'), '1');
  fs.writeFileSync(path.join(dir, 'recover.js'), 'recover()');
  vi.stubEnv('FRONTEND_DIR', dir);
  api = request(createApp());
});
afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true });
});

describe('the web app', () => {
  it('is served for any page, and always checked for a new version', async () => {
    for (const url of ['/', '/visits/12']) {
      const res = await api.get(url).expect(200);
      expect(res.text).toContain('Trajectory');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('caches hashed files for good, and gives 404 for missing ones', async () => {
    const res = await api.get('/assets/app-abc123.js').expect(200);
    expect(res.headers['cache-control']).toContain('immutable');
    await api.get('/assets/old-build.js').expect(404);
  });

  it('repairs a browser that asks for the main script of an older version', async () => {
    const current = await api.get('/assets/index-abc123.js').expect(200);
    expect(current.text).toBe('1');
    const gone = await api.get('/assets/index-Old_1-x.js').expect(200);
    expect(gone.text).toBe('recover()');
    expect(gone.headers['content-type']).toContain('javascript');
    expect(gone.headers['cache-control']).toBe('no-cache');
  });

  it('sends security headers', async () => {
    const { headers } = await api.get('/');
    expect(headers['content-security-policy']).toContain("script-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['access-control-allow-origin']).toBeUndefined();
    expect(headers['x-powered-by']).toBeUndefined();
  });
});

describe('the API', () => {
  it('answers unknown addresses with JSON, not the web app', async () => {
    const { owner } = await createScene();
    const res = await owner.get('/api/nope').expect(404);
    expect(res.body.error.message).toBe('Not found');
  });

  it('explains a bad or oversized body', async () => {
    const login = () => api.post('/api/auth/login').set('Content-Type', 'application/json');
    await login().send('{').expect(400);
    await login().send(JSON.stringify({ username: 'x'.repeat(2_000_000) })).expect(413);
  });

  it('keeps what people type out of the logs', async () => {
    const { owner, personId } = await createScene();
    const spies = (['log', 'warn', 'error'] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));
    vi.stubEnv('NODE_ENV', 'development');
    const logged = as(owner.id, owner.username, createApp());
    await logged.post('/api/visits?note=PRIVATE', { person_id: personId, visit_type: 'x', visit_date: '2024-01-01', notes: 'PRIVATE' });
    const printed = JSON.stringify(spies.map((spy) => spy.mock.calls)) + JSON.stringify(getLogBuffer({ limit: 500, offset: 0 }));
    spies.forEach((spy) => spy.mockRestore());
    expect(printed).toContain('/api/visits');
    expect(printed).not.toContain('PRIVATE');
  });
});

describe('the log', () => {
  it('says who did what and how it went, once each, and leaves out reading and its own page', async () => {
    const spies = (['log', 'warn'] as const).map((level) => vi.spyOn(console, level).mockReturnValue());
    vi.stubEnv('NODE_ENV', 'development');
    const { owner, viewer, familyId } = await createScene();
    const logged = createApp();
    const [who, reader] = [as(owner.id, owner.username, logged), as(viewer.id, viewer.username, logged)];
    const before = getLogBuffer({}).total;
    await request(logged).post('/api/auth/login').send({ username: owner.username, password: PASSWORD }).expect(200);
    await request(logged).post('/api/auth/login').send({ username: 'typed-by-mistake', password: 'x' }).expect(401);
    await who.get('/api/families').expect(200);
    await who.patch(`/api/families/${familyId}`, { name: 'PRIVATE' }).expect(204);
    await reader.patch(`/api/families/${familyId}`, { name: 'PRIVATE' }).expect(403);
    await who.get('/api/admin/logs').expect(403);
    const { entries, total } = getLogBuffer({});
    spies.forEach((spy) => spy.mockRestore());
    const added = entries.slice(0, total - before).reverse();
    expect(added.map(({ level, message }) => `${level} ${message}`)).toEqual([
      `INFO ${owner.username} signed in`,
      'WARN POST /api/auth/login (401): Invalid username or password',
      expect.stringMatching(new RegExp(`^INFO ${owner.username}: PATCH /api/families/${familyId} \\(20\\d\\)$`)),
      expect.stringContaining(`WARN ${viewer.username}: PATCH /api/families/${familyId} (403): `),
      expect.stringContaining(`WARN ${owner.username}: GET /api/admin/logs (403): `),
    ]);
  });
});

describe('TRUST_PROXY', () => {
  it.each([
    [undefined, false],
    ['', false],
    ['false', false],
    ['true', 1],
    ['2', 2],
    ['10.0.0.0/8', '10.0.0.0/8'],
  ])('%j means %j', (value, expected) => {
    expect(parseTrustProxy(value)).toBe(expected);
  });
});
