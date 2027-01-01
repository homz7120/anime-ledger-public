import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
  AlertCircle,
  Zap,
} from 'lucide-react';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useI18n } from '../lib/i18n';
import {
  ACCENT_SWATCHES,
  type AppearanceSettings,
  type AppSettings,
  type CardDensity,
  type ExperienceSettings,
  type FontScaleMode,
  type GridColumnsMode,
  THEME_PRESET_ORDER,
  THEME_PRESETS,
} from '../lib/appSettings';
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  type AIProviderId,
  type AIUserConfig,
  getEffectiveBaseUrl,
  getEffectiveModel,
  maskApiKey,
  normalizeCustomBaseUrl,
  type StoredAIKeysMap,
} from '../lib/aiConfig';
import { testAIConnection, type AITestConnectionResult } from '../services/aiService';
import type { CategorySystem } from '../types';

export type SettingsTabId = 'general' | 'appearance' | 'experience' | 'ai';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTabId;
  settings: AppSettings;
  apiKeys: StoredAIKeysMap;
  serverGeminiConfigured?: boolean;
  onSetLanguage: (lang: 'ar' | 'en') => void;
  onUpdateAppearance: (patch: Partial<AppearanceSettings>) => void;
  onUpdateExperience: (patch: Partial<ExperienceSettings>) => void;
  onUpdateAI: (patch: Partial<AIUserConfig>) => void;
  onResetAppearance: () => void;
  onResetAll: () => void;
  onSaveApiKey: (provider: AIProviderId, key: string) => void;
  onClearApiKey: (provider: AIProviderId) => void;
  onClearAllApiKeys: () => void;
  onNotify?: (msg: string) => void;
  viewMode?: 'cards' | 'compact';
  onViewModeChange?: (mode: 'cards' | 'compact') => void;
  sortBy?: 'default' | 'rating' | 'episodes' | 'name';
  onSortChange?: (sort: 'default' | 'rating' | 'episodes' | 'name') => void;
  categorySystem?: CategorySystem;
  onCategorySystemChange?: (sys: CategorySystem) => void;
  multiCategoryEnabled?: boolean;
  onMultiCategoryChange?: (enabled: boolean) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'general',
  settings,
  apiKeys,
  serverGeminiConfigured = false,
  onSetLanguage,
  onUpdateAppearance,
  onUpdateExperience,
  onUpdateAI,
  onResetAppearance,
  onResetAll,
  onSaveApiKey,
  onClearApiKey,
  onClearAllApiKeys,
  onNotify,
  viewMode = 'cards',
  onViewModeChange,
  sortBy = 'default',
  onSortChange,
  categorySystem = 'expanded',
  onCategorySystemChange,
  multiCategoryEnabled = true,
  onMultiCategoryChange,
}) => {
  const { t, lang } = useI18n();
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [keyDraft, setKeyDraft] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AITestConnectionResult | null>(null);

  useModalBehavior(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setTestResult(null);
      setKeyDraft('');
      setShowKey(false);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    setKeyDraft('');
    setShowKey(false);
    setTestResult(null);
  }, [settings.ai.provider]);

  if (!isOpen) return null;

  const activePreset = THEME_PRESETS[settings.appearance.themePreset] || THEME_PRESETS.midnight;
  const activeProviderPreset = AI_PROVIDER_PRESETS[settings.ai.provider];
  const savedKey = apiKeys[settings.ai.provider] || '';
  const effectiveModel = getEffectiveModel(settings.ai);
  const effectiveBaseUrl =
    settings.ai.provider === 'custom'
      ? normalizeCustomBaseUrl(settings.ai.customBaseUrl)
      : getEffectiveBaseUrl(settings.ai);
  const isCustomUrlInvalid =
    settings.ai.provider === 'custom' &&
    settings.ai.customBaseUrl.trim().length > 0 &&
    !effectiveBaseUrl;

  const handleSaveKey = () => {
    const trimmed = keyDraft.trim();
    if (!trimmed) return;
    onSaveApiKey(settings.ai.provider, trimmed);
    setKeyDraft('');
    setShowKey(false);
    onNotify?.(t('ai.keySavedToast', { provider: activeProviderPreset.label }));
  };

  const handleClearKey = () => {
    onClearApiKey(settings.ai.provider);
    setKeyDraft('');
    setTestResult(null);
    onNotify?.(t('ai.keyClearedToast', { provider: activeProviderPreset.label }));
  };

  const handleClearAllKeys = () => {
    onClearAllApiKeys();
    setKeyDraft('');
    setTestResult(null);
    onNotify?.(t('ai.allKeysClearedToast'));
  };

  const handleTestConnection = async () => {
    if (testing) return;
    const candidateKey = keyDraft.trim() || savedKey;
    if (settings.ai.provider === 'custom' && (!effectiveBaseUrl || !effectiveModel)) {
      setTestResult({
        ok: false,
        provider: 'custom',
        model: effectiveModel,
        error: t('ai.customRequiredHint'),
      });
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAIConnection({
        provider: settings.ai.provider,
        model: effectiveModel,
        baseUrl: settings.ai.provider === 'custom' ? effectiveBaseUrl : undefined,
        apiKey: candidateKey || undefined,
        language: lang,
      });
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleResetAll = () => {
    onResetAll();
    onNotify?.(t('settings.resetAllDone'));
  };

  const tabs: Array<{ id: SettingsTabId; label: string; icon: React.ReactNode }> = [
    { id: 'general', label: t('settings.tabGeneral'), icon: <Globe className="h-4 w-4" /> },
    { id: 'appearance', label: t('settings.tabAppearance'), icon: <Palette className="h-4 w-4" /> },
    { id: 'experience', label: t('settings.tabExperience'), icon: <Sliders className="h-4 w-4" /> },
    { id: 'ai', label: t('settings.tabAi'), icon: <Bot className="h-4 w-4" /> },
  ];

  const renderToggleRow = (
    checked: boolean,
    onChange: (next: boolean) => void,
    label: string,
    description?: string
  ) => (
    <label className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/50 px-3.5 py-2.5 cursor-pointer hover:border-slate-700 transition">
      <div className="min-w-0">
        <div className="text-xs font-semibold text-slate-100">{label}</div>
        {description && <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{description}</div>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={e => {
          e.preventDefault();
          onChange(!checked);
        }}
        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors cursor-pointer ${
          checked ? 'bg-purple-600 border-purple-400/60' : 'bg-slate-800 border-slate-600'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow transform transition-transform mt-[1px] ${
            checked ? 'ltr:translate-x-4 rtl:-translate-x-4' : 'ltr:translate-x-0.5 rtl:-translate-x-0.5'
          }`}
        />
      </button>
    </label>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        onClick={e => e.stopPropagation()}
        className="w-full sm:max-w-3xl max-h-[92dvh] sm:max-h-[88dvh] rounded-t-2xl sm:rounded-2xl border border-purple-500/35 bg-slate-950 text-slate-100 shadow-2xl flex flex-col overflow-hidden animate-sheetUp sm:animate-fadeIn safe-pb"
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/80 px-4 sm:px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-purple-500/40 bg-purple-600/20 text-purple-300">
              <Settings className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                {t('settings.title')}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">{t('settings.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('settings.close')}
            className="touch-btn inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="shrink-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-slate-800 bg-slate-900/40 px-4 sm:px-5 py-2">
          {tabs.map(tab => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`touch-chip shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-purple-600 text-white shadow-sm'
                    : 'text-slate-400 border border-transparent hover:bg-slate-800/70 hover:text-slate-100'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {activeTab === 'general' && (
            <div className="space-y-5">
              <div className="space-y-2.5">
                <h3 className="text-xs sm:text-sm font-bold text-slate-100">{t('settings.languageTitle')}</h3>
                <p className="text-[11px] text-slate-400">{t('settings.languageDesc')}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([
                    { id: 'ar', title: t('settings.langArabic'), desc: t('settings.langArabicDesc') },
                    { id: 'en', title: t('settings.langEnglish'), desc: t('settings.langEnglishDesc') },
                  ] as const).map(opt => {
                    const selected = lang === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSetLanguage(opt.id)}
                        className={`text-start rounded-xl border p-3.5 transition cursor-pointer ${
                          selected
                            ? 'border-purple-500/70 bg-purple-950/35 shadow-sm'
                            : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-100">{opt.title}</span>
                          {selected && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-1">{opt.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-4 space-y-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-rose-200">{t('settings.resetAllTitle')}</h3>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    {t('settings.resetAllDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-600/20 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-600/35 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('settings.resetAllBtn')}</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'appearance' && (
            <div className="space-y-5">
              {/* Theme Presets */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs sm:text-sm font-bold text-slate-100">{t('settings.themePresets')}</h3>
                  <button
                    type="button"
                    onClick={onResetAppearance}
                    className="touch-chip inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>{t('settings.resetAppearanceBtn')}</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {THEME_PRESET_ORDER.map(presetId => {
                    const preset = THEME_PRESETS[presetId];
                    const selected = settings.appearance.themePreset === presetId;
                    return (
                      <button
                        key={presetId}
                        type="button"
                        onClick={() =>
                          onUpdateAppearance({
                            themePreset: presetId,
                            accentColor: null,
                            bgColor: null,
                            surfaceColor: null,
                            borderColor: null,
                          })
                        }
                        className={`rounded-xl border p-2.5 text-start transition cursor-pointer ${
                          selected
                            ? 'border-purple-500 bg-purple-950/30 ring-1 ring-purple-500/40'
                            : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className="h-3.5 w-3.5 rounded-full border border-slate-500/40" style={{ backgroundColor: preset.bg }} />
                          <span className="h-3.5 w-3.5 rounded-full border border-slate-500/40" style={{ backgroundColor: preset.surface }} />
                          <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: preset.accent }} />
                        </div>
                        <div className="text-[11px] font-semibold text-slate-100 truncate">
                          {lang === 'en' ? preset.labelEn : preset.labelAr}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Live CSS Token Overrides */}
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
                <h3 className="text-xs font-bold text-slate-100">{t('settings.liveTokens')}</h3>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>{t('settings.accentColor')}</span>
                    <button
                      type="button"
                      onClick={() => onUpdateAppearance({ accentColor: null })}
                      className="text-[10px] text-purple-300 hover:underline cursor-pointer"
                    >
                      {t('settings.resetToken')}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_SWATCHES.map(hex => {
                      const active = (settings.appearance.accentColor || activePreset.accent).toLowerCase() === hex.toLowerCase();
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => onUpdateAppearance({ accentColor: hex })}
                          aria-label={hex}
                          className={`h-7 w-7 rounded-full border-2 transition cursor-pointer ${
                            active ? 'border-white scale-110' : 'border-slate-700 hover:scale-105'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      );
                    })}
                    <input
                      type="color"
                      aria-label={t('settings.accentColor')}
                      value={settings.appearance.accentColor || activePreset.accent}
                      onChange={e => onUpdateAppearance({ accentColor: e.target.value })}
                      className="h-7 w-10 rounded cursor-pointer border border-slate-700 bg-transparent"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  {([
                    { key: 'bgColor', label: t('settings.bgColor'), fallback: activePreset.bg },
                    { key: 'surfaceColor', label: t('settings.surfaceColor'), fallback: activePreset.surface },
                    { key: 'borderColor', label: t('settings.borderColor'), fallback: activePreset.border },
                  ] as const).map(tok => (
                    <div key={tok.key} className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-2.5 py-1.5">
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-400 truncate">{tok.label}</div>
                        <button
                          type="button"
                          onClick={() => onUpdateAppearance({ [tok.key]: null })}
                          className="text-[9px] text-purple-300 hover:underline cursor-pointer"
                        >
                          {t('settings.resetToken')}
                        </button>
                      </div>
                      <input
                        type="color"
                        aria-label={tok.label}
                        value={settings.appearance[tok.key] || tok.fallback}
                        onChange={e => onUpdateAppearance({ [tok.key]: e.target.value })}
                        className="h-7 w-9 shrink-0 rounded cursor-pointer border border-slate-700 bg-transparent"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Layout & Readability */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">{t('settings.cardDensity')}</div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
                    {([
                      { id: 'compact', label: t('settings.densityCompact') },
                      { id: 'comfortable', label: t('settings.densityComfortable') },
                      { id: 'spacious', label: t('settings.densitySpacious') },
                    ] as Array<{ id: CardDensity; label: string }>).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateAppearance({ cardDensity: opt.id })}
                        className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium transition cursor-pointer ${
                          settings.appearance.cardDensity === opt.id
                            ? 'bg-purple-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">{t('settings.gridColumns')}</div>
                  <div className="grid grid-cols-4 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
                    {([
                      { id: 'auto', label: t('settings.gridAuto') },
                      { id: '2', label: '2' },
                      { id: '3', label: '3' },
                      { id: '4', label: '4' },
                    ] as Array<{ id: GridColumnsMode; label: string }>).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateAppearance({ gridColumns: opt.id })}
                        className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium transition cursor-pointer ${
                          settings.appearance.gridColumns === opt.id
                            ? 'bg-purple-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">{t('settings.fontScale')}</div>
                  <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
                    {([
                      { id: 'sm', label: t('settings.fontSm') },
                      { id: 'md', label: t('settings.fontMd') },
                      { id: 'lg', label: t('settings.fontLg') },
                    ] as Array<{ id: FontScaleMode; label: string }>).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateAppearance({ fontScale: opt.id })}
                        className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium transition cursor-pointer ${
                          settings.appearance.fontScale === opt.id
                            ? 'bg-purple-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-300">{t('settings.contrast')}</div>
                  <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
                    {([
                      { id: 'normal', label: t('settings.contrastNormal') },
                      { id: 'high', label: t('settings.contrastHigh') },
                    ] as const).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateAppearance({ contrast: opt.id })}
                        className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium transition cursor-pointer ${
                          settings.appearance.contrast === opt.id
                            ? 'bg-purple-600 text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {renderToggleRow(
                  settings.appearance.reducedMotion,
                  val => onUpdateAppearance({ reducedMotion: val }),
                  t('settings.reducedMotion'),
                  t('settings.reducedMotionDesc')
                )}
                {renderToggleRow(
                  settings.appearance.glassEffects,
                  val => onUpdateAppearance({ glassEffects: val }),
                  t('settings.glassEffects'),
                  t('settings.glassEffectsDesc')
                )}
              </div>

              {/* Live Card Preview */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-400">{t('settings.previewTitle')}</div>
                <div className="app-card rounded-xl border flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-slate-100" dir="auto">{t('settings.previewWorkTitle')}</div>
                    <div className="text-[11px] text-slate-400 font-mono tabular-nums" dir="ltr">
                      {t('settings.previewWorkMeta')}
                    </div>
                  </div>
                  <span className="app-accent-btn rounded-lg px-3 py-1.5 text-xs font-bold">+1</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'experience' && (
            <div className="space-y-5">
              <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
                <h3 className="text-xs sm:text-sm font-bold text-slate-100">{t('settings.defaultsTitle')}</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {onViewModeChange && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">{t('controls.viewCards')} / {t('controls.viewCompact')}</label>
                      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
                        <button
                          type="button"
                          onClick={() => onViewModeChange('cards')}
                          className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium cursor-pointer ${
                            viewMode === 'cards' ? 'bg-purple-600 text-white' : 'text-slate-400'
                          }`}
                        >
                          {t('controls.viewCards')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewModeChange('compact')}
                          className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium cursor-pointer ${
                            viewMode === 'compact' ? 'bg-purple-600 text-white' : 'text-slate-400'
                          }`}
                        >
                          {t('controls.viewCompact')}
                        </button>
                      </div>
                    </div>
                  )}

                  {onSortChange && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">{t('controls.sortAria')}</label>
                      <select
                        value={sortBy}
                        onChange={e => onSortChange(e.target.value as 'default' | 'rating' | 'episodes' | 'name')}
                        className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-100"
                      >
                        <option value="default">{t('controls.sortDefault')}</option>
                        <option value="rating">{t('controls.sortRating')}</option>
                        <option value="episodes">{t('controls.sortEpisodes')}</option>
                        <option value="name">{t('controls.sortName')}</option>
                      </select>
                    </div>
                  )}

                  {onCategorySystemChange && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">{t('controls.categorySystem')}</label>
                      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
                        <button
                          type="button"
                          onClick={() => onCategorySystemChange('expanded')}
                          className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium cursor-pointer ${
                            categorySystem === 'expanded' ? 'bg-cyan-600 text-white' : 'text-slate-400'
                          }`}
                        >
                          {t('controls.categoryExpanded')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onCategorySystemChange('legacy')}
                          className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium cursor-pointer ${
                            categorySystem === 'legacy' ? 'bg-amber-600 text-white' : 'text-slate-400'
                          }`}
                        >
                          {t('controls.categoryLegacy')}
                        </button>
                      </div>
                    </div>
                  )}

                  {onMultiCategoryChange && (
                    <div className="space-y-1">
                      <label className="text-[11px] text-slate-400">{t('controls.filterMode')}</label>
                      <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
                        <button
                          type="button"
                          onClick={() => onMultiCategoryChange(true)}
                          className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium cursor-pointer ${
                            multiCategoryEnabled ? 'bg-purple-600 text-white' : 'text-slate-400'
                          }`}
                        >
                          {t('controls.multiCategory')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onMultiCategoryChange(false)}
                          className={`touch-chip rounded-lg py-1.5 text-[11px] font-medium cursor-pointer ${
                            !multiCategoryEnabled ? 'bg-purple-600 text-white' : 'text-slate-400'
                          }`}
                        >
                          {t('controls.primaryOnly')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs sm:text-sm font-bold text-slate-100">{t('settings.displayTogglesTitle')}</h3>
                {renderToggleRow(
                  settings.experience.showGlobalRatings,
                  val => onUpdateExperience({ showGlobalRatings: val }),
                  t('settings.showGlobalRatings')
                )}
                {renderToggleRow(
                  settings.experience.showPersonalRatings,
                  val => onUpdateExperience({ showPersonalRatings: val }),
                  t('settings.showPersonalRatings')
                )}
                {renderToggleRow(
                  settings.experience.showGenrePills,
                  val => onUpdateExperience({ showGenrePills: val }),
                  t('settings.showGenrePills')
                )}
                {renderToggleRow(
                  settings.experience.hideSpoilers,
                  val => onUpdateExperience({ hideSpoilers: val }),
                  t('settings.hideSpoilers')
                )}
                {renderToggleRow(
                  settings.experience.blurSecretTitles,
                  val => onUpdateExperience({ blurSecretTitles: val }),
                  t('settings.blurSecretTitles')
                )}
                {renderToggleRow(
                  settings.experience.showAnalyticsSection,
                  val => onUpdateExperience({ showAnalyticsSection: val }),
                  t('settings.showAnalyticsSection')
                )}
                {renderToggleRow(
                  settings.experience.showPeakSection,
                  val => onUpdateExperience({ showPeakSection: val }),
                  t('settings.showPeakSection')
                )}
                {renderToggleRow(
                  settings.experience.confirmBeforeDelete,
                  val => onUpdateExperience({ confirmBeforeDelete: val }),
                  t('settings.confirmBeforeDelete')
                )}
              </div>
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-4">
              {/* Privacy Banner */}
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 text-[11px] text-emerald-200 leading-relaxed flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{t('ai.privacyNote')}</span>
              </div>

              {/* Engine Mode */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-200">{t('ai.engineMode')}</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {([
                    { id: 'ai', label: t('ai.engineExternal') },
                    { id: 'local', label: t('ai.engineLocal') },
                  ] as const).map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdateAI({ mode: opt.id })}
                      className={`touch-btn rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                        settings.ai.mode === opt.id
                          ? 'border-purple-500 bg-purple-950/40 text-purple-100'
                          : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Provider Selector */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-slate-200">{t('ai.provider')}</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {AI_PROVIDER_ORDER.map(pid => {
                    const preset = AI_PROVIDER_PRESETS[pid];
                    const selected = settings.ai.provider === pid;
                    const hasKey = Boolean(apiKeys[pid]);
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() =>
                          onUpdateAI({
                            provider: pid,
                            model: pid === 'custom' ? settings.ai.customModel : preset.defaultModel,
                          })
                        }
                        className={`rounded-xl border px-3 py-2 text-start transition cursor-pointer ${
                          selected
                            ? 'border-cyan-500/70 bg-cyan-950/30 text-slate-100'
                            : 'border-slate-800 bg-slate-900/50 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold truncate">{preset.label}</span>
                          {hasKey && (
                            <span
                              className="h-2 w-2 rounded-full bg-emerald-400 shrink-0"
                              title={t('ai.apiKeySaved')}
                            />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono truncate mt-0.5" dir="ltr">
                          {preset.defaultModel || 'OpenAI-compatible'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Base URL */}
              {settings.ai.provider === 'custom' && (
                <div className="space-y-1.5">
                  <label htmlFor="ai-custom-base-url" className="block text-xs font-semibold text-slate-200">
                    {t('ai.baseUrl')}
                  </label>
                  <input
                    id="ai-custom-base-url"
                    type="url"
                    dir="ltr"
                    value={settings.ai.customBaseUrl}
                    onChange={e => onUpdateAI({ customBaseUrl: e.target.value })}
                    placeholder={t('ai.baseUrlPlaceholder')}
                    className={`w-full rounded-xl border bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none ${
                      isCustomUrlInvalid ? 'border-rose-500' : 'border-slate-700 focus:border-cyan-500'
                    }`}
                  />
                  {isCustomUrlInvalid && (
                    <p className="text-[11px] text-rose-300">{t('ai.baseUrlInvalid')}</p>
                  )}
                </div>
              )}

              {/* Model Selector */}
              <div className="space-y-1.5">
                <label htmlFor="ai-model-input" className="block text-xs font-semibold text-slate-200">
                  {t('ai.model')}
                </label>
                <input
                  id="ai-model-input"
                  type="text"
                  dir="ltr"
                  value={settings.ai.provider === 'custom' ? settings.ai.customModel : settings.ai.model}
                  onChange={e =>
                    onUpdateAI(
                      settings.ai.provider === 'custom'
                        ? { customModel: e.target.value, model: e.target.value }
                        : { model: e.target.value }
                    )
                  }
                  placeholder={t('ai.modelPlaceholder')}
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
                />
                {activeProviderPreset.suggestedModels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeProviderPreset.suggestedModels.map(m => (
                      <button
                        key={m}
                        type="button"
                        dir="ltr"
                        onClick={() => onUpdateAI({ model: m })}
                        className={`rounded-lg border px-2 py-1 text-[10px] font-mono transition cursor-pointer ${
                          effectiveModel === m
                            ? 'border-cyan-500 bg-cyan-950/50 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* BYOK Key Input */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label htmlFor="ai-api-key-input" className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    <span>{t('ai.apiKey')} — {activeProviderPreset.label}</span>
                  </label>
                  <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                    {savedKey ? `${t('ai.apiKeySaved')} ${maskApiKey(savedKey)}` : t('ai.apiKeyNone')}
                  </span>
                </div>

                {settings.ai.provider === 'gemini' && serverGeminiConfigured && !savedKey && (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1.5 text-[11px] text-emerald-300">
                    {t('ai.serverEnvActive')}
                  </div>
                )}

                <div className="relative flex items-center">
                  <input
                    id="ai-api-key-input"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    dir="ltr"
                    value={keyDraft}
                    onChange={e => setKeyDraft(e.target.value)}
                    placeholder={activeProviderPreset.keyPlaceholder}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 ps-3 pe-10 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:border-purple-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey(v => !v)}
                    aria-label={showKey ? t('ai.apiKeyHide') : t('ai.apiKeyShow')}
                    className="absolute end-1.5 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 cursor-pointer"
                  >
                    {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSaveKey}
                    disabled={!keyDraft.trim()}
                    className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40 cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>{t('ai.saveKey')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testing}
                    className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-purple-500/50 bg-purple-950/40 px-3 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-900/60 disabled:opacity-50 cursor-pointer"
                  >
                    {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Zap className="h-3.5 w-3.5" />}
                    <span>{testing ? t('ai.testing') : t('ai.testConnection')}</span>
                  </button>

                  {savedKey && (
                    <button
                      type="button"
                      onClick={handleClearKey}
                      className="touch-btn inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>{t('ai.clearKey')}</span>
                    </button>
                  )}

                  {Object.keys(apiKeys).length > 1 && (
                    <button
                      type="button"
                      onClick={handleClearAllKeys}
                      className="touch-chip text-[11px] text-rose-300 hover:underline ms-auto cursor-pointer"
                    >
                      {t('ai.clearAllKeys')}
                    </button>
                  )}
                </div>

                {testResult && (
                  <div
                    role="status"
                    className={`rounded-xl border p-2.5 text-[11px] flex items-start gap-2 ${
                      testResult.ok
                        ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200'
                        : 'border-rose-500/40 bg-rose-950/30 text-rose-200'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 break-words">
                      {testResult.ok
                        ? t('ai.testSuccess', {
                            provider: AI_PROVIDER_PRESETS[testResult.provider].label,
                            model: testResult.model || 'default',
                            ms: testResult.latencyMs ?? 0,
                          })
                        : t('ai.testFailed', { error: testResult.error || testResult.errorCode || 'Unknown error' })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
