/** Runs the migrations once. Each test file then starts from a copy of the result. */

import { databaseUrl, onServer, TEMPLATE } from './database.js';

export async function setup() {
  await onServer(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`, `CREATE DATABASE ${TEMPLATE}`);
  process.env.DATABASE_URL = databaseUrl(TEMPLATE);
  const { runMigrations } = await import('../db/migrations.js');
  const { pool } = await import('../db/connection.js');
  await runMigrations();
  await pool.end();
}

export async function teardown() {
  await onServer(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`);
}
