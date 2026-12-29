import fs from 'fs/promises';
import path from 'path';
import { hashUserId } from './auth';
import { getSupabaseConfig } from './cloudAccounts';
import { assertSupabaseOk, parseSupabaseJson, supabaseFetch, SupabaseUpstreamError } from './supabaseFetch';

export interface StoredLedger {
  animeList: unknown[];
  updatedAt: string;
}

export function getLedgerFilePath(userId?: string | null): string {
  const custom = process.env.LEDGER_DATA_PATH?.trim();
  const baseDir = custom ? path.dirname(path.resolve(custom)) : path.join(process.cwd(), 'data');
  if (userId && userId.trim()) {
    return path.join(baseDir, 'ledgers', `u_${hashUserId(userId.trim())}.json`);
  }
  if (custom) return path.resolve(custom);
  return path.join(baseDir, 'ledger.json');
}

export async function readLedgerStore(userId?: string | null): Promise<StoredLedger | null> {
  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `u_${hashUserId(userId.trim())}`;
    const res = await supabaseFetch(
      `${sb.url}/rest/v1/anime_ledgers?user_key=eq.${encodeURIComponent(key)}&select=anime_list,updated_at&limit=1`,
      {
        headers: {
          apikey: sb.key,
          Authorization: `Bearer ${sb.key}`,
          Accept: 'application/json',
        },
      }
    );
    await assertSupabaseOk(res, 'ledger read');
    const rows = await parseSupabaseJson<Array<{ anime_list?: unknown; updated_at?: unknown }>>(
      res,
      'ledger read'
    );
    if (!Array.isArray(rows)) {
      throw new SupabaseUpstreamError('Supabase ledger read returned an invalid response.', 502);
    }
    if (rows.length === 0) return null;
    if (!Array.isArray(rows[0]?.anime_list)) {
      throw new SupabaseUpstreamError('Supabase ledger row contains an invalid anime list.', 502);
    }
    return {
      animeList: rows[0].anime_list,
      updatedAt: typeof rows[0].updated_at === 'string' ? rows[0].updated_at : new Date().toISOString(),
    };
  }

  const filePath = getLedgerFilePath(userId);
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.animeList)) return null;
    return {
      animeList: parsed.animeList,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeLedgerStore(
  animeList: unknown[],
  updatedAt = new Date().toISOString(),
  userId?: string | null
): Promise<StoredLedger> {
  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `u_${hashUserId(userId.trim())}`;
    const res = await supabaseFetch(`${sb.url}/rest/v1/anime_ledgers?on_conflict=user_key`, {
      method: 'POST',
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify({
        user_key: key,
        anime_list: animeList,
        updated_at: updatedAt,
      }),
    });
    await assertSupabaseOk(res, 'ledger write');
    return { animeList, updatedAt };
  }

  const filePath = getLedgerFilePath(userId);
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const payload: StoredLedger = { animeList, updatedAt };
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
  return payload;
}
