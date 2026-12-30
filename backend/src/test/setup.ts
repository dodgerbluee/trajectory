/** Gives each test file its own database and upload folders. */

import { randomUUID } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll } from 'vitest';
import { databaseUrl, onServer, TEMPLATE } from './database.js';

const name = `trajectory_test_${randomUUID().replaceAll('-', '')}`;
await onServer(`CREATE DATABASE ${name} TEMPLATE ${TEMPLATE}`);

const files = fs.mkdtempSync(path.join(os.tmpdir(), 'trajectory-test-'));
process.env.DATABASE_URL = databaseUrl(name);
process.env.UPLOAD_DIR = path.join(files, 'uploads');
process.env.AVATAR_DIR = path.join(files, 'avatars');

afterAll(async () => {
  const { pool } = await import('../db/connection.js');
  await pool.end();
  await onServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  fs.rmSync(files, { recursive: true, force: true });
});
