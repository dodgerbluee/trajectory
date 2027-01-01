/** pg_dump is replaced here by a script. .github/scripts/install-test.sh makes and restores a real copy. */

import fs from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backupDir, dumpEnvironment } from '../backup.js';
import { pool } from '../connection.js';
import { runMigrations } from '../migrations.js';

const bin = path.join(process.env.UPLOAD_DIR!, '..', 'bin');
const LAST = "(SELECT MAX(name) FROM migrations WHERE name <> 'schema.sql')";
const pending = () => pool.query(`DELETE FROM migrations WHERE name = ${LAST}`);
const applied = async () => (await pool.query('SELECT 1 FROM migrations')).rows.length;
const files = () => (fs.existsSync(backupDir()) ? fs.readdirSync(backupDir()).sort() : []);

function program(name: string, script: string): void {
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
}
const GOOD_DUMP = 'for a; do case $a in --file=*) echo copy > "${a#--file=}";; esac; done';
const GOOD_LIST = 'echo "1; 0 1 TABLE DATA public users o"; echo "2; 0 2 TABLE DATA public migrations o"';

beforeEach(() => {
  vi.spyOn(console, 'log').mockReturnValue();
  vi.spyOn(console, 'warn').mockReturnValue();
  vi.spyOn(console, 'error').mockReturnValue();
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('PATH', `${bin}:${process.env.PATH}`);
  program('pg_dump', GOOD_DUMP);
  program('pg_restore', GOOD_LIST);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await runMigrations();
  fs.rmSync(backupDir(), { recursive: true, force: true });
});

describe('before an update', () => {
  it('copies the database, for this user only, and not when nothing changes', async () => {
    await runMigrations();
    expect(files()).toEqual([]);
    await pending();
    await runMigrations();
    expect(files()).toEqual([expect.stringMatching(/^before-\d{8}-\d{6}-.*\.dump$/)]);
    expect(fs.statSync(path.join(backupDir(), files()[0])).mode & 0o777).toBe(0o600);
  });

  it.each([
    ['the copy fails', 'pg_dump', 'echo "server version mismatch" >&2; exit 1', /server version mismatch/],
    ['the copy was cut short', 'pg_restore', 'echo "end of file" >&2; exit 1', /end of file/],
    ['the copy lacks the accounts', 'pg_restore', 'echo "1; 0 1 TABLE DATA public migrations o"', /no users/],
  ])('changes nothing when %s', async (_why, name, script, message) => {
    await pending();
    const before = await applied();
    program(name, script);
    await expect(runMigrations()).rejects.toThrow(message);
    expect(await applied()).toBe(before);
    expect(files()).toEqual([]);
    vi.stubEnv('UPGRADE_BACKUP', 'off');
    await runMigrations();
    expect(await applied()).toBe(before + 1);
  });

  it('keeps the first copy of an update that keeps failing', async () => {
    fs.mkdirSync(backupDir(), { recursive: true });
    const first = 'before-20260101-000000-x-20260101T000000000Z.dump';
    const later = ['02', '03', '04'].map((day) => `before-20260101-000000-x-202601${day}T000000000Z.dump`);
    for (const name of [first, ...later]) fs.writeFileSync(path.join(backupDir(), name), name);
    const note = path.join(backupDir(), 'unfinished-upgrade');
    fs.writeFileSync(note, first);

    // Tried again within a day: no second copy, of a database that may be half updated
    await pending();
    await runMigrations();
    expect(files()).toEqual([first, ...later]);

    // Tried again after a day: another copy, and only the ones in between may go
    fs.writeFileSync(note, first);
    fs.utimesSync(note, new Date(0), new Date(0));
    await pending();
    await runMigrations();
    expect(files()).toHaveLength(4);
    expect(files()).toEqual(expect.arrayContaining([first, later[1], later[2]]));
    expect(fs.readFileSync(path.join(backupDir(), first), 'utf8')).toBe(first);
  });
});

describe('what pg_dump is told', () => {
  it('is the same server and account', () => {
    expect(dumpEnvironment('postgresql://sam:p%40ss@db.example.com:5433/records')).toEqual({
      PGHOST: 'db.example.com',
      PGPORT: '5433',
      PGDATABASE: 'records',
      PGUSER: 'sam',
      PGPASSWORD: 'p@ss',
      PGSSLMODE: 'prefer',
    });
  });

  it.each([
    ['?sslmode=verify-full', { PGSSLMODE: 'verify-full', PGSSLROOTCERT: 'system' }],
    ['?sslmode=no-verify', { PGSSLMODE: 'require' }],
  ])('keeps how %s checks the server', (query, expected) => {
    expect(dumpEnvironment(`postgresql://sam@db.example.com/records${query}`)).toMatchObject(expected);
  });
});
