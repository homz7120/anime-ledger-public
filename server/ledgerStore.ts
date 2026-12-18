import fs from 'fs/promises';
import path from 'path';
import { hashUserId } from './auth';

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
  const filePath = getLedgerFilePath(userId);
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const payload: StoredLedger = { animeList, updatedAt };
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
  return payload;
}
