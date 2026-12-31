/** Builds users, families and people for integration tests, and sends requests as them. */

import request from 'supertest';
import type { Application } from 'express';
import { createApp } from '../app.js';
import { pool } from '../db/connection.js';
import { generateAccessToken, hashPassword } from '../features/auth/service/auth.js';

export const PASSWORD = 'Correct-horse-1';
const passwordHash = await hashPassword(PASSWORD);

export const app = createApp();

export interface TestUser {
  id: number;
  username: string;
  get: (url: string) => request.Test;
  post: (url: string, body?: object) => request.Test;
  put: (url: string, body?: object) => request.Test;
  patch: (url: string, body?: object) => request.Test;
  del: (url: string, body?: object) => request.Test;
  upload: (url: string, field: string, body: Buffer, filename: string, type: string) => request.Test;
}

export function as(id: number, username: string, target: Application = app): TestUser {
  const token = `Bearer ${generateAccessToken(id, '')}`;
  const agent = request(target);
  const send = (method: 'post' | 'put' | 'patch') => (url: string, body: object = {}) =>
    agent[method](url).set('Authorization', token).send(body);
  return {
    id,
    username,
    get: (url) => agent.get(url).set('Authorization', token),
    post: send('post'),
    put: send('put'),
    patch: send('patch'),
    del: (url, body) => agent.delete(url).set('Authorization', token).send(body),
    upload: (url, field, body, filename, type) =>
      agent.post(url).set('Authorization', token).attach(field, body, { filename, contentType: type }),
  };
}

let counter = 0;

export async function createUser({ admin = false } = {}): Promise<TestUser> {
  const username = `user${++counter}`;
  const result = await pool.query(
    'INSERT INTO users (username, email, password_hash, is_instance_admin) VALUES ($1, $2, $3, $4) RETURNING id',
    [username, `${username}@example.com`, passwordHash, admin]
  );
  return as(result.rows[0].id, username);
}

export async function createFamily(members: [TestUser, 'owner' | 'parent' | 'read_only'][]): Promise<number> {
  const family = await pool.query("INSERT INTO families (name) VALUES ('Test family') RETURNING id");
  for (const [user, role] of members) {
    await pool.query('INSERT INTO family_members (family_id, user_id, role) VALUES ($1, $2, $3)', [
      family.rows[0].id,
      user.id,
      role,
    ]);
  }
  return family.rows[0].id;
}

export async function createPerson(familyId: number, name = 'Ella'): Promise<number> {
  const result = await pool.query(
    "INSERT INTO people (family_id, name, date_of_birth, gender) VALUES ($1, $2, '2020-03-01', 'female') RETURNING id",
    [familyId, name]
  );
  return result.rows[0].id;
}

/** An owner, a read-only member and an unrelated owner, with one person in the first family. */
export async function createScene() {
  const [owner, viewer, stranger] = [await createUser(), await createUser(), await createUser()];
  const familyId = await createFamily([
    [owner, 'owner'],
    [viewer, 'read_only'],
  ]);
  const strangerFamilyId = await createFamily([[stranger, 'owner']]);
  return {
    owner,
    viewer,
    stranger,
    familyId,
    personId: await createPerson(familyId),
    strangerPersonId: await createPerson(strangerFamilyId, 'Someone else'),
  };
}

export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
