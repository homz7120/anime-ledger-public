/**
 * Universal AI Provider catalog, validation, and browser-only BYOK key manager.
 * API keys are stored strictly in browser localStorage (scoped per account) and
 * forwarded per-request via `x-ai-api-key` header. They are never synced or logged server-side.
 */

export type AIProviderId =
  | 'gemini'
  | 'openai'
  | 'anthropic'
  | 'deepseek'
  | 'openrouter'
  | 'custom';

export type AIEngineMode = 'ai' | 'local';

export type AIProtocol = 'gemini' | 'openai-compatible' | 'anthropic';

export interface AIUserConfig {
  mode: AIEngineMode;
  provider: AIProviderId;
  model: string;
  customBaseUrl: string;
  customModel: string;
}

export interface AIProviderPreset {
  id: AIProviderId;
  label: string;
  protocol: AIProtocol;
  defaultBaseUrl: string;
  defaultModel: string;
  suggestedModels: string[];
  keyPlaceholder: string;
  supportsServerEnvKey?: boolean;
}

export const AI_PROVIDER_ORDER: readonly AIProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'deepseek',
  'openrouter',
  'custom',
];

export const AI_PROVIDER_PRESETS: Record<AIProviderId, AIProviderPreset> = {
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    protocol: 'gemini',
    defaultBaseUrl: '',
    defaultModel: 'gemini-2.5-flash',
    suggestedModels: [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
      'gemini-3.5-flash-lite',
    ],
    keyPlaceholder: 'AIza... / AQ....',
    supportsServerEnvKey: true,
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
    keyPlaceholder: 'sk-...',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    protocol: 'anthropic',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-20250514',
    suggestedModels: [
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet-latest',
      'claude-3-5-haiku-latest',
    ],
    keyPlaceholder: 'sk-ant-...',
  },
  deepseek: {
    id: 'deepseek',
    label: 'DeepSeek',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'deepseek-reasoner'],
    keyPlaceholder: 'sk-...',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    protocol: 'openai-compatible',
    defaultBaseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    suggestedModels: [
      'google/gemini-2.5-flash',
      'anthropic/claude-3.5-sonnet',
      'openai/gpt-4o-mini',
      'deepseek/deepseek-chat-v3-0324',
    ],
    keyPlaceholder: 'sk-or-v1-...',
  },
  custom: {
    id: 'custom',
    label: 'Custom (OpenAI-Compatible)',
    protocol: 'openai-compatible',
    defaultBaseUrl: '',
    defaultModel: '',
    suggestedModels: [],
    keyPlaceholder: 'sk-...',
  },
};

export const DEFAULT_AI_CONFIG: AIUserConfig = {
  mode: 'ai',
  provider: 'gemini',
  model: AI_PROVIDER_PRESETS.gemini.defaultModel,
  customBaseUrl: '',
  customModel: '',
};

const VALID_PROVIDER_SET = new Set<string>(AI_PROVIDER_ORDER);

/**
 * Rejects loopback, link-local, private, reserved, internal, and single-label hosts
 * so custom AI endpoints in the public edition can never target internal services (SSRF).
 */
export function isBlockedPublicHost(hostname: string): boolean {
  const host = hostname.toLowerCase().trim().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata' ||
    host === 'metadata.google.internal' ||
    host === 'ip6-localhost' ||
    host === 'ip6-loopback'
  ) {
    return true;
  }

  // Block IPv6 loopback, unspecified, ULA (fc00::/7), link-local (fe80::/10), multicast (ff00::/8), and all IPv4-mapped (::ffff:)
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host === '0:0:0:0:0:0:0:0' ||
      host === '0:0:0:0:0:0:0:1' ||
      /^f[cd][0-9a-f]{0,2}:/i.test(host) ||
      /^fe[89ab][0-9a-f]:/i.test(host) ||
      /^ff[0-9a-f]{0,2}:/i.test(host) ||
      /^::ffff:/i.test(host)
    ) {
      return true;
    }
    return false;
  }

  // Block single-label internal hostnames (e.g. "redis", "postgres", "host")
  if (!host.includes('.')) return true;

  // Block private, loopback, link-local, CGNAT, and reserved IPv4 literals
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) return true;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10
    if (a === 127) return true; // 127.0.0.0/8
    if (a === 169 && b === 254) return true; // 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
    if (a >= 224) return true; // multicast/reserved 224.0.0.0/4+
  }

  return false;
}

/**
 * Validates and normalizes a user-supplied OpenAI-compatible base URL for public hosting.
 * Strictly requires https:// and blocks localhost, loopback, private, reserved, and internal hosts.
 */
export function normalizeCustomBaseUrl(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'https:') return '';
  if (parsed.username || parsed.password) return '';
  if (isBlockedPublicHost(parsed.hostname)) return '';
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.origin}${cleanPath}`;
}

export function sanitizeAIConfig(raw: unknown): AIUserConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_AI_CONFIG };
  }
  const src = raw as Record<string, unknown>;
  const mode: AIEngineMode = src.mode === 'local' ? 'local' : 'ai';
  const provider: AIProviderId =
    typeof src.provider === 'string' && VALID_PROVIDER_SET.has(src.provider)
      ? (src.provider as AIProviderId)
      : 'gemini';
  const preset = AI_PROVIDER_PRESETS[provider];
  const rawModel = typeof src.model === 'string' ? src.model.trim().slice(0, 120) : '';
  const customBaseUrl =
    typeof src.customBaseUrl === 'string' ? normalizeCustomBaseUrl(src.customBaseUrl).slice(0, 300) : '';
  const customModel = typeof src.customModel === 'string' ? src.customModel.trim().slice(0, 120) : '';
  return {
    mode,
    provider,
    model: rawModel || preset.defaultModel,
    customBaseUrl,
    customModel,
  };
}

export function getEffectiveModel(config: AIUserConfig): string {
  if (config.provider === 'custom') {
    return (config.customModel || config.model || '').trim();
  }
  const preset = AI_PROVIDER_PRESETS[config.provider];
  return (config.model || preset.defaultModel).trim();
}

export function getEffectiveBaseUrl(config: AIUserConfig): string {
  if (config.provider === 'custom') {
    return normalizeCustomBaseUrl(config.customBaseUrl);
  }
  return AI_PROVIDER_PRESETS[config.provider].defaultBaseUrl;
}

export function maskApiKey(key: string): string {
  const trimmed = String(key || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '•'.repeat(trimmed.length);
  return `${trimmed.slice(0, 3)}••••••${trimmed.slice(-4)}`;
}

export const AI_KEYS_STORAGE_PREFIX = 'anime_dashboard_ai_keys_v2';
const LEGACY_GEMINI_KEY_PREFIX = 'anime-dashboard-gemini-key-v1';

function getStorageKey(authUserId?: string | null): string {
  return authUserId ? `${AI_KEYS_STORAGE_PREFIX}:${authUserId}` : AI_KEYS_STORAGE_PREFIX;
}

function getLegacyGeminiStorageKey(authUserId?: string | null): string {
  return authUserId ? `${LEGACY_GEMINI_KEY_PREFIX}:${authUserId}` : LEGACY_GEMINI_KEY_PREFIX;
}

export type StoredAIKeysMap = Partial<Record<AIProviderId, string>>;

export function loadStoredAIKeys(authUserId?: string | null): StoredAIKeysMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(authUserId));
    const parsed: Record<string, unknown> = raw ? JSON.parse(raw) : {};
    const out: StoredAIKeysMap = {};
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const id of AI_PROVIDER_ORDER) {
        const val = parsed[id];
        if (typeof val === 'string' && val.trim()) {
          out[id] = val.trim();
        }
      }
    }
    // Auto-migrate legacy Gemini-only key if present and v2 Gemini slot is empty
    if (!out.gemini) {
      const legacy =
        window.localStorage.getItem(getLegacyGeminiStorageKey(authUserId)) ||
        (!authUserId ? window.sessionStorage.getItem(LEGACY_GEMINI_KEY_PREFIX) : null) ||
        '';
      if (legacy.trim()) {
        out.gemini = legacy.trim();
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveStoredAIKey(
  provider: AIProviderId,
  key: string,
  authUserId?: string | null
): StoredAIKeysMap {
  const trimmed = String(key || '').trim();
  const next = loadStoredAIKeys(authUserId);
  if (trimmed) {
    next[provider] = trimmed;
  } else {
    delete next[provider];
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(getStorageKey(authUserId), JSON.stringify(next));
      // Keep legacy Gemini slot clean/consistent on explicit update
      if (provider === 'gemini') {
        if (trimmed) {
          window.localStorage.setItem(getLegacyGeminiStorageKey(authUserId), trimmed);
        } else {
          window.localStorage.removeItem(getLegacyGeminiStorageKey(authUserId));
          if (!authUserId) {
            window.sessionStorage.removeItem(LEGACY_GEMINI_KEY_PREFIX);
          }
        }
      }
    } catch {
      // Storage unavailable
    }
  }
  return next;
}

export function clearStoredAIKey(
  provider: AIProviderId,
  authUserId?: string | null
): StoredAIKeysMap {
  return saveStoredAIKey(provider, '', authUserId);
}

export function clearAllStoredAIKeys(authUserId?: string | null): StoredAIKeysMap {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(getStorageKey(authUserId));
      window.localStorage.removeItem(getLegacyGeminiStorageKey(authUserId));
      if (!authUserId) {
        window.sessionStorage.removeItem(LEGACY_GEMINI_KEY_PREFIX);
      }
    } catch {
      // Storage unavailable
    }
  }
  return {};
}
