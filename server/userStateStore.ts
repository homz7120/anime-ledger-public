/**
 * مخزن حالة المستخدم المتزامنة عبر الأجهزة (المثبّتات، المحذوفات، تجاهل/ربط Stremio، والتفضيلات غير السرية).
 * يُحفظ داخل جدول anime_ledgers الموجود في Supabase تحت مفتاح معزول state_u_<hash> (كصف JSON array من عنصر واحد)
 * مع تصفية صارمة تمنع تماماً تخزين أي مفاتيح سرية (Stremio authKey، Gemini API Key، كلمات مرور أو tokens).
 */
import fs from 'fs/promises';
import path from 'path';
import { hashUserId } from './auth';
import { getSupabaseConfig } from './cloudAccounts';
import { assertSupabaseOk, parseSupabaseJson, supabaseFetch, SupabaseUpstreamError } from './supabaseFetch';
import { normalizeCustomBaseUrl } from '../src/lib/aiConfig';
import type {
  AppSectionTab,
  CategorySystem,
  StremioIgnoredStore,
  StremioManualLink,
  UserPreferences,
  UserSyncState,
} from '../src/types';

export interface StoredUserSyncState {
  state: UserSyncState;
  updatedAt: string;
}

const FORBIDDEN_KEY_RE = /authkey|auth_key|apikey|api_key|gemini|password|secret|token|cookie|session|stremio_session|sk-[a-z0-9]|sk-ant-/i;

const VALID_SECTIONS = new Set<AppSectionTab>(['anime', 'manga', 'authors']);
const VALID_VIEW_MODES = new Set(['cards', 'compact']);
const VALID_ANIME_SORTS = new Set(['default', 'rating', 'episodes', 'name']);
const VALID_MANGA_SORTS = new Set(['default', 'rating', 'chapters', 'name']);
const VALID_AI_PROVIDERS = new Set(['local', 'gemini']);
const VALID_CATEGORY_SYSTEMS = new Set<CategorySystem>(['legacy', 'expanded']);
const VALID_THEMES = new Set(['midnight', 'obsidian', 'abyss', 'emerald-night', 'crimson-noir', 'slate-light']);
const VALID_DENSITIES = new Set(['compact', 'comfortable', 'spacious']);
const VALID_GRIDS = new Set(['auto', '2', '3', '4']);
const VALID_SCALES = new Set(['sm', 'md', 'lg']);
const VALID_AI_VENDOR_IDS = new Set(['gemini', 'openai', 'anthropic', 'deepseek', 'openrouter', 'custom']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeHexOrNull(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw === 'string' && HEX_COLOR_RE.test(raw.trim())) return raw.trim().toLowerCase();
  return undefined;
}

function sanitizeSafeCustomUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return normalizeCustomBaseUrl(raw.trim().slice(0, 300));
}

export function createDefaultUserSyncState(updatedAt = ''): UserSyncState {
  return {
    schemaVersion: 1,
    deletedTitles: [],
    pinnedAnimeIds: [],
    pinnedMangaIds: [],
    stremioIgnored: {
      newAnilistIds: [],
      newStremioIds: [],
      updatesByAnimeId: {},
    },
    stremioDismissedFingerprint: null,
    stremioManualLinks: {},
    contentFilterAllowlist: [],
    contentFilterBlocklist: [],
    lastSeasonCheckAt: null,
    preferences: {},
    updatedAt,
  };
}

function getBaseDataDir(): string {
  const custom = process.env.LEDGER_DATA_PATH?.trim();
  return custom ? path.dirname(path.resolve(custom)) : path.join(process.cwd(), 'data');
}

export function getUserStateFilePath(userId?: string | null): string {
  const baseDir = getBaseDataDir();
  if (userId && userId.trim()) {
    return path.join(baseDir, 'ledgers', `state_u_${hashUserId(userId.trim())}.json`);
  }
  return path.join(baseDir, 'user-state.json');
}

function sanitizePositiveIntArray(raw: unknown, maxLen: number): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const item of raw) {
    const n = Math.trunc(Number(item));
    if (Number.isFinite(n) && n > 0 && n < 10_000_000) {
      seen.add(n);
      if (seen.size >= maxLen) break;
    }
  }
  return Array.from(seen);
}

function sanitizeStringArray(raw: unknown, maxLen: number, maxItemLen: number, lowercase = false): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = (lowercase ? item.toLowerCase() : item).trim().slice(0, maxItemLen);
    if (!cleaned || FORBIDDEN_KEY_RE.test(cleaned)) continue;
    seen.add(cleaned);
    if (seen.size >= maxLen) break;
  }
  return Array.from(seen);
}

function sanitizeStremioIgnored(raw: unknown): StremioIgnoredStore {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const updatesByAnimeId: Record<string, number> = {};
  if (src.updatesByAnimeId && typeof src.updatesByAnimeId === 'object' && !Array.isArray(src.updatesByAnimeId)) {
    let count = 0;
    for (const [k, v] of Object.entries(src.updatesByAnimeId as Record<string, unknown>)) {
      if (count >= 2000) break;
      if (!/^\d+$/.test(k)) continue;
      const n = Math.trunc(Number(v));
      if (Number.isFinite(n) && n > 0 && n <= 50_000) {
        updatesByAnimeId[k] = n;
        count++;
      }
    }
  }
  return {
    newAnilistIds: sanitizePositiveIntArray(src.newAnilistIds, 2000),
    newStremioIds: sanitizeStringArray(src.newStremioIds, 2000, 120),
    updatesByAnimeId,
  };
}

function sanitizeManualLinks(raw: unknown): Record<string, StremioManualLink> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, StremioManualLink> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 500) break;
    const key = rawKey.trim().toLowerCase().slice(0, 150);
    if (!key || FORBIDDEN_KEY_RE.test(key)) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    const val = rawVal as Record<string, unknown>;
    const animeId = Math.trunc(Number(val.animeId));
    if (!Number.isFinite(animeId) || animeId <= 0) continue;
    const anilistIdRaw = val.anilistId != null ? Math.trunc(Number(val.anilistId)) : null;
    const seasonOffsetRaw = val.seasonOffset != null ? Math.trunc(Number(val.seasonOffset)) : undefined;
    out[key] = {
      animeId,
      anilistId: anilistIdRaw && Number.isFinite(anilistIdRaw) && anilistIdRaw > 0 ? anilistIdRaw : null,
      animeName: typeof val.animeName === 'string' ? val.animeName.trim().slice(0, 200) : undefined,
      seasonOffset:
        seasonOffsetRaw != null && Number.isFinite(seasonOffsetRaw) && seasonOffsetRaw >= 0 && seasonOffsetRaw <= 5000
          ? seasonOffsetRaw
          : undefined,
      updatedAt:
        typeof val.updatedAt === 'string' && !Number.isNaN(Date.parse(val.updatedAt))
          ? val.updatedAt
          : new Date().toISOString(),
    };
    count++;
  }
  return out;
}

function sanitizePreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const prefs: UserPreferences = {};
  if (typeof src.activeSection === 'string' && VALID_SECTIONS.has(src.activeSection as AppSectionTab)) {
    prefs.activeSection = src.activeSection as AppSectionTab;
  }
  if (typeof src.viewMode === 'string' && VALID_VIEW_MODES.has(src.viewMode)) {
    prefs.viewMode = src.viewMode as 'cards' | 'compact';
  }
  if (typeof src.sortBy === 'string' && VALID_ANIME_SORTS.has(src.sortBy)) {
    prefs.sortBy = src.sortBy as UserPreferences['sortBy'];
  }
  if (typeof src.mangaViewMode === 'string' && VALID_VIEW_MODES.has(src.mangaViewMode)) {
    prefs.mangaViewMode = src.mangaViewMode as 'cards' | 'compact';
  }
  if (typeof src.mangaSortBy === 'string' && VALID_MANGA_SORTS.has(src.mangaSortBy)) {
    prefs.mangaSortBy = src.mangaSortBy as UserPreferences['mangaSortBy'];
  }
  if (typeof src.trackingCollapsed === 'boolean') {
    prefs.trackingCollapsed = src.trackingCollapsed;
  }
  if (typeof src.aiProvider === 'string' && VALID_AI_PROVIDERS.has(src.aiProvider)) {
    prefs.aiProvider = src.aiProvider as 'local' | 'gemini';
  }
  if (typeof src.notificationsWanted === 'boolean') {
    prefs.notificationsWanted = src.notificationsWanted;
  }
  if (typeof src.categorySystem === 'string' && VALID_CATEGORY_SYSTEMS.has(src.categorySystem as CategorySystem)) {
    prefs.categorySystem = src.categorySystem as CategorySystem;
  }
  if (typeof src.multiCategoryEnabled === 'boolean') {
    prefs.multiCategoryEnabled = src.multiCategoryEnabled;
  }
  if (src.language === 'ar' || src.language === 'en') {
    prefs.language = src.language;
  }
  if (src.appearance && typeof src.appearance === 'object' && !Array.isArray(src.appearance)) {
    const a = src.appearance as Record<string, unknown>;
    const cleanApp: NonNullable<UserPreferences['appearance']> = {};
    if (typeof a.themePreset === 'string' && VALID_THEMES.has(a.themePreset)) {
      cleanApp.themePreset = a.themePreset as NonNullable<UserPreferences['appearance']>['themePreset'];
    }
    const accent = sanitizeHexOrNull(a.accentColor);
    if (accent !== undefined) cleanApp.accentColor = accent;
    const bg = sanitizeHexOrNull(a.bgColor);
    if (bg !== undefined) cleanApp.bgColor = bg;
    const surface = sanitizeHexOrNull(a.surfaceColor);
    if (surface !== undefined) cleanApp.surfaceColor = surface;
    const border = sanitizeHexOrNull(a.borderColor);
    if (border !== undefined) cleanApp.borderColor = border;
    if (a.contrast === 'normal' || a.contrast === 'high') cleanApp.contrast = a.contrast;
    if (typeof a.cardDensity === 'string' && VALID_DENSITIES.has(a.cardDensity)) {
      cleanApp.cardDensity = a.cardDensity as NonNullable<UserPreferences['appearance']>['cardDensity'];
    }
    if (typeof a.gridColumns === 'string' && VALID_GRIDS.has(a.gridColumns)) {
      cleanApp.gridColumns = a.gridColumns as NonNullable<UserPreferences['appearance']>['gridColumns'];
    }
    if (typeof a.fontScale === 'string' && VALID_SCALES.has(a.fontScale)) {
      cleanApp.fontScale = a.fontScale as NonNullable<UserPreferences['appearance']>['fontScale'];
    }
    if (typeof a.reducedMotion === 'boolean') cleanApp.reducedMotion = a.reducedMotion;
    if (typeof a.glassEffects === 'boolean') cleanApp.glassEffects = a.glassEffects;
    if (Object.keys(cleanApp).length > 0) prefs.appearance = cleanApp;
  }
  if (src.experience && typeof src.experience === 'object' && !Array.isArray(src.experience)) {
    const e = src.experience as Record<string, unknown>;
    const cleanExp: NonNullable<UserPreferences['experience']> = {};
    for (const key of [
      'showGlobalRatings',
      'showPersonalRatings',
      'showGenrePills',
      'hideSpoilers',
      'blurSecretTitles',
      'showAnalyticsSection',
      'showPeakSection',
      'confirmBeforeDelete',
    ] as const) {
      if (typeof e[key] === 'boolean') cleanExp[key] = e[key] as boolean;
    }
    if (Object.keys(cleanExp).length > 0) prefs.experience = cleanExp;
  }
  if (src.aiConfig && typeof src.aiConfig === 'object' && !Array.isArray(src.aiConfig)) {
    const c = src.aiConfig as Record<string, unknown>;
    const cleanAi: NonNullable<UserPreferences['aiConfig']> = {};
    if (c.mode === 'ai' || c.mode === 'local') cleanAi.mode = c.mode;
    if (typeof c.provider === 'string' && VALID_AI_VENDOR_IDS.has(c.provider)) {
      cleanAi.provider = c.provider as NonNullable<UserPreferences['aiConfig']>['provider'];
    }
    if (typeof c.model === 'string') cleanAi.model = c.model.trim().slice(0, 120);
    if (typeof c.customBaseUrl === 'string') cleanAi.customBaseUrl = sanitizeSafeCustomUrl(c.customBaseUrl);
    if (typeof c.customModel === 'string') cleanAi.customModel = c.customModel.trim().slice(0, 120);
    if (Object.keys(cleanAi).length > 0) prefs.aiConfig = cleanAi;
  }
  return prefs;
}

export function sanitizeUserSyncState(raw: unknown, updatedAtFallback = new Date().toISOString()): UserSyncState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultUserSyncState(updatedAtFallback);
  }
  const src = raw as Record<string, unknown>;
  const updatedAt =
    typeof src.updatedAt === 'string' && !Number.isNaN(Date.parse(src.updatedAt))
      ? src.updatedAt
      : updatedAtFallback;

  const fp =
    typeof src.stremioDismissedFingerprint === 'string' && src.stremioDismissedFingerprint.trim()
      ? src.stremioDismissedFingerprint.trim().slice(0, 12000)
      : null;

  const lastCheck =
    typeof src.lastSeasonCheckAt === 'string' && !Number.isNaN(Date.parse(src.lastSeasonCheckAt))
      ? src.lastSeasonCheckAt
      : null;

  const contentFilterBlocklist = sanitizePositiveIntArray(src.contentFilterBlocklist, 2000);
  const blockSet = new Set(contentFilterBlocklist);
  const contentFilterAllowlist = sanitizePositiveIntArray(src.contentFilterAllowlist, 2000).filter(
    id => !blockSet.has(id)
  );

  return {
    schemaVersion: 1,
    deletedTitles: sanitizeStringArray(src.deletedTitles, 5000, 300, true),
    pinnedAnimeIds: sanitizePositiveIntArray(src.pinnedAnimeIds, 2000),
    pinnedMangaIds: sanitizePositiveIntArray(src.pinnedMangaIds, 2000),
    stremioIgnored: sanitizeStremioIgnored(src.stremioIgnored),
    stremioDismissedFingerprint: fp,
    stremioManualLinks: sanitizeManualLinks(src.stremioManualLinks),
    contentFilterAllowlist,
    contentFilterBlocklist,
    lastSeasonCheckAt: lastCheck,
    preferences: sanitizePreferences(src.preferences),
    updatedAt,
  };
}

export async function readUserStateStore(userId?: string | null): Promise<StoredUserSyncState | null> {
  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `state_u_${hashUserId(userId.trim())}`;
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
    await assertSupabaseOk(res, 'user state read');
    const rows = await parseSupabaseJson<Array<{ anime_list?: unknown; updated_at?: unknown }>>(
      res,
      'user state read'
    );
    if (!Array.isArray(rows)) {
      throw new SupabaseUpstreamError('Supabase user state read returned an invalid response.', 502);
    }
    if (rows.length > 0) {
      const row = rows[0];
      const rawCell = row.anime_list;
      const payloadObj = Array.isArray(rawCell) ? rawCell[0] : rawCell;
      const ts = typeof row.updated_at === 'string' ? row.updated_at : new Date().toISOString();
      return {
        state: sanitizeUserSyncState(payloadObj, ts),
        updatedAt: ts,
      };
    }
    return null;
  }

  const filePath = getUserStateFilePath(userId);
  try {
    const raw = await fs.readFile(filePath, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const ts =
      typeof parsed.updatedAt === 'string' && !Number.isNaN(Date.parse(parsed.updatedAt))
        ? parsed.updatedAt
        : new Date().toISOString();
    return {
      state: sanitizeUserSyncState(parsed.state ?? parsed, ts),
      updatedAt: ts,
    };
  } catch (err: any) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

export async function writeUserStateStore(
  rawState: unknown,
  updatedAt = new Date().toISOString(),
  userId?: string | null
): Promise<StoredUserSyncState> {
  const safeUpdatedAt = !Number.isNaN(Date.parse(updatedAt)) ? updatedAt : new Date().toISOString();
  const sanitized = sanitizeUserSyncState(
    { ...(rawState && typeof rawState === 'object' ? rawState : {}), updatedAt: safeUpdatedAt },
    safeUpdatedAt
  );

  const sb = getSupabaseConfig();
  if (sb && userId && userId.trim()) {
    const key = `state_u_${hashUserId(userId.trim())}`;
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
        anime_list: [sanitized],
        updated_at: safeUpdatedAt,
      }),
    });
    await assertSupabaseOk(res, 'user state write');
    return { state: sanitized, updatedAt: safeUpdatedAt };
  }

  const filePath = getUserStateFilePath(userId);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const payload: StoredUserSyncState = { state: sanitized, updatedAt: safeUpdatedAt };
  const tempPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  await fs.writeFile(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tempPath, filePath);
  return payload;
}
