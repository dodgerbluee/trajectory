/**
 * Who can reach what. The routes are read from the app itself, so adding one without
 * deciding who may use it fails here.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { pool } from '../../db/connection.js';
import { app, createScene, createUser, type TestUser } from '../../test/helpers.js';

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  handle: { stack?: Layer[] };
  regexp: RegExp;
}

function listRoutes(stack: Layer[], prefix = ''): string[] {
  return stack.flatMap((layer) => {
    if (layer.route) {
      const path = (prefix + layer.route.path).replace(/(.)\/$/, '$1');
      return Object.keys(layer.route.methods).map((method) => `${method.toUpperCase()} ${path}`);
    }
    if (!layer.handle.stack) return [];
    const mount = layer.regexp.source
      .replace('^', '')
      .replace('\\/?(?=\\/|$)', '')
      .replaceAll('(?:\\/([^/]+?))', '/:personId')
      .replaceAll('\\/', '/')
      .replaceAll('\\-', '-');
    return listRoutes(layer.handle.stack, prefix + mount);
  });
}

const routes = [...new Set(listRoutes((app as unknown as { _router: { stack: Layer[] } })._router.stack))].filter((route) =>
  route.includes(' /api/')
);

const PUBLIC = [
  'GET /api/auth/registration-code-required',
  'POST /api/auth/generate-registration-code',
  'POST /api/auth/verify-registration-code',
  'POST /api/auth/register',
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  'GET /api/auth/oauth/providers',
  'GET /api/auth/oauth/login',
  'GET /api/auth/oauth/callback',
  'POST /api/auth/oauth/link',
];

/** Routes that only touch the signed-in user's own account, or list what they can already see. */
const OWN = [
  'GET /api/auth/me',
  'PUT /api/auth/update-username',
  'PUT /api/auth/update-password',
  'POST /api/me/self-record',
  'POST /api/me/self-record/dismiss',
  'GET /api/users/me/preferences',
  'PATCH /api/users/me/preferences',
  'PATCH /api/users/me/onboarding',
  'GET /api/families',
  'POST /api/families',
  'POST /api/invites/accept',
  'GET /api/export',
  'GET /api/people',
  'GET /api/visits',
  'GET /api/illnesses',
];

const ADMIN = [
  'GET /api/users',
  'GET /api/users/:id',
  'POST /api/users/:id/change-password',
  'PUT /api/users/:id/instance-admin',
  'GET /api/admin/config',
  'PUT /api/admin/config',
  'GET /api/admin/logs',
];

/** Mounted without a person, these have no person to act on and answer 400. */
const NO_PERSON = [
  'GET /api/measurements',
  'POST /api/measurements',
  'GET /api/medical-events',
  'POST /api/medical-events',
];

const DAY = '2024-05-01';
const visit = { visit_date: DAY, visit_type: 'wellness', notes: 'x' };
const illness = { start_date: DAY, illness_types: ['flu'], notes: 'x' };
const measurement = { measurement_date: DAY, weight_value: 30 };
const event = { event_type: 'illness', start_date: DAY, description: 'x' };

/** Family records: strangers get 404 or 403, read-only members can look but not touch. */
const FAMILY: Record<string, object | undefined> = {
  'PATCH /api/families/:familyId': { name: 'x' },
  'DELETE /api/families/:familyId': undefined,
  'GET /api/families/:familyId/members': undefined,
  'PATCH /api/families/:familyId/members/:userId': { role: 'parent' },
  'DELETE /api/families/:familyId/members/:userId': undefined,
  'GET /api/families/:familyId/invites': undefined,
  'POST /api/families/:familyId/invites': { role: 'parent' },
  'DELETE /api/families/:familyId/invites/:inviteId': undefined,
  'POST /api/people': { family_id: ':familyId', name: 'x', date_of_birth: DAY, gender: 'male' },
  'GET /api/people/:personId': undefined,
  'PUT /api/people/:personId': { name: 'x' },
  'DELETE /api/people/:personId': undefined,
  'POST /api/people/:personId/avatar': {},
  'DELETE /api/people/:personId/avatar': undefined,
  'GET /api/avatars/:filename': undefined,
  'GET /api/people/:personId/measurements': undefined,
  'POST /api/people/:personId/measurements': measurement,
  'GET /api/people/:personId/measurements/:measurementId': undefined,
  'PUT /api/people/:personId/measurements/:measurementId': measurement,
  'DELETE /api/people/:personId/measurements/:measurementId': undefined,
  'GET /api/measurements/:measurementId': undefined,
  'PUT /api/measurements/:measurementId': measurement,
  'DELETE /api/measurements/:measurementId': undefined,
  'GET /api/people/:personId/medical-events': undefined,
  'POST /api/people/:personId/medical-events': event,
  'GET /api/people/:personId/medical-events/:eventId': undefined,
  'PUT /api/people/:personId/medical-events/:eventId': event,
  'DELETE /api/people/:personId/medical-events/:eventId': undefined,
  'GET /api/medical-events/:eventId': undefined,
  'PUT /api/medical-events/:eventId': event,
  'DELETE /api/medical-events/:eventId': undefined,
  'POST /api/visits': { person_id: ':personId', ...visit },
  'GET /api/visits/:visitId': undefined,
  'GET /api/visits/:visitId/history': undefined,
  'PUT /api/visits/:visitId': visit,
  'DELETE /api/visits/:visitId': undefined,
  'POST /api/illnesses': { person_id: ':personId', ...illness },
  'GET /api/illnesses/:illnessId': undefined,
  'GET /api/illnesses/:illnessId/history': undefined,
  'PUT /api/illnesses/:illnessId': illness,
  'DELETE /api/illnesses/:illnessId': undefined,
  'GET /api/people/:personId/attachments': undefined,
  'POST /api/people/:personId/attachments': {},
  'GET /api/visits/:visitId/attachments': undefined,
  'POST /api/visits/:visitId/attachments': {},
  'GET /api/measurements/:measurementId/attachments': undefined,
  'POST /api/measurements/:measurementId/attachments': {},
  'GET /api/attachments/:attachmentId': undefined,
  'PUT /api/attachments/:attachmentId': { original_filename: 'x' },
  'DELETE /api/attachments/:attachmentId': undefined,
};

/** `GET /api/visits/:id` and `GET /api/visits/:visitId` are the same route. */
const shape = (route: string) => route.replace(/:\w+/g, ':');

const ids: Record<string, string> = {};
const fill = (text: string) => text.replace(/:(\w+)/g, (whole, name: string) => ids[name] ?? whole);

function call(user: TestUser, route: string, body?: object) {
  const [method, path] = route.split(' ');
  const url = fill(path);
  const data = body && JSON.parse(JSON.stringify(body), (_key, value) => (typeof value === 'string' ? fill(value) : value));
  if (method === 'GET') return user.get(url);
  if (method === 'DELETE') return user.del(url);
  return user[method.toLowerCase() as 'post' | 'put' | 'patch'](url, data);
}

let scene: Awaited<ReturnType<typeof createScene>>;

beforeAll(async () => {
  scene = await createScene();
  const { owner, familyId, personId } = scene;
  const insert = async (sql: string, values: unknown[]) => String((await pool.query(`${sql} RETURNING id`, values)).rows[0].id);
  Object.assign(ids, {
    familyId: String(familyId),
    personId: String(personId),
    userId: String(owner.id),
    filename: 'avatar-1.png',
    visitId: await insert("INSERT INTO visits (person_id, visit_date, visit_type) VALUES ($1, $2, 'wellness')", [personId, DAY]),
    illnessId: await insert('INSERT INTO illnesses (person_id, start_date) VALUES ($1, $2)', [personId, DAY]),
    measurementId: await insert('INSERT INTO measurements (person_id, measurement_date, weight_value) VALUES ($1, $2, 30)', [personId, DAY]),
    eventId: await insert("INSERT INTO medical_events (person_id, event_type, start_date, description) VALUES ($1, 'illness', $2, 'x')", [personId, DAY]),
    inviteId: await insert("INSERT INTO family_invites (family_id, created_by, role, token_hash, expires_at) VALUES ($1, $2, 'parent', 'x', NOW() + INTERVAL '1 day')", [familyId, owner.id]),
  });
  ids.attachmentId = await insert(
    "INSERT INTO visit_attachments (visit_id, original_filename, stored_filename, file_type, file_size) VALUES ($1, 'a.png', 'a.png', 'image/png', 1)",
    [ids.visitId]
  );
  await pool.query("UPDATE people SET avatar = 'avatar-1.png' WHERE id = $1", [personId]);
});

describe('every API route', () => {
  it('has a decided audience', () => {
    const known = new Set([...PUBLIC, ...OWN, ...ADMIN, ...NO_PERSON, ...Object.keys(FAMILY)].map(shape));
    const undecided = routes.filter((route) => !known.has(shape(route)) && !route.includes('/api/admin/oauth-providers'));
    expect(undecided).toEqual([]);
    expect(routes.length).toBeGreaterThan(60);
  });

  it('turns away visitors who are not signed in', async () => {
    const isPublic = new Set(PUBLIC.map(shape));
    const open: string[] = [];
    for (const route of routes.filter((r) => !isPublic.has(shape(r)))) {
      const [method, path] = route.split(' ');
      const url = path.replace(/:\w+/g, '1');
      const res = await request(app)[method.toLowerCase() as 'get'](url);
      if (res.status !== 401) open.push(`${route} -> ${res.status}`);
    }
    expect(open).toEqual([]);
  });

  it('keeps instance settings to instance admins', async () => {
    const admin = await createUser({ admin: true });
    ids.id = String(scene.owner.id);
    const adminRoutes = routes.filter((r) => ADMIN.map(shape).includes(shape(r)) || r.includes('/api/admin/'));
    expect(adminRoutes.length).toBeGreaterThan(ADMIN.length);
    for (const route of adminRoutes) {
      expect((await call(scene.owner, route)).status, route).toBe(403);
      if (route.startsWith('GET')) expect((await call(admin, route)).status, route).not.toBe(403);
    }
  });
});

describe('family records', () => {
  it.each(Object.keys(FAMILY))('strangers cannot use %s', async (route) => {
    const res = await call(scene.stranger, route, FAMILY[route]);
    expect([403, 404]).toContain(res.status);
  });

  it.each(Object.keys(FAMILY).filter((route) => !route.startsWith('GET')))('read-only members cannot use %s', async (route) => {
    const res = await call(scene.viewer, route, FAMILY[route]);
    expect(res.status).toBe(403);
  });

  it.each(Object.keys(FAMILY).filter((route) => /^GET .*(people|visits|illnesses|measurements|medical-events)/.test(route)))(
    'read-only members can use %s',
    async (route) => {
      expect((await call(scene.viewer, route)).status).toBe(200);
    }
  );

  it('lists only show people the user can see', async () => {
    for (const list of ['people', 'visits', 'illnesses']) {
      const mine = await scene.owner.get(`/api/${list}`).expect(200);
      const theirs = await scene.stranger.get(`/api/${list}?person_id=${scene.personId}`).expect(200);
      expect(mine.body.data.length, list).toBe(1);
      expect(JSON.stringify(theirs.body.data), list).not.toContain('Ella');
      if (list !== 'people') expect(theirs.body.data, list).toEqual([]);
    }
  });
});
