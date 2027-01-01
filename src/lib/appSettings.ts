/**
 * Pure AppSettings schema, Theme Presets, validation, and Live CSS Design-Token engine.
 * Never stores secrets or API keys.
 */
import { applyDocumentLanguage, type Language } from './i18n';
import { type AIUserConfig, DEFAULT_AI_CONFIG, sanitizeAIConfig } from './aiConfig';
import type { AnimeStatus } from '../types';

export type ThemePresetId =
  | 'midnight'
  | 'obsidian'
  | 'abyss'
  | 'emerald-night'
  | 'crimson-noir'
  | 'slate-light';

export type ContrastMode = 'normal' | 'high';
export type CardDensity = 'compact' | 'comfortable' | 'spacious';
export type GridColumnsMode = 'auto' | '2' | '3' | '4';
export type FontScaleMode = 'sm' | 'md' | 'lg';

export interface ThemePresetDefinition {
  id: ThemePresetId;
  isLight: boolean;
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentHover: string;
}

export const THEME_PRESET_ORDER: readonly ThemePresetId[] = [
  'midnight',
  'obsidian',
  'abyss',
  'emerald-night',
  'crimson-noir',
  'slate-light',
];

export const THEME_PRESETS: Record<ThemePresetId, ThemePresetDefinition> = {
  midnight: {
    id: 'midnight',
    isLight: false,
    bg: '#0b101b',
    surface: '#121927',
    surfaceElevated: '#1a2436',
    border: '#293548',
    text: '#f1f5f9',
    textMuted: '#a5b4c8',
    accent: '#6366f1',
    accentHover: '#818cf8',
  },
  obsidian: {
    id: 'obsidian',
    isLight: false,
    bg: '#09090d',
    surface: '#12131a',
    surfaceElevated: '#1b1d27',
    border: '#2b2e3d',
    text: '#f4f4f6',
    textMuted: '#a9adb8',
    accent: '#7c83f5',
    accentHover: '#989ef8',
  },
  abyss: {
    id: 'abyss',
    isLight: false,
    bg: '#020c1b',
    surface: '#0b192e',
    surfaceElevated: '#132642',
    border: '#233b5d',
    text: '#e8f1fb',
    textMuted: '#9db2ce',
    accent: '#0ea5b7',
    accentHover: '#38c3d4',
  },
  'emerald-night': {
    id: 'emerald-night',
    isLight: false,
    bg: '#071411',
    surface: '#0d201b',
    surfaceElevated: '#153029',
    border: '#23483e',
    text: '#ecf7f3',
    textMuted: '#9dc4b7',
    accent: '#10b981',
    accentHover: '#34d399',
  },
  'crimson-noir': {
    id: 'crimson-noir',
    isLight: false,
    bg: '#12090d',
    surface: '#1c1016',
    surfaceElevated: '#281820',
    border: '#432836',
    text: '#faf0f2',
    textMuted: '#c9a6b0',
    accent: '#d44c6a',
    accentHover: '#e56c86',
  },
  'slate-light': {
    id: 'slate-light',
    isLight: true,
    bg: '#f3f5f9',
    surface: '#ffffff',
    surfaceElevated: '#e9eef6',
    border: '#cbd5e1',
    text: '#0f172a',
    textMuted: '#475569',
    accent: '#4f46e5',
    accentHover: '#4338ca',
  },
};

export const ACCENT_SWATCHES: readonly string[] = [
  '#6366f1',
  '#4f46e5',
  '#0ea5b7',
  '#10b981',
  '#d44c6a',
  '#d97706',
  '#3b82f6',
  '#8b5cf6',
];

export function getStatusCssVar(status: AnimeStatus): string {
  switch (status) {
    case 'done':
      return 'var(--app-status-done)';
    case 'watching':
      return 'var(--app-status-watching)';
    case 'paused':
    case 'partial':
      return 'var(--app-status-paused)';
    case 'upcoming':
      return 'var(--app-status-upcoming)';
    case 'watchlater':
    default:
      return 'var(--app-status-later)';
  }
}

export interface AppearanceSettings {
  themePreset: ThemePresetId;
  accentColor: string | null;
  bgColor: string | null;
  surfaceColor: string | null;
  borderColor: string | null;
  contrast: ContrastMode;
  cardDensity: CardDensity;
  gridColumns: GridColumnsMode;
  fontScale: FontScaleMode;
  reducedMotion: boolean;
  glassEffects: boolean;
}

export interface ExperienceSettings {
  showGlobalRatings: boolean;
  showPersonalRatings: boolean;
  showGenrePills: boolean;
  hideSpoilers: boolean;
  blurSecretTitles: boolean;
  showAnalyticsSection: boolean;
  showPeakSection: boolean;
  confirmBeforeDelete: boolean;
}

export interface AppSettings {
  language: Language;
  appearance: AppearanceSettings;
  experience: ExperienceSettings;
  ai: AIUserConfig;
}

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  themePreset: 'midnight',
  accentColor: null,
  bgColor: null,
  surfaceColor: null,
  borderColor: null,
  contrast: 'normal',
  cardDensity: 'comfortable',
  gridColumns: 'auto',
  fontScale: 'md',
  reducedMotion: false,
  glassEffects: true,
};

export const DEFAULT_EXPERIENCE_SETTINGS: ExperienceSettings = {
  showGlobalRatings: true,
  showPersonalRatings: true,
  showGenrePills: true,
  hideSpoilers: false,
  blurSecretTitles: true,
  showAnalyticsSection: true,
  showPeakSection: true,
  confirmBeforeDelete: true,
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  language: 'ar',
  appearance: { ...DEFAULT_APPEARANCE_SETTINGS },
  experience: { ...DEFAULT_EXPERIENCE_SETTINGS },
  ai: { ...DEFAULT_AI_CONFIG },
};

export function createDefaultAppSettings(): AppSettings {
  return {
    language: 'ar',
    appearance: { ...DEFAULT_APPEARANCE_SETTINGS },
    experience: { ...DEFAULT_EXPERIENCE_SETTINGS },
    ai: { ...DEFAULT_AI_CONFIG },
  };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const THEME_SET = new Set<string>(THEME_PRESET_ORDER);

function sanitizeHexColor(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed.toLowerCase() : null;
}

export function sanitizeAppearanceSettings(raw: unknown): AppearanceSettings {
  const base: AppearanceSettings = { ...DEFAULT_APPEARANCE_SETTINGS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const src = raw as Record<string, unknown>;
  if (typeof src.themePreset === 'string' && THEME_SET.has(src.themePreset)) {
    base.themePreset = src.themePreset as ThemePresetId;
  }
  base.accentColor = sanitizeHexColor(src.accentColor);
  base.bgColor = sanitizeHexColor(src.bgColor);
  base.surfaceColor = sanitizeHexColor(src.surfaceColor);
  base.borderColor = sanitizeHexColor(src.borderColor);
  if (src.contrast === 'normal' || src.contrast === 'high') base.contrast = src.contrast;
  if (src.cardDensity === 'compact' || src.cardDensity === 'comfortable' || src.cardDensity === 'spacious') {
    base.cardDensity = src.cardDensity;
  }
  if (src.gridColumns === 'auto' || src.gridColumns === '2' || src.gridColumns === '3' || src.gridColumns === '4') {
    base.gridColumns = src.gridColumns;
  }
  if (src.fontScale === 'sm' || src.fontScale === 'md' || src.fontScale === 'lg') {
    base.fontScale = src.fontScale;
  }
  if (typeof src.reducedMotion === 'boolean') base.reducedMotion = src.reducedMotion;
  if (typeof src.glassEffects === 'boolean') base.glassEffects = src.glassEffects;
  return base;
}

export function sanitizeExperienceSettings(raw: unknown): ExperienceSettings {
  const base: ExperienceSettings = { ...DEFAULT_EXPERIENCE_SETTINGS };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const src = raw as Record<string, unknown>;
  if (typeof src.showGlobalRatings === 'boolean') base.showGlobalRatings = src.showGlobalRatings;
  if (typeof src.showPersonalRatings === 'boolean') base.showPersonalRatings = src.showPersonalRatings;
  if (typeof src.showGenrePills === 'boolean') base.showGenrePills = src.showGenrePills;
  if (typeof src.hideSpoilers === 'boolean') base.hideSpoilers = src.hideSpoilers;
  if (typeof src.blurSecretTitles === 'boolean') base.blurSecretTitles = src.blurSecretTitles;
  if (typeof src.showAnalyticsSection === 'boolean') base.showAnalyticsSection = src.showAnalyticsSection;
  if (typeof src.showPeakSection === 'boolean') base.showPeakSection = src.showPeakSection;
  if (typeof src.confirmBeforeDelete === 'boolean') base.confirmBeforeDelete = src.confirmBeforeDelete;
  return base;
}

export function sanitizeAppSettings(raw: unknown): AppSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultAppSettings();
  }
  const src = raw as Record<string, unknown>;
  const language: Language = src.language === 'en' ? 'en' : 'ar';
  return {
    language,
    appearance: sanitizeAppearanceSettings(src.appearance),
    experience: sanitizeExperienceSettings(src.experience),
    ai: sanitizeAIConfig(src.ai),
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const safe = HEX_COLOR_RE.test(hex) ? hex : '#6366f1';
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustBrightness(hex: string, delta: number): string {
  const safe = HEX_COLOR_RE.test(hex) ? hex : '#6366f1';
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(parseInt(safe.slice(1, 3), 16) + delta);
  const g = clamp(parseInt(safe.slice(3, 5), 16) + delta);
  const b = clamp(parseInt(safe.slice(5, 7), 16) + delta);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export interface ComputedThemeTokens {
  vars: Record<string, string>;
  isCustomTheme: boolean;
  isLight: boolean;
}

export function buildCssVariablesForSettings(settings: AppSettings): ComputedThemeTokens {
  const { appearance } = settings;
  const preset = THEME_PRESETS[appearance.themePreset] || THEME_PRESETS.midnight;
  const isLight = preset.isLight;
  const accent = appearance.accentColor || preset.accent;
  const accentHover = appearance.accentColor
    ? adjustBrightness(accent, isLight ? -20 : 24)
    : preset.accentHover;
  const bg = appearance.bgColor || preset.bg;
  const surface = appearance.surfaceColor || preset.surface;
  const surfaceElevated = appearance.surfaceColor
    ? adjustBrightness(surface, isLight ? -10 : 18)
    : preset.surfaceElevated;
  const border = appearance.borderColor || preset.border;
  const text = appearance.contrast === 'high' ? (isLight ? '#020617' : '#ffffff') : preset.text;
  const textMuted = appearance.contrast === 'high' ? (isLight ? '#1e293b' : '#d5e0ee') : preset.textMuted;

  const densityPadding: Record<CardDensity, string> = {
    compact: '0.625rem',
    comfortable: '0.95rem',
    spacious: '1.35rem',
  };
  const densityGap: Record<CardDensity, string> = {
    compact: '0.5rem',
    comfortable: '0.9rem',
    spacious: '1.25rem',
  };
  const fontScales: Record<FontScaleMode, string> = {
    sm: '90%',
    md: '100%',
    lg: '110%',
  };

  const isCustomTheme =
    appearance.themePreset !== 'midnight' ||
    Boolean(appearance.accentColor) ||
    Boolean(appearance.bgColor) ||
    Boolean(appearance.surfaceColor) ||
    Boolean(appearance.borderColor);

  const successBase = isLight ? '#0f8a65' : '#2a9d76';
  const successHover = isLight ? '#0c7052' : '#34b88a';
  const infoBase = isLight ? '#2563a8' : '#4b8dd1';
  const warningBase = isLight ? '#a16b14' : '#c8912f';
  const dangerBase = isLight ? '#b43850' : '#c8566a';

  return {
    isCustomTheme,
    isLight,
    vars: {
      '--app-bg': bg,
      '--app-surface': surface,
      '--app-surface-elevated': surfaceElevated,
      '--app-border': border,
      '--app-border-subtle': isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.14)',
      '--app-text': text,
      '--app-text-muted': textMuted,
      '--app-accent': accent,
      '--app-accent-hover': accentHover,
      '--app-accent-soft': hexToRgba(accent, isLight ? 0.12 : 0.18),
      '--app-accent-border': hexToRgba(accent, isLight ? 0.34 : 0.4),
      '--app-accent-text': isLight ? adjustBrightness(accent, -24) : adjustBrightness(accent, 92),

      '--app-status-done': isLight ? '#0f8a65' : '#34b88a',
      '--app-status-watching': isLight ? '#a16b14' : '#d9a13b',
      '--app-status-paused': isLight ? '#b43850' : '#d96b7e',
      '--app-status-later': isLight ? '#b45322' : '#d68557',
      '--app-status-upcoming': isLight ? '#2563a8' : '#5da0e6',
      '--app-status-neutral': isLight ? '#475569' : '#8fa0b8',

      '--app-success': successBase,
      '--app-success-hover': successHover,
      '--app-success-soft': hexToRgba(successBase, isLight ? 0.11 : 0.15),
      '--app-success-border': hexToRgba(successBase, isLight ? 0.34 : 0.36),
      '--app-success-text': isLight ? '#0b6b4e' : '#8ce0bf',

      '--app-info': infoBase,
      '--app-info-soft': hexToRgba(infoBase, isLight ? 0.11 : 0.15),
      '--app-info-border': hexToRgba(infoBase, isLight ? 0.34 : 0.36),
      '--app-info-text': isLight ? '#1d4f8a' : '#a6cbf2',

      '--app-warning': warningBase,
      '--app-warning-soft': hexToRgba(warningBase, isLight ? 0.12 : 0.15),
      '--app-warning-border': hexToRgba(warningBase, isLight ? 0.34 : 0.36),
      '--app-warning-text': isLight ? '#8a590c' : '#efd08d',

      '--app-danger': dangerBase,
      '--app-danger-soft': hexToRgba(dangerBase, isLight ? 0.11 : 0.15),
      '--app-danger-border': hexToRgba(dangerBase, isLight ? 0.34 : 0.36),
      '--app-danger-text': isLight ? '#99263d' : '#f3b5c0',

      '--app-card-padding': densityPadding[appearance.cardDensity],
      '--app-card-gap': densityGap[appearance.cardDensity],
      '--app-font-scale': fontScales[appearance.fontScale],
    },
  };
}

export function applyAppSettingsToDom(settings: AppSettings): void {
  applyDocumentLanguage(settings.language);
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { vars, isCustomTheme, isLight } = buildCssVariablesForSettings(settings);
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
  root.dataset.theme = isLight ? 'light' : 'dark';
  root.dataset.themePreset = settings.appearance.themePreset;
  root.dataset.customTheme = isCustomTheme ? 'true' : 'false';
  root.dataset.contrast = settings.appearance.contrast;
  root.dataset.density = settings.appearance.cardDensity;
  root.dataset.reducedMotion = settings.appearance.reducedMotion ? 'true' : 'false';
  root.dataset.glass = settings.appearance.glassEffects ? 'on' : 'off';

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', vars['--app-bg']);
  }
}

export function getGridColumnsClass(gridColumns: GridColumnsMode): string {
  switch (gridColumns) {
    case '2':
      return 'grid grid-cols-1 md:grid-cols-2';
    case '3':
      return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3';
    case '4':
      return 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
    case 'auto':
    default:
      return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 min-[1720px]:grid-cols-4';
  }
}

export const APP_SETTINGS_STORAGE_KEY = 'anime_dashboard_app_settings_v1';

function getSettingsKey(authUserId?: string | null): string {
  return authUserId ? `${APP_SETTINGS_STORAGE_KEY}:${authUserId}` : APP_SETTINGS_STORAGE_KEY;
}

export function loadAppSettings(authUserId?: string | null): AppSettings {
  if (typeof window === 'undefined') return createDefaultAppSettings();
  try {
    const raw = window.localStorage.getItem(getSettingsKey(authUserId));
    if (!raw) {
      // Fallback to unscoped settings if user just signed in for the first time
      const fallbackRaw = authUserId ? window.localStorage.getItem(APP_SETTINGS_STORAGE_KEY) : null;
      return fallbackRaw ? sanitizeAppSettings(JSON.parse(fallbackRaw)) : createDefaultAppSettings();
    }
    return sanitizeAppSettings(JSON.parse(raw));
  } catch {
    return createDefaultAppSettings();
  }
}

export function saveAppSettings(settings: AppSettings, authUserId?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const sanitized = sanitizeAppSettings(settings);
    window.localStorage.setItem(getSettingsKey(authUserId), JSON.stringify(sanitized));
    window.localStorage.setItem('anime_dashboard_language_v1', sanitized.language);
  } catch {
    // Storage unavailable
  }
}

export function resetAppSettings(authUserId?: string | null): AppSettings {
  const defaults = createDefaultAppSettings();
  saveAppSettings(defaults, authUserId);
  applyAppSettingsToDom(defaults);
  return defaults;
}
