/** The migration that gives stored times a zone, on rows written the way the app wrote them. */

import { readFileSync } from 'fs';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SQL = readFileSync(new URL('../../../migrations/20270101-000001-timestamps-with-zone.sql', import.meta.url), 'utf8');
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const ownZone = process.env.TZ;

let client: pg.Client;
beforeAll(async () => {
  client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
});
afterAll(async () => {
  await client.end();
  if (ownZone === undefined) delete process.env.TZ;
  else process.env.TZ = ownZone;
});

/** Every quarter of an hour for a day around each moment. */
const around = (...moments: string[]) =>
  moments.flatMap((moment) => Array.from({ length: 97 }, (_, i) => Date.parse(moment) - DAY / 2 + i * 15 * MINUTE));

const read = async () =>
  (await client.query<{ id: number; created_at: Date }>('SELECT id, created_at FROM people ORDER BY id')).rows.map((row) => row.created_at.getTime());

describe.each([
  { zone: 'UTC', changes: ['2026-03-08T08:00Z'], repeated: 0 },
  { zone: 'Asia/Kolkata', changes: ['2026-03-08T08:00Z'], repeated: 0 },
  { zone: 'America/Chicago', changes: ['2026-03-08T08:00Z', '2026-11-01T07:00Z'], repeated: 60 },
  { zone: 'Europe/Berlin', changes: ['2026-03-29T01:00Z', '2026-10-25T01:00Z'], repeated: 60 },
  { zone: 'Australia/Lord_Howe', changes: ['2026-10-03T15:30Z', '2026-04-04T15:00Z'], repeated: 30 },
])('stored times in $zone', ({ zone, changes, repeated }) => {
  it('stay the moments they were, and what people were shown', async () => {
    process.env.TZ = zone;
    await client.query(`SET time zone '${zone}'`);
    const written = around(...changes, '2026-01-15T12:00Z', '2026-07-15T12:00Z');
    await client.query('BEGIN');
    try {
      await client.query('ALTER TABLE people ALTER COLUMN created_at TYPE TIMESTAMP');
      const family = await client.query("INSERT INTO families (name) VALUES ('Test family') RETURNING id");
      // The session's zone turns the moment into a wall clock, as NOW() did
      await client.query(
        `INSERT INTO people (family_id, name, date_of_birth, gender, created_at)
         SELECT $1, 'Ella', '2020-03-01', 'female', to_timestamp(ms / 1000.0)
         FROM unnest($2::float8[]) WITH ORDINALITY AS row(ms, n) ORDER BY n`,
        [family.rows[0].id, written]
      );
      const shown = await read();

      await client.query(SQL);
      const after = await read();
      expect(after).toEqual(shown);

      const wrong = written.flatMap((moment, i) => (after[i] === moment ? [] : [(moment - after[i]) / MINUTE]));
      // Only the second pass through the repeated time, taken as the first
      expect(wrong).toEqual(Array.from({ length: repeated / 15 }, () => repeated));
    } finally {
      await client.query('ROLLBACK');
    }
  });
});

it('leaves no time without a zone', async () => {
  const { rows } = await client.query(
    "SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'"
  );
  expect(rows).toEqual([]);
});
