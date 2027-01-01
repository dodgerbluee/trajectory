/**
 * Copies the database aside before migrations change it. A new version that goes wrong can then be
 * undone, because migrations only go forward.
 *
 * The copies are in the uploads folder, which every install already keeps outside the container. A
 * migration never runs without a good copy.
 */

import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import pg from 'pg';

const run = promisify(execFile);

const KEEP = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Names the first copy made for an upgrade that has not finished, so that no later one replaces it. */
const UNFINISHED = 'unfinished-upgrade';
const COPY = /^before-.+-(\d{8}T\d{9}Z)\.dump$/;

export const backupDir = (): string =>
  process.env.BACKUP_DIR || path.join(process.env.UPLOAD_DIR || '/app/uploads', 'database-backups');

/** Connection details for pg_dump, as variables: other programs can read a command line. */
export function dumpEnvironment(databaseUrl: string | undefined): Record<string, string> {
  const client = new pg.Client({ connectionString: databaseUrl });
  // The declared type says boolean, but the driver keeps what it read from the address
  const ssl = (client as unknown as { ssl?: boolean | { rejectUnauthorized?: boolean } }).ssl;
  const verified = typeof ssl === 'object' ? ssl.rejectUnauthorized !== false : ssl === true;
  const rootCert = databaseUrl ? URL.parse(databaseUrl)?.searchParams.get('sslrootcert') : null;
  return {
    PGHOST: client.host,
    PGPORT: String(client.port),
    PGDATABASE: client.database ?? '',
    PGUSER: client.user ?? '',
    ...(client.password ? { PGPASSWORD: String(client.password) } : {}),
    PGSSLMODE: !ssl ? 'prefer' : verified ? 'verify-full' : 'require',
    ...(verified ? { PGSSLROOTCERT: rootCert || 'system' } : {}),
  };
}

/** Copies the database before the migration `next`. Throws when there is no good copy afterwards. */
export async function backUpBefore(next: string): Promise<void> {
  if (/^(off|false|no|0)$/i.test(process.env.UPGRADE_BACKUP?.trim() ?? '')) {
    console.warn('UPGRADE_BACKUP is off: updating the database without a copy of it');
    return;
  }
  const dir = backupDir();
  const unfinished = await readUnfinished(dir);
  // Each start tries a failing upgrade again. After a day the older version may have been in use in between.
  if (unfinished && Date.now() - unfinished.at < DAY_MS) {
    console.warn(`An earlier update did not finish. Keeping the copy made before it: ${path.join(dir, unfinished.first)}`);
    return;
  }

  const stamp = new Date().toISOString().replace(/[-:.]/g, '');
  const file = path.join(dir, `before-${path.basename(next, '.sql')}-${stamp}.dump`);
  console.log(`Copying the database before updating it. This can take a while: ${file}`);
  try {
    await copyTo(file);
  } catch (error) {
    if (process.env.NODE_ENV !== 'production' && (error as NodeJS.ErrnoException).syscall === 'spawn pg_dump') {
      console.warn('pg_dump is not installed, so there is no copy of this development database');
      return;
    }
    throw new Error(
      `The database was not updated, because it could not be copied first: ${reason(error)}\n` +
        '  Nothing has changed, and the version you had before still works. Solve this and start again, or make a copy\n' +
        '  yourself and set UPGRADE_BACKUP=off for one start.',
      { cause: error }
    );
  }
  await writeWhole(path.join(dir, UNFINISHED), unfinished?.first ?? path.basename(file));
  console.log('✓ Database copied\n');
}

/** Call when every migration has run. Keeps the newest copies, and the first one of this upgrade. */
export async function upgradeFinished(): Promise<void> {
  const dir = backupDir();
  try {
    const first = (await readUnfinished(dir))?.first;
    if (!first) return;
    await fs.rm(path.join(dir, UNFINISHED), { force: true });
    const copies = (await fs.readdir(dir)).filter((name) => COPY.test(name));
    copies.sort((a, b) => COPY.exec(b)![1].localeCompare(COPY.exec(a)![1]));
    for (const name of copies.slice(KEEP)) if (name !== first) await fs.rm(path.join(dir, name));
  } catch (error) {
    console.warn(`Could not tidy up old database copies: ${reason(error)}`);
  }
}

const reason = (error: unknown): string => {
  const { stderr, message } = error as { stderr?: string; message?: string };
  return stderr?.trim() || message || String(error);
};

async function readUnfinished(dir: string): Promise<{ first: string; at: number } | null> {
  try {
    const note = path.join(dir, UNFINISHED);
    const first = (await fs.readFile(note, 'utf8')).trim();
    if (!COPY.test(first) || !(await fs.stat(path.join(dir, first))).isFile()) return null;
    return { first, at: (await fs.stat(note)).mtimeMs };
  } catch {
    return null;
  }
}

async function copyTo(file: string): Promise<void> {
  const dir = path.dirname(file);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  for (const name of await fs.readdir(dir)) {
    if (name.startsWith('before-') && name.endsWith('.partial')) await fs.rm(path.join(dir, name));
  }
  const partial = `${file}.partial`;
  const env = { ...process.env, ...dumpEnvironment(process.env.DATABASE_URL) };
  try {
    // It holds everyone's records, so only this user may read it
    await fs.writeFile(partial, '', { mode: 0o600, flag: 'wx' });
    // Another program that holds a table must not keep the app from starting forever
    await run('pg_dump', ['--format=custom', '--no-password', '--lock-wait-timeout=30s', `--file=${partial}`], { env });
    // Reads and unpacks all of it. A listing alone would not notice a copy that was cut short.
    await run('pg_restore', ['--file=/dev/null', partial]);
    const { stdout } = await run('pg_restore', ['--list', partial], { maxBuffer: 64 * 1024 * 1024 });
    for (const table of ['users', 'migrations']) {
      if (!new RegExp(` TABLE DATA \\S+ ${table} `).test(stdout)) throw new Error(`the copy has no ${table}`);
    }
    const handle = await fs.open(partial, 'r+');
    await handle.sync().finally(() => handle.close());
    await fs.rename(partial, file);
  } finally {
    await fs.rm(partial, { force: true });
  }
}

/** So that a full disk or a stop halfway leaves the old file or the new one, never half of one. */
async function writeWhole(file: string, text: string): Promise<void> {
  await fs.writeFile(`${file}.partial`, text, { mode: 0o600 });
  await fs.rename(`${file}.partial`, file);
}
