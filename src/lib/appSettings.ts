/**
 * Pure AppSettings schema, Theme Presets, validation, and Live CSS Design-Token engine.
 * Never stores secrets or API keys.
 */
import { applyDocumentLanguage, type Language } from './i18n';
import { type AIUserConfig, DEFAULT_AI_CONFIG, sanitizeAIConfig } from './aiConfig';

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
  labelAr: string;
  labelEn: string;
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
    labelAr: 'منتصف الليل البنفسجي',
    labelEn: 'Midnight Purple',
    isLight: false,
    bg: '#020617',
    surface: '#0f172a',
    surfaceElevated: '#1e293b',
    border: '#334155',
    text: '#f1f5f9',
    textMuted: '#94a3b8',
    accent: '#9333ea',
    accentHover: '#a855f7',
  },
  obsidian: {
    id: 'obsidian',
    labelAr: 'أوبسيديان AMOLED',
    labelEn: 'Obsidian AMOLED',
    isLight: false,
    bg: '#050507',
    surface: '#0e0e13',
    surfaceElevated: '#181822',
    border: '#2c2c3c',
    text: '#f4f4f5',
    textMuted: '#a1a1aa',
    accent: '#6366f1',
    accentHover: '#818cf8',
  },
  abyss: {
    id: 'abyss',
    labelAr: 'المحيط الأزرق',
    labelEn: 'Abyss Ocean',
    isLight: false,
    bg: '#020c1b',
    surface: '#0a192f',
    surfaceElevated: '#112240',
    border: '#233554',
    text: '#e6f1ff',
    textMuted: '#8892b0',
    accent: '#0891b2',
    accentHover: '#22d3ee',
  },
  'emerald-night': {
    id: 'emerald-night',
    labelAr: 'الليل الزمردي',
    labelEn: 'Emerald Night',
    isLight: false,
    bg: '#02120e',
    surface: '#071f18',
    surfaceElevated: '#0f3026',
    border: '#1d4d3e',
    text: '#ecfdf5',
    textMuted: '#86efac',
    accent: '#059669',
    accentHover: '#34d399',
  },
  'crimson-noir': {
    id: 'crimson-noir',
    labelAr: 'نوار قرمزي',
    labelEn: 'Crimson Noir',
    isLight: false,
    bg: '#100408',
    surface: '#1d0a12',
    surfaceElevated: '#2c111c',
    border: '#4c1d31',
    text: '#fff1f2',
    textMuted: '#fda4af',
    accent: '#e11d48',
    accentHover: '#fb7185',
  },
  'slate-light': {
    id: 'slate-light',
    labelAr: 'نهاري فاتح',
    labelEn: 'Slate Light',
    isLight: true,
    bg: '#f1f5f9',
    surface: '#ffffff',
    surfaceElevated: '#f8fafc',
    border: '#cbd5e1',
    text: '#0f172a',
    textMuted: '#475569',
    accent: '#7c3aed',
    accentHover: '#6d28d9',
  },
};

export const ACCENT_SWATCHES: readonly string[] = [
  '#9333ea', // Purple
  '#6366f1', // Indigo
  '#0891b2', // Cyan
  '#059669', // Emerald
  '#e11d48', // Rose
  '#d97706', // Amber
  '#2563eb', // Blue
  '#db2777', // Pink
];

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
  const safe = HEX_COLOR_RE.test(hex) ? hex : '#9333ea';
  const r = parseInt(safe.slice(1, 3), 16);
  const g = parseInt(safe.slice(3, 5), 16);
  const b = parseInt(safe.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function adjustBrightness(hex: string, delta: number): string {
  const safe = HEX_COLOR_RE.test(hex) ? hex : '#9333ea';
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
  const accent = appearance.accentColor || preset.accent;
  const accentHover = appearance.accentColor
    ? adjustBrightness(accent, preset.isLight ? -20 : 24)
    : preset.accentHover;
  const bg = appearance.bgColor || preset.bg;
  const surface = appearance.surfaceColor || preset.surface;
  const surfaceElevated = appearance.surfaceColor
    ? adjustBrightness(surface, preset.isLight ? -10 : 18)
    : preset.surfaceElevated;
  const border = appearance.borderColor || preset.border;
  const text = appearance.contrast === 'high' ? (preset.isLight ? '#020617' : '#ffffff') : preset.text;
  const textMuted = appearance.contrast === 'high' ? (preset.isLight ? '#1e293b' : '#cbd5e1') : preset.textMuted;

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

  return {
    isCustomTheme,
    isLight: preset.isLight,
    vars: {
      '--app-bg': bg,
      '--app-surface': surface,
      '--app-surface-elevated': surfaceElevated,
      '--app-border': border,
      '--app-text': text,
      '--app-text-muted': textMuted,
      '--app-accent': accent,
      '--app-accent-hover': accentHover,
      '--app-accent-soft': hexToRgba(accent, preset.isLight ? 0.12 : 0.2),
      '--app-accent-border': hexToRgba(accent, preset.isLight ? 0.35 : 0.45),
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
