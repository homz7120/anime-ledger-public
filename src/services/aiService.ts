import { AnimeItem } from '../types';
import { describeSeasonInfo } from '../lib/seasons';
import {
  AI_PROVIDER_PRESETS,
  type AIProviderId,
  type AIUserConfig,
  getEffectiveBaseUrl,
  getEffectiveModel,
} from '../lib/aiConfig';
import type { Language } from '../lib/i18n';

export interface AIResponse {
  text: string;
  /** true when AI is unavailable/unconfigured and local assistant fallback should handle the prompt */
  fallback?: boolean;
  errorCode?: string;
  errorReason?: string;
  provider?: AIProviderId;
  modelUsed?: string;
  action?: {
    type:
      | 'add_anime'
      | 'add_multiple_anime'
      | 'update_progress'
      | 'move_category'
      | 'delete_anime'
      | 'export_data';
    payload: any;
  };
}

export interface ChatHistoryItem {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export interface AITestConnectionResult {
  ok: boolean;
  provider: AIProviderId;
  model: string;
  latencyMs?: number;
  replyPreview?: string;
  status?: number;
  errorCode?: string;
  error?: string;
}

export async function askAI(
  prompt: string,
  animeList: AnimeItem[],
  history: ChatHistoryItem[] = [],
  options: {
    aiConfig?: Partial<AIUserConfig>;
    provider?: AIProviderId;
    model?: string;
    baseUrl?: string;
    apiKey?: string;
    language?: Language;
  } = {}
): Promise<AIResponse> {
  const provider: AIProviderId = options.provider || options.aiConfig?.provider || 'gemini';
  const preset = AI_PROVIDER_PRESETS[provider];
  const mergedConfig: AIUserConfig = {
    mode: options.aiConfig?.mode || 'ai',
    provider,
    model: options.model ?? options.aiConfig?.model ?? preset.defaultModel,
    customBaseUrl: options.baseUrl ?? options.aiConfig?.customBaseUrl ?? '',
    customModel: options.model ?? options.aiConfig?.customModel ?? '',
  };
  const model = getEffectiveModel(mergedConfig);
  const baseUrl = provider === 'custom' ? getEffectiveBaseUrl(mergedConfig) : undefined;
  const language: Language = options.language === 'en' ? 'en' : 'ar';

  try {
    const lightweightList = animeList.map(a => ({
      id: a.id,
      name: a.name,
      nameEn: a.nameEn || '',
      status: a.status || 'watchlater',
      watchedEps: a.watchedEps || 0,
      episodes: a.episodes > 0 ? a.episodes : 0,
      rating: a.rating ?? null,
      category: a.category || 'misc',
      season: a.seasonInfo ? describeSeasonInfo(a.seasonInfo) : undefined,
    }));

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const trimmedKey = options.apiKey?.trim();
    if (trimmedKey) {
      headers['x-ai-api-key'] = trimmedKey;
    }

    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prompt,
        animeList: lightweightList,
        history,
        provider,
        model: model || undefined,
        baseUrl: baseUrl || undefined,
        language,
      }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        text:
          language === 'en'
            ? 'The AI server is temporarily restarting or unavailable. Please try again shortly.'
            : 'عذراً، يواجه خادم المساعد الذكي إعادة تشغيل أو تأخير مؤقت. يرجى إعادة المحاولة بعد ثوانٍ قليلة.',
        fallback: true,
      };
    }

    const data = await response.json();
    if (!response.ok) {
      return {
        text:
          data.error ||
          (language === 'en'
            ? `Connection failed with ${preset.label}`
            : `فشل الاتصال مع ${preset.label}`),
        fallback: true,
        errorCode: data.errorCode,
        errorReason: data.error || data.details || `HTTP ${response.status}`,
      };
    }

    return data as AIResponse;
  } catch (err: any) {
    return {
      text:
        language === 'en'
          ? `Unable to reach ${preset.label} via proxy. Please check your connection and settings.`
          : `عذراً، حدث خطأ أثناء الاتصال بمزوّد ${preset.label}. يرجى التأكد من المفتاح والإعدادات.`,
      fallback: true,
      errorReason: err?.message || `Unable to reach ${preset.label}`,
    };
  }
}

export async function testAIConnection(params: {
  provider: AIProviderId;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  language?: Language;
}): Promise<AITestConnectionResult> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const trimmedKey = params.apiKey?.trim();
  if (trimmedKey) {
    headers['x-ai-api-key'] = trimmedKey;
  }

  try {
    const res = await fetch('/api/ai/test', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        provider: params.provider,
        model: params.model?.trim() || undefined,
        baseUrl: params.baseUrl?.trim() || undefined,
        language: params.language === 'en' ? 'en' : 'ar',
      }),
    });
    const data = await res.json().catch(() => null);
    if (data && typeof data === 'object' && typeof data.ok === 'boolean') {
      return data as AITestConnectionResult;
    }
    return {
      ok: false,
      provider: params.provider,
      model: params.model || '',
      status: res.status,
      error: `HTTP ${res.status}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      provider: params.provider,
      model: params.model || '',
      error: err?.message || 'Network error',
    };
  }
}
