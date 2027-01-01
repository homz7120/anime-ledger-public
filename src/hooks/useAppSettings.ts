import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyAppSettingsToDom,
  type AppearanceSettings,
  type AppSettings,
  createDefaultAppSettings,
  DEFAULT_APPEARANCE_SETTINGS,
  type ExperienceSettings,
  loadAppSettings,
  resetAppSettings,
  sanitizeAppSettings,
  saveAppSettings,
} from '../lib/appSettings';
import {
  type AIProviderId,
  type AIUserConfig,
  clearAllStoredAIKeys,
  clearStoredAIKey,
  loadStoredAIKeys,
  saveStoredAIKey,
  type StoredAIKeysMap,
} from '../lib/aiConfig';
import type { Language } from '../lib/i18n';
import type { UserPreferences } from '../types';

export interface SyncPreferencesBridge {
  hydrated: boolean;
  preferences: UserPreferences;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
}

export function useAppSettings(
  authUserId: string | null = null,
  syncBridge?: SyncPreferencesBridge
) {
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings(authUserId));
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [apiKeys, setApiKeys] = useState<StoredAIKeysMap>(() => loadStoredAIKeys(authUserId));
  const lastUserRef = useRef<string | null>(authUserId);
  const hydratedPrefsForUserRef = useRef<string | null>(null);
  const userTouchedRef = useRef(false);

  // Reload scoped settings and browser-only BYOK keys when account changes
  useEffect(() => {
    if (lastUserRef.current !== authUserId) {
      lastUserRef.current = authUserId;
      hydratedPrefsForUserRef.current = null;
      userTouchedRef.current = false;
      const loaded = loadAppSettings(authUserId);
      settingsRef.current = loaded;
      setSettings(loaded);
      setApiKeys(loadStoredAIKeys(authUserId));
      applyAppSettingsToDom(loaded);
    }
  }, [authUserId]);

  // One-time merge from cloud userSyncState non-secret preferences after hydration
  useEffect(() => {
    if (!syncBridge?.hydrated) return;
    const scope = authUserId || '__anon__';
    if (hydratedPrefsForUserRef.current === scope || userTouchedRef.current) return;
    hydratedPrefsForUserRef.current = scope;
    const prefs = syncBridge.preferences;
    const hasSynced =
      prefs.language === 'ar' ||
      prefs.language === 'en' ||
      Boolean(prefs.appearance) ||
      Boolean(prefs.experience) ||
      Boolean(prefs.aiConfig);
    if (!hasSynced) return;
    setSettings(prev => {
      const merged = sanitizeAppSettings({
        language: prefs.language ?? prev.language,
        appearance: { ...prev.appearance, ...(prefs.appearance || {}) },
        experience: { ...prev.experience, ...(prefs.experience || {}) },
        ai: { ...prev.ai, ...(prefs.aiConfig || {}) },
      });
      settingsRef.current = merged;
      saveAppSettings(merged, authUserId);
      return merged;
    });
  }, [authUserId, syncBridge?.hydrated, syncBridge?.preferences]);

  // Apply live CSS design tokens + lang/dir attributes on every change (zero reload)
  useEffect(() => {
    applyAppSettingsToDom(settings);
    saveAppSettings(settings, authUserId);
  }, [settings, authUserId]);

  const syncNonSecret = useCallback(
    (next: AppSettings) => {
      if (!syncBridge || !syncBridge.hydrated) return;
      syncBridge.updatePreferences({
        language: next.language,
        appearance: next.appearance,
        experience: next.experience,
        aiConfig: next.ai,
        aiProvider: next.ai.mode === 'local' ? 'local' : 'gemini',
      });
    },
    [syncBridge]
  );

  const commitSettings = useCallback(
    (updater: (prev: AppSettings) => AppSettings) => {
      userTouchedRef.current = true;
      const next = sanitizeAppSettings(updater(settingsRef.current));
      settingsRef.current = next;
      setSettings(next);
      syncNonSecret(next);
    },
    [syncNonSecret]
  );

  const setLanguage = useCallback(
    (language: Language) => {
      commitSettings(prev => ({ ...prev, language }));
    },
    [commitSettings]
  );

  const updateAppearance = useCallback(
    (patch: Partial<AppearanceSettings>) => {
      commitSettings(prev => ({
        ...prev,
        appearance: { ...prev.appearance, ...patch },
      }));
    },
    [commitSettings]
  );

  const updateExperience = useCallback(
    (patch: Partial<ExperienceSettings>) => {
      commitSettings(prev => ({
        ...prev,
        experience: { ...prev.experience, ...patch },
      }));
    },
    [commitSettings]
  );

  const updateAI = useCallback(
    (patch: Partial<AIUserConfig>) => {
      commitSettings(prev => ({
        ...prev,
        ai: { ...prev.ai, ...patch },
      }));
    },
    [commitSettings]
  );

  const resetAppearance = useCallback(() => {
    commitSettings(prev => ({
      ...prev,
      appearance: { ...DEFAULT_APPEARANCE_SETTINGS },
    }));
  }, [commitSettings]);

  const resetAllSettings = useCallback(() => {
    userTouchedRef.current = true;
    const defaults = resetAppSettings(authUserId);
    settingsRef.current = defaults;
    setSettings(defaults);
    syncNonSecret(defaults);
    return defaults;
  }, [authUserId, syncNonSecret]);

  const setApiKey = useCallback(
    (provider: AIProviderId, key: string) => {
      const next = saveStoredAIKey(provider, key, authUserId);
      setApiKeys({ ...next });
    },
    [authUserId]
  );

  const clearApiKey = useCallback(
    (provider: AIProviderId) => {
      const next = clearStoredAIKey(provider, authUserId);
      setApiKeys({ ...next });
    },
    [authUserId]
  );

  const clearAllApiKeys = useCallback(() => {
    const next = clearAllStoredAIKeys(authUserId);
    setApiKeys({ ...next });
  }, [authUserId]);

  const resetToDefaultValues = createDefaultAppSettings;

  return {
    settings,
    apiKeys,
    setLanguage,
    updateAppearance,
    updateExperience,
    updateAI,
    resetAppearance,
    resetAllSettings,
    setApiKey,
    clearApiKey,
    clearAllApiKeys,
    resetToDefaultValues,
  };
}
