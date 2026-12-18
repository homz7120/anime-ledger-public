import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { createApp } from '../server/app';
import { rateLimit } from '../server/rateLimit';

let server: Server;
let base = '';
let tempDir = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY;
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'anime-ledger-test-'));
  process.env.LEDGER_DATA_PATH = path.join(tempDir, 'ledger.json');
  const app = await createApp();
  await new Promise<void>(resolve => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

afterAll(async () => {
  delete process.env.LEDGER_DATA_PATH;
  await fs.rm(tempDir, { recursive: true, force: true });
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('API', () => {
  it('health', async () => {
    const r = await fetch(`${base}/api/health`);
    expect(r.status).toBe(200);
    expect((await r.json()).status).toBe('ok');
  });

  it('يحفظ ويسترجع السجل عبر /api/ledger', async () => {
    const initial = await fetch(`${base}/api/ledger`);
    expect(initial.status).toBe(200);
    expect(await initial.json()).toEqual({ animeList: null, updatedAt: null });

    const sample = [{ id: 1, name: 'Test Anime', watchedEps: 5, episodes: 12 }];
    const put = await fetch(`${base}/api/ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ animeList: sample, updatedAt: '2026-12-18T12:00:00.000Z' }),
    });
    expect(put.status).toBe(200);
    expect(await put.json()).toMatchObject({ ok: true, count: 1 });

    const after = await fetch(`${base}/api/ledger`);
    expect(after.status).toBe(200);
    expect(await after.json()).toEqual({
      animeList: sample,
      updatedAt: '2026-12-18T12:00:00.000Z',
    });
  });

  it('يرفض /api/ledger إذا لم تكن animeList مصفوفة', async () => {
    const r = await fetch(`${base}/api/ledger`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ animeList: 'bad' }),
    });
    expect(r.status).toBe(400);
  });

  it('بدون مفتاح Gemini ⇐ fallback للمحرك المحلي', async () => {
    const r = await fetch(`${base}/api/gemini/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'مرحبا', animeList: [] }),
    });
    const body = await r.json();
    expect(body.fallback).toBe(true);
  });

  it('مسار API غير معروف يرجع JSON 404', async () => {
    const r = await fetch(`${base}/api/nope`);
    expect(r.status).toBe(404);
    expect(r.headers.get('content-type')).toContain('application/json');
  });
});

describe('rateLimit', () => {
  it('يرفض بعد تجاوز الحد', () => {
    const mw = rateLimit({ windowMs: 60_000, max: 2 });
    const req: any = { ip: '1.1.1.1', socket: {} };
    let status = 200;
    const res: any = { setHeader() {}, status(s: number) { status = s; return { json() {} }; } };
    let passed = 0;
    for (let i = 0; i < 3; i++) mw(req, res, () => passed++);
    expect(passed).toBe(2);
    expect(status).toBe(429);
  });
});
