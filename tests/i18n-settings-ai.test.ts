import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Server } from 'http';
import { createApp } from '../server/app';
import { sanitizeUserSyncState } from '../server/userStateStore';
import {
  applyDocumentLanguage,
  formatDuration,
  formatNumber,
  getDirection,
  getLocale,
  getLocalizedCategoryLabel,
  getLocalizedStatusLabel,
  translate,
} from '../src/lib/i18n';
import { describeSeasonInfo, formatSeasonDate, type SeasonInfo } from '../src/lib/seasons';
import { getAnimeMetadata } from '../src/data/preWatchMetadata';
import type { AnimeItem } from '../src/types';
import {
  applyAppSettingsToDom,
  buildCssVariablesForSettings,
  createDefaultAppSettings,
  getGridColumnsClass,
  resetAppSettings,
  sanitizeAppSettings,
} from '../src/lib/appSettings';
import {
  AI_PROVIDER_ORDER,
  AI_PROVIDER_PRESETS,
  getEffectiveBaseUrl,
  getEffectiveModel,
  maskApiKey,
  normalizeCustomBaseUrl,
  sanitizeAIConfig,
} from '../src/lib/aiConfig';

let server: Server;
let base = '';
let tempDir = '';

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  delete process.env.GEMINI_API_KEY;
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.SUPABASE_KEY;
  tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'i18n-settings-ai-test-'));
  process.env.LEDGER_DATA_PATH = path.join(tempDir, 'ledger.json');
  const app = await createApp();
  await new Promise<void>(resolve => {
    server = app.listen(0, () => resolve());
  });
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

afterAll(async () => {
  vi.unstubAllGlobals();
  delete process.env.LEDGER_DATA_PATH;
  await fs.rm(tempDir, { recursive: true, force: true });
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe('bilingual i18n (AR/EN)', () => {
  it('switches directions, locales, interpolation, and status/category labels', () => {
    expect(getDirection('ar')).toBe('rtl');
    expect(getDirection('en')).toBe('ltr');
    expect(getLocale('ar')).toBe('ar-SA');
    expect(getLocale('en')).toBe('en-US');

    expect(translate('ar', 'controls.worksCount', { count: 5 })).toContain('5');
    expect(translate('en', 'controls.worksCount', { count: 5 })).toBe('5 titles');
    expect(translate('en', 'settings.title')).not.toBe(translate('ar', 'settings.title'));

    expect(getLocalizedStatusLabel('done', 'en')).toBe('Completed');
    expect(getLocalizedStatusLabel('watching', 'ar')).not.toBe('Watching');
    expect(getLocalizedCategoryLabel('action', 'en')).toBe('Action');
    expect(getLocalizedCategoryLabel('cyberpunk-noir', 'en')).toBe('Cyberpunk Noir');
    expect(formatNumber(1234, 'en')).toBe('1,234');
  });

  it('applies lang, dir, and title to documentElement', () => {
    const mockRoot = { lang: '', dir: '' };
    const mockDoc = { documentElement: mockRoot, title: '' };
    vi.stubGlobal('document', mockDoc);
    try {
      applyDocumentLanguage('en');
      expect(mockRoot.lang).toBe('en');
      expect(mockRoot.dir).toBe('ltr');
      expect(mockDoc.title).toBe(translate('en', 'app.title'));

      applyDocumentLanguage('ar');
      expect(mockRoot.lang).toBe('ar');
      expect(mockRoot.dir).toBe('rtl');
      expect(mockDoc.title).toBe(translate('ar', 'app.title'));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('formats durations, season descriptions, and pre-watch metadata with zero Arabic leakage in English', () => {
    const AR_RE = /[\u0600-\u06FF]/;
    expect(formatDuration(121763, 'en')).toBe('2,029h 23m');
    expect(AR_RE.test(formatDuration(121763, 'ar'))).toBe(true);

    expect(formatSeasonDate('2026-10-03', 'en')).toBe('3 October 2026');
    const info: SeasonInfo = {
      kind: 'upcoming',
      isSelf: false,
      title: 'Season 2',
      format: 'TV',
      date: '2027-01-05',
      nextEpisode: null,
      nextAiringAt: null,
      sequelCount: 1,
      latestTitle: null,
      latestDate: null,
      anilistId: 123,
      matchedTitle: 'Test Anime',
      siteUrl: null,
      checkedAt: '2027-01-01T00:00:00Z',
    };
    const enDesc = describeSeasonInfo(info, new Date('2027-01-01T00:00:00Z'), 'en');
    expect(enDesc).toContain('5 January 2027');
    expect(AR_RE.test(enDesc)).toBe(false);

    const sampleAnime: AnimeItem = {
      id: 1,
      name: 'Vinland Saga',
      nameEn: 'Vinland Saga',
      category: 'heavy',
      status: 'watchlater',
      episodes: 24,
      watchedEps: 0,
      rating: null,
      synopsis: '',
    };
    const enMeta = getAnimeMetadata(sampleAnime, 'en');
    expect(AR_RE.test(JSON.stringify(enMeta))).toBe(false);
    expect(enMeta.demographic).toBe('Seinen');
  });

  it('emits harmonized default midnight accent, high-contrast muted text, and semantic status vars', () => {
    const tokens = buildCssVariablesForSettings(createDefaultAppSettings());
    expect(tokens.vars['--app-accent']).toBe('#6366f1');
    expect(tokens.vars['--app-text-muted']).toBe('#a5b4c8');
    expect(tokens.vars['--app-status-done']).toBe('#34b88a');
    expect(tokens.vars['--app-success']).toBe('#2a9d76');
  });
});

describe('customizable app settings & live CSS tokens', () => {
  it('sanitizes invalid hex colors and enums back to defaults', () => {
    const sanitized = sanitizeAppSettings({
      language: 'fr',
      appearance: {
        themePreset: 'not-a-theme',
        accentColor: 'javascript:alert(1)',
        bgColor: '#123456',
        surfaceColor: '#xyzxyz',
        borderColor: '#ABCDEF',
        contrast: 'ultra',
        cardDensity: 'giant',
        gridColumns: '9',
        fontScale: 'xl',
        reducedMotion: true,
        glassEffects: false,
      },
      experience: {
        hideSpoilers: true,
        showAnalyticsSection: false,
        confirmBeforeDelete: 'yes',
      },
    });

    expect(sanitized.language).toBe('ar');
    expect(sanitized.appearance.themePreset).toBe('midnight');
    expect(sanitized.appearance.accentColor).toBeNull();
    expect(sanitized.appearance.bgColor).toBe('#123456');
    expect(sanitized.appearance.surfaceColor).toBeNull();
    expect(sanitized.appearance.borderColor).toBe('#abcdef');
    expect(sanitized.appearance.contrast).toBe('normal');
    expect(sanitized.appearance.cardDensity).toBe('comfortable');
    expect(sanitized.appearance.gridColumns).toBe('auto');
    expect(sanitized.appearance.fontScale).toBe('md');
    expect(sanitized.appearance.reducedMotion).toBe(true);
    expect(sanitized.appearance.glassEffects).toBe(false);
    expect(sanitized.experience.hideSpoilers).toBe(true);
    expect(sanitized.experience.showAnalyticsSection).toBe(false);
    expect(sanitized.experience.confirmBeforeDelete).toBe(true);
  });

  it('computes light theme, custom overrides, density, font scale, and high contrast CSS variables', () => {
    const settings = sanitizeAppSettings({
      language: 'en',
      appearance: {
        themePreset: 'slate-light',
        accentColor: '#059669',
        contrast: 'high',
        cardDensity: 'spacious',
        fontScale: 'lg',
      },
    });
    const tokens = buildCssVariablesForSettings(settings);
    expect(tokens.isLight).toBe(true);
    expect(tokens.isCustomTheme).toBe(true);
    expect(tokens.vars['--app-accent']).toBe('#059669');
    expect(tokens.vars['--app-text']).toBe('#020617');
    expect(tokens.vars['--app-card-padding']).toBe('1.35rem');
    expect(tokens.vars['--app-font-scale']).toBe('110%');

    expect(getGridColumnsClass('2')).toContain('md:grid-cols-2');
    expect(getGridColumnsClass('4')).toContain('xl:grid-cols-4');
  });

  it('applies CSS tokens and resets cleanly to defaults', () => {
    const props = new Map<string, string>();
    let themeColor = '';
    const mockRoot = {
      lang: '',
      dir: '',
      dataset: {} as Record<string, string>,
      style: { setProperty: (k: string, v: string) => props.set(k, v) },
    };
    const mockDoc = {
      documentElement: mockRoot,
      title: '',
      querySelector: () => ({ setAttribute: (_k: string, v: string) => { themeColor = v; } }),
    };
    const store = new Map<string, string>();
    const mockWindow = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    };
    vi.stubGlobal('document', mockDoc);
    vi.stubGlobal('window', mockWindow);
    try {
      const custom = sanitizeAppSettings({
        language: 'en',
        appearance: { themePreset: 'abyss', glassEffects: false, reducedMotion: true },
      });
      applyAppSettingsToDom(custom);
      expect(mockRoot.dataset.themePreset).toBe('abyss');
      expect(mockRoot.dataset.glass).toBe('off');
      expect(mockRoot.dataset.reducedMotion).toBe('true');
      expect(props.get('--app-bg')).toBe('#020c1b');
      expect(themeColor).toBe('#020c1b');

      const reset = resetAppSettings('user-1');
      expect(reset).toEqual(createDefaultAppSettings());
      expect(mockRoot.lang).toBe('ar');
      expect(mockRoot.dir).toBe('rtl');
      expect(mockRoot.dataset.themePreset).toBe('midnight');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('universal AI config & URL validation', () => {
  it('defines presets for all supported providers and masks keys safely', () => {
    expect(AI_PROVIDER_ORDER).toEqual([
      'gemini',
      'openai',
      'anthropic',
      'deepseek',
      'openrouter',
      'custom',
    ]);
    for (const id of AI_PROVIDER_ORDER) {
      expect(AI_PROVIDER_PRESETS[id]).toBeDefined();
    }
    expect(maskApiKey('sk-1234567890abcdef')).toContain('••••');
    expect(maskApiKey('sk-1234567890abcdef')).not.toContain('567890');
    expect(maskApiKey('short')).toBe('•••••');
    expect(maskApiKey('')).toBe('');
  });

  it('validates custom base URLs strictly and rejects SSRF targets', () => {
    expect(normalizeCustomBaseUrl('https://api.example.com/v1/')).toBe('https://api.example.com/v1');

    const blockedUrls = [
      'http://api.example.com/v1',
      'http://localhost:11434/v1',
      'https://localhost/v1',
      'http://127.0.0.1:8080/v1',
      'https://127.0.0.1/v1',
      'https://[::1]/v1',
      'https://10.0.0.5/v1',
      'https://172.16.0.1/v1',
      'https://172.31.255.254/v1',
      'https://192.168.1.10/v1',
      'https://169.254.169.254/latest/meta-data',
      'https://metadata.google.internal/computeMetadata/v1',
      'https://[::ffff:127.0.0.1]/v1',
      'https://[::ffff:10.0.0.1]/v1',
      'https://user:pass@api.example.com/v1',
    ];
    for (const url of blockedUrls) {
      expect(normalizeCustomBaseUrl(url), `expected blocked: ${url}`).toBe('');
    }

    const cfg = sanitizeAIConfig({
      mode: 'ai',
      provider: 'custom',
      customBaseUrl: 'https://my-llm.example.com/v1/',
      customModel: 'my-model-1',
    });
    expect(getEffectiveBaseUrl(cfg)).toBe('https://my-llm.example.com/v1');
    expect(getEffectiveModel(cfg)).toBe('my-model-1');
  });
});

describe('universal AI backend proxy routes', () => {
  it('returns fallback: true when no key is configured for /api/ai/chat or /api/gemini/chat', async () => {
    const r1 = await fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'openai', prompt: 'Hello', language: 'en' }),
    });
    expect(r1.status).toBe(200);
    expect(await r1.json()).toMatchObject({ fallback: true });

    const r2 = await fetch(`${base}/api/gemini/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'مرحباً' }),
    });
    expect(r2.status).toBe(200);
    expect(await r2.json()).toMatchObject({ fallback: true });
  });

  it('forwards x-ai-api-key to OpenAI-compatible provider and executes tool calls', async () => {
    const originalFetch = globalThis.fetch;
    const seenAuthHeaders: string[] = [];
    let openaiCalls = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      if (urlStr.startsWith('https://api.openai.com/')) {
        openaiCalls += 1;
        const headers = new Headers(init?.headers);
        seenAuthHeaders.push(headers.get('authorization') || '');
        if (openaiCalls === 1) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    content: null,
                    tool_calls: [
                      {
                        id: 'call_1',
                        type: 'function',
                        function: {
                          name: 'update_progress',
                          arguments: JSON.stringify({ titleQuery: 'One Piece', episodeNum: 42 }),
                        },
                      },
                    ],
                  },
                },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'Updated your progress!',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    });

    try {
      const res = await originalFetch(`${base}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ai-api-key': 'sk-test-openai-secret-9999',
        },
        body: JSON.stringify({
          provider: 'openai',
          model: 'gpt-4o-mini',
          prompt: 'I reached episode 42 in One Piece',
          language: 'en',
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(openaiCalls).toBe(2);
      expect(seenAuthHeaders[0]).toBe('Bearer sk-test-openai-secret-9999');
      expect(data.text).toBe('Updated your progress!');
      expect(data.action).toEqual({
        type: 'update_progress',
        payload: { titleQuery: 'One Piece', episodeNum: 42, newStatus: null },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('forwards x-ai-api-key to Anthropic with x-api-key and anthropic-version headers', async () => {
    const originalFetch = globalThis.fetch;
    let capturedKey = '';
    let capturedVersion = '';
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      if (urlStr.startsWith('https://api.anthropic.com/')) {
        const headers = new Headers(init?.headers);
        capturedKey = headers.get('x-api-key') || '';
        capturedVersion = headers.get('anthropic-version') || '';
        return new Response(
          JSON.stringify({
            content: [{ type: 'text', text: 'Hello from Claude!' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    });

    try {
      const res = await originalFetch(`${base}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ai-api-key': 'sk-ant-secret-1234',
        },
        body: JSON.stringify({
          provider: 'anthropic',
          prompt: 'Say hi',
          language: 'en',
        }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(capturedKey).toBe('sk-ant-secret-1234');
      expect(capturedVersion).toBe('2023-06-01');
      expect(data.text).toBe('Hello from Claude!');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('blocks SSRF custom base URLs with HTTP 400 on chat and test endpoints', async () => {
    const blockedUrls = [
      'https://169.254.169.254/latest/meta-data',
      'https://localhost/v1',
      'https://127.0.0.1/v1',
      'https://[::1]/v1',
      'https://10.0.0.5/v1',
      'https://172.16.0.1/v1',
      'https://192.168.1.1/v1',
      'http://api.example.com/v1',
    ];
    for (const url of blockedUrls) {
      const chatRes = await fetch(`${base}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ai-api-key': 'sk-custom-test',
        },
        body: JSON.stringify({
          provider: 'custom',
          baseUrl: url,
          model: 'custom-model',
          prompt: 'ping',
        }),
      });
      expect(chatRes.status, `chat expected 400 for ${url}`).toBe(400);
      expect((await chatRes.json()).errorCode).toBe('INVALID_BASE_URL');

      const testRes = await fetch(`${base}/api/ai/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-ai-api-key': 'sk-custom-test',
        },
        body: JSON.stringify({
          provider: 'custom',
          baseUrl: url,
          model: 'custom-model',
        }),
      });
      expect(testRes.status, `test expected 400 for ${url}`).toBe(400);
      expect((await testRes.json()).errorCode).toBe('INVALID_BASE_URL');
    }
  });

  it('ignores request-body apiKey when x-ai-api-key header is absent', async () => {
    const res = await fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'openai',
        apiKey: 'sk-body-only-should-be-ignored',
        prompt: 'hi',
      }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ fallback: true });
  });

  it('supports /api/ai/test success and redacts API keys on 401 failure', async () => {
    const originalFetch = globalThis.fetch;
    const secret = 'sk-super-secret-value-7777';
    let mode: 'ok' | 'unauthorized' = 'ok';

    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr = String(input);
      if (urlStr.startsWith('https://api.deepseek.com/')) {
        if (mode === 'unauthorized') {
          return new Response(`Invalid API key: ${secret}`, { status: 401 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return originalFetch(input, init);
    });

    try {
      const okRes = await originalFetch(`${base}/api/ai/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ai-api-key': secret },
        body: JSON.stringify({ provider: 'deepseek', model: 'deepseek-chat', language: 'en' }),
      });
      expect(okRes.status).toBe(200);
      const okData = await okRes.json();
      expect(okData.ok).toBe(true);
      expect(okData.provider).toBe('deepseek');

      mode = 'unauthorized';
      const errRes = await originalFetch(`${base}/api/ai/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-ai-api-key': secret },
        body: JSON.stringify({ provider: 'deepseek', model: 'deepseek-chat', language: 'en' }),
      });
      expect(errRes.status).toBe(401);
      const errRaw = await errRes.text();
      expect(errRaw).not.toContain(secret);
      expect(errRaw).toContain('[REDACTED]');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('sanitizeUserSyncState strips BYOK secrets while preserving safe prefs', () => {
  it('never persists api keys inside UserSyncState preferences', () => {
    const sanitized = sanitizeUserSyncState({
      preferences: {
        language: 'en',
        appearance: {
          themePreset: 'emerald-night',
          accentColor: '#059669',
          contrast: 'high',
          cardDensity: 'compact',
          gridColumns: '3',
          fontScale: 'lg',
          reducedMotion: true,
          glassEffects: false,
          bgColor: null,
          surfaceColor: null,
          borderColor: null,
        },
        experience: {
          showGlobalRatings: false,
          showPersonalRatings: true,
          showGenrePills: true,
          hideSpoilers: true,
          blurSecretTitles: true,
          showAnalyticsSection: false,
          showPeakSection: true,
          confirmBeforeDelete: true,
        },
        aiConfig: {
          mode: 'ai',
          provider: 'openrouter',
          model: 'google/gemini-2.5-flash',
          customBaseUrl: '',
          customModel: '',
          apiKey: 'sk-should-be-dropped',
          openaiApiKey: 'sk-should-be-dropped',
          anthropicApiKey: 'sk-ant-should-be-dropped',
          customApiKey: 'sk-should-be-dropped',
        },
        openaiApiKey: 'sk-should-be-dropped',
        anthropicApiKey: 'sk-ant-should-be-dropped',
        customApiKey: 'sk-should-be-dropped',
      } as unknown as Record<string, unknown>,
    });

    const prefsRaw = JSON.stringify(sanitized.preferences);
    expect(prefsRaw).not.toContain('should-be-dropped');
    expect(sanitized.preferences.language).toBe('en');
    expect(sanitized.preferences.appearance?.themePreset).toBe('emerald-night');
    expect(sanitized.preferences.experience?.hideSpoilers).toBe(true);
    expect(sanitized.preferences.aiConfig).toEqual({
      mode: 'ai',
      provider: 'openrouter',
      model: 'google/gemini-2.5-flash',
      customBaseUrl: '',
      customModel: '',
    });
  });
});
