import fs from 'fs';
import path from 'path';
import { inflateRawSync } from 'zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { pool } from '../../db/connection.js';
import { app, createScene, PNG } from '../../test/helpers.js';

let scene: Awaited<ReturnType<typeof createScene>>;
beforeAll(async () => {
  scene = await createScene();
});

const stored = (kind: 'UPLOAD_DIR' | 'AVATAR_DIR') => {
  const dir = process.env[kind]!;
  return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
};

async function newVisit(): Promise<number> {
  const { rows } = await pool.query(
    "INSERT INTO visits (person_id, visit_date, visit_type) VALUES ($1, '2024-01-01', 'wellness') RETURNING id",
    [scene.personId]
  );
  return rows[0].id;
}

/** Reads entries through the central directory, so a truncated ZIP fails. */
function unzip(zip: Buffer): Record<string, Buffer> {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let at = zip.readUInt32LE(end + 16);
  const files: Record<string, Buffer> = {};
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const body = zip.subarray(start, start + zip.readUInt32LE(at + 20));
    files[zip.toString('utf8', at + 46, at + 46 + nameLength)] = zip.readUInt16LE(at + 10) === 8 ? inflateRawSync(body) : body;
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return files;
}

describe('attachments', () => {
  it('upload, download, rename and delete', async () => {
    const visitId = await newVisit();
    const name = 'Räntgen – 5 % "ok".png';
    const uploaded = await scene.owner.upload(`/api/visits/${visitId}/attachments`, 'file', PNG, name, 'image/png').expect(201);
    const { id, ...file } = uploaded.body.data;
    expect(file).toMatchObject({ visit_id: visitId, original_filename: name, file_size: PNG.length });
    expect(file).not.toHaveProperty('stored_filename');

    const url = `/api/attachments/${id}`;
    const download = await scene.owner.get(url).expect(200);
    expect(download.body.equals(PNG)).toBe(true);
    expect(download.headers['content-disposition']).toContain(encodeURIComponent('Räntgen'));
    expect(download.headers['cache-control']).toContain('private');
    expect(download.headers['x-content-type-options']).toBe('nosniff');

    await scene.owner.put(url, { original_filename: 'scan.png' }).expect(200);
    const list = await scene.owner.get(`/api/visits/${visitId}/attachments`).expect(200);
    expect(list.body.data[0].original_filename).toBe('scan.png');

    await scene.owner.del(url).expect(204);
    await scene.owner.get(url).expect(404);
    expect(stored('UPLOAD_DIR')).toEqual([]);
  });

  it('refuse other file types, files that are too big, and leave nothing behind', async () => {
    const url = `/api/people/${scene.personId}/attachments`;
    await scene.owner.upload(url, 'file', Buffer.from('<script>'), 'x.html', 'text/html').expect(400);
    await scene.owner.upload(url, 'file', Buffer.alloc(11 * 1024 * 1024), 'x.png', 'image/png').expect(413);
    await scene.owner.upload(url, 'wrong', PNG, 'x.png', 'image/png').expect(400);
    await scene.viewer.upload(url, 'file', PNG, 'x.png', 'image/png').expect(403);
    expect(stored('UPLOAD_DIR')).toEqual([]);
  });

  it('are deleted from disk together with the visit', async () => {
    const visitId = await newVisit();
    await scene.owner.upload(`/api/visits/${visitId}/attachments`, 'file', PNG, 'x.png', 'image/png').expect(201);
    expect(stored('UPLOAD_DIR')).toHaveLength(1);
    await scene.owner.del(`/api/visits/${visitId}`).expect(204);
    expect(stored('UPLOAD_DIR')).toEqual([]);
  });
});

describe('avatars', () => {
  it('replace the old file, and only the family can see them', async () => {
    const url = `/api/people/${scene.personId}/avatar`;
    await scene.owner.upload(url, 'avatar', PNG, 'me.png', 'image/png').expect(200);
    const { avatar } = (await scene.owner.upload(url, 'avatar', PNG, 'me.png', 'image/png').expect(200)).body.data;
    expect(stored('AVATAR_DIR')).toEqual([avatar]);

    await scene.viewer.get(`/api/avatars/${avatar}`).expect(200);
    await scene.stranger.get(`/api/avatars/${avatar}`).expect(404);
    await request(app).get(`/api/avatars/${avatar}`).expect(401);
    await request(app).get(`/api/avatars/default-girl.svg`).expect(200);

    await scene.owner.del(url).expect(204);
    expect(stored('AVATAR_DIR')).toEqual([]);
  });
});

describe('a photo that is no good', () => {
  it('is refused and not kept, for a person or an account', async () => {
    const huge = Buffer.from(PNG);
    huge.writeUInt32BE(30_000, 16);
    for (const url of [`/api/people/${scene.personId}/avatar`, '/api/me/avatar']) {
      const res = await scene.owner.upload(url, 'avatar', huge, 'me.png', 'image/png').expect(400);
      expect(res.body.error.message).toContain('2048 by 2048');
      await scene.owner.upload(url, 'avatar', Buffer.from('<script>'), 'me.png', 'image/png').expect(400);
    }
    expect(stored('AVATAR_DIR')).toEqual([]);
  });
});

describe('export', () => {
  const download = (user = scene.owner) =>
    user.get('/api/export').buffer(true).parse((stream, done) => {
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => chunks.push(chunk));
      stream.on('end', () => done(null, Buffer.concat(chunks)));
    });

  it('holds the data and the files', async () => {
    await scene.owner.upload(`/api/people/${scene.personId}/attachments`, 'file', PNG, 'card.png', 'image/png').expect(201);
    const files = unzip((await download().expect(200)).body);
    const data = JSON.parse(files['data.json'].toString());
    expect(data.people).toHaveLength(1);
    expect(files[`attachments/${data.attachments[0].stored_filename}`].equals(PNG)).toBe(true);
    expect(files['export.html'].toString()).toContain('Ella');
    expect(files['data.json'].toString()).not.toContain('Someone else');
  });

  it('never leaves the upload folders, even for a path already in the database', async () => {
    const outside = path.join(process.env.AVATAR_DIR!, '..', 'secret.txt');
    fs.writeFileSync(outside, 'secret');
    await pool.query("UPDATE people SET avatar = '../secret.txt' WHERE id = $1", [scene.personId]);
    const files = unzip((await download().expect(200)).body);
    expect(Object.keys(files).filter((name) => name.includes('secret'))).toEqual([]);
    await pool.query('UPDATE people SET avatar = NULL WHERE id = $1', [scene.personId]);
  });

  it('is not for read-only members', async () => {
    await scene.viewer.get('/api/export').expect(403);
  });
});

describe('deleting a person', () => {
  it('removes their files and history', async () => {
    await scene.owner.upload(`/api/people/${scene.personId}/avatar`, 'avatar', PNG, 'me.png', 'image/png').expect(200);
    await scene.owner.del(`/api/people/${scene.personId}`).expect(204);
    expect([...stored('UPLOAD_DIR'), ...stored('AVATAR_DIR')]).toEqual([]);
    expect((await pool.query('SELECT 1 FROM audit_events')).rows).toEqual([]);
  });
});
