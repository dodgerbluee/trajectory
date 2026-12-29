/**
 * Export test: the ZIP must hold the data files and any attachment on disk.
 * Mocks db and family-access so it runs without a real database.
 */

import { describe, it, expect, beforeAll, afterAll, jest } from '@jest/globals';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { inflateRawSync } from 'zlib';
import request from 'supertest';

const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trajectory-export-'));
process.env.UPLOAD_DIR = uploadDir;

jest.mock('../../db/connection.js');
jest.mock('../../features/families/service/family-access.js');
jest.mock('../../middleware/auth.js', () => {
  const pass = (req: { userId?: number }, _res: unknown, next: () => void) => {
    req.userId = 1;
    next();
  };
  return {
    authenticate: pass,
    authenticateHeaderOrQuery: pass,
    optionalAuthenticate: pass,
    requireInstanceAdmin: pass,
  };
});

/** Reads entries through the central directory, so a truncated ZIP fails. */
function unzip(zip: Buffer): Record<string, string> {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  const files: Record<string, string> = {};
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const body = zip.subarray(start, start + size);
    files[name] = (method === 8 ? inflateRawSync(body) : body).toString('utf8');
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return files;
}

describe('GET /api/export', () => {
  beforeAll(() => fs.writeFileSync(path.join(uploadDir, 'scan.txt'), 'attachment body'));
  afterAll(() => fs.rmSync(uploadDir, { recursive: true, force: true }));

  it('returns a readable ZIP with data, HTML and attachments', async () => {
    const { query } = await import('../../db/connection.js');
    const access = await import('../../features/families/service/family-access.js');
    const { createApp } = await import('../../app.js');

    jest.mocked(access.canExportData).mockResolvedValue(true);
    jest.mocked(access.getAccessiblePersonIds).mockResolvedValue([1]);
    jest.mocked(query).mockImplementation(((sql: string) => {
      if (sql.includes('FROM people')) return Promise.resolve({ rows: [{ id: 1, name: 'Ella', avatar: null }] });
      if (sql.includes('FROM person_attachments')) {
        return Promise.resolve({
          rows: [
            { id: 1, person_id: 1, stored_filename: 'scan.txt' },
            { id: 2, person_id: 1, stored_filename: 'missing.txt' },
          ],
        });
      }
      return Promise.resolve({ rows: [] });
    }) as never);

    const res = await request(createApp())
      .get('/api/export')
      .buffer(true)
      .parse((stream, done) => {
        const chunks: Buffer[] = [];
        stream.on('data', (chunk: Buffer) => chunks.push(chunk));
        stream.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(200)
      .expect('Content-Type', 'application/zip');

    const files = unzip(res.body as Buffer);
    expect(Object.keys(files).sort()).toEqual(['attachments/scan.txt', 'data.json', 'export.html']);
    expect(files['attachments/scan.txt']).toBe('attachment body');
    expect(JSON.parse(files['data.json']).people).toEqual([{ id: 1, name: 'Ella', avatar: null }]);
  });
});
