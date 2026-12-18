/**
 * حسابات الحفظ السحابي البسيطة (بريد Gmail/أي بريد + كلمة مرور مشفّرة بـ scrypt).
 * يدعم التخزين السحابي الدائم عبر Supabase REST API تلقائياً عند ضبط SUPABASE_URL و SUPABASE_KEY،
 * ويعمل فوراً بدون أي إعداد عبر ملف محلي آمن على الخادم.
 */
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type { AuthUser } from './auth';

export interface CloudAccountRecord {
  id: string;
  email: string;
  name: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export function getSupabaseConfig(): { url: string; key: string } | null {
  let url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '') || '';
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  if (!url || !key) return null;

  // تحويل رابط لوحة Supabase تلقائياً إذا لصقه المستخدم بالخطأ
  const dashMatch = url.match(/supabase\.com\/dashboard\/project\/([a-z0-9]+)/i);
  if (dashMatch?.[1]) {
    url = `https://${dashMatch[1]}.supabase.co`;
  }
  // إزالة /rest/v1 إذا أُلصقت مع الرابط
  url = url.replace(/\/rest\/v1\/?$/i, '');

  return { url, key };
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function hashPassword(password: string, salt = crypto.randomBytes(16).toString('hex')): {
  salt: string;
  hash: string;
} {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function getAccountsFilePath(): string {
  const custom = process.env.LEDGER_DATA_PATH?.trim();
  const baseDir = custom ? path.dirname(path.resolve(custom)) : path.join(process.cwd(), 'data');
  return path.join(baseDir, 'accounts.json');
}

async function readLocalAccounts(): Promise<Record<string, CloudAccountRecord>> {
  try {
    const raw = await fs.readFile(getAccountsFilePath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err: any) {
    if (err?.code === 'ENOENT') return {};
    throw err;
  }
}

async function writeLocalAccounts(accounts: Record<string, CloudAccountRecord>): Promise<void> {
  const filePath = getAccountsFilePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tempPath, JSON.stringify(accounts, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
}

async function findSupabaseAccount(email: string): Promise<CloudAccountRecord | null> {
  const sb = getSupabaseConfig();
  if (!sb) return null;
  const res = await fetch(
    `${sb.url}/rest/v1/anime_accounts?email=eq.${encodeURIComponent(email)}&select=*&limit=1`,
    {
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        Accept: 'application/json',
      },
    }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const row = rows[0];
  return {
    id: row.id,
    email: row.email,
    name: row.name || row.email.split('@')[0],
    salt: row.salt,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
  };
}

async function createSupabaseAccount(record: CloudAccountRecord): Promise<void> {
  const sb = getSupabaseConfig();
  if (!sb) return;
  const res = await fetch(`${sb.url}/rest/v1/anime_accounts`, {
    method: 'POST',
    headers: {
      apikey: sb.key,
      Authorization: `Bearer ${sb.key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      id: record.id,
      email: record.email,
      name: record.name,
      salt: record.salt,
      password_hash: record.passwordHash,
      created_at: record.createdAt,
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const hint = errText ? `: ${errText.slice(0, 140)}` : '';
    throw new Error(`Supabase account error (${res.status})${hint}`);
  }
}

/**
 * تسجيل الدخول أو إنشاء حساب سحابي تلقائياً بالبريد الإلكتروني (مثل Gmail) وكلمة المرور.
 * بدون الحاجة لـ Google Cloud Console نهائياً.
 */
export async function loginOrRegisterCloudAccount(
  rawEmail: string,
  password: string,
  displayName?: string
): Promise<{ user: AuthUser; created: boolean }> {
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح (مثل name@gmail.com).');
  }
  if (!password || password.length < 6 || password.length > 128) {
    throw new Error('كلمة المرور يجب أن تكون 6 أحرف على الأقل.');
  }

  const sb = getSupabaseConfig();
  if (sb) {
    const existing = await findSupabaseAccount(email);
    if (existing) {
      if (!verifyPassword(password, existing.salt, existing.passwordHash)) {
        throw new Error('كلمة المرور غير صحيحة لهذا الحساب.');
      }
      return {
        created: false,
        user: {
          sub: existing.id,
          email: existing.email,
          name: existing.name,
          picture: null,
        },
      };
    }

    const { salt, hash } = hashPassword(password);
    const id = `email_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 20)}`;
    const name = (displayName?.trim() || email.split('@')[0]).slice(0, 60);
    await createSupabaseAccount({
      id,
      email,
      name,
      salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    });
    return {
      created: true,
      user: { sub: id, email, name, picture: null },
    };
  }

  // الوضع الافتراضي بدون إعداد Supabase: تخزين محلي آمن على الخادم
  const accounts = await readLocalAccounts();
  const existing = accounts[email];
  if (existing) {
    if (!verifyPassword(password, existing.salt, existing.passwordHash)) {
      throw new Error('كلمة المرور غير صحيحة لهذا الحساب.');
    }
    return {
      created: false,
      user: {
        sub: existing.id,
        email: existing.email,
        name: existing.name,
        picture: null,
      },
    };
  }

  const { salt, hash } = hashPassword(password);
  const id = `email_${crypto.createHash('sha256').update(email).digest('hex').slice(0, 20)}`;
  const name = (displayName?.trim() || email.split('@')[0]).slice(0, 60);
  accounts[email] = {
    id,
    email,
    name,
    salt,
    passwordHash: hash,
    createdAt: new Date().toISOString(),
  };
  await writeLocalAccounts(accounts);
  return {
    created: true,
    user: { sub: id, email, name, picture: null },
  };
}
