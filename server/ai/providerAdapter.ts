/**
 * Provider-agnostic AI adapter supporting:
 * - Google Gemini (via @google/genai, supporting AQ. Vertex fallback + Google Search grounding)
 * - OpenAI-compatible Chat Completions (OpenAI, DeepSeek, OpenRouter, Custom endpoints)
 * - Anthropic Messages API (Claude)
 *
 * Security invariants:
 * - User API keys are forwarded per request only; never stored or logged.
 * - All error messages pass through redactSecret().
 * - Custom endpoints are validated against SSRF / cloud metadata hosts.
 */
import { ALL_DECLARATIONS } from '../gemini/declarations';
import { callGeminiWithRetry, createGeminiClient, isTransientError } from '../gemini/client';
import { type AnimeItemSummary, buildSystemInstruction } from '../gemini/systemPrompt';
import { fetchJikanAnime } from '../jikan';
import {
  inferCategoryFromGenres,
  isAssignableCategory,
  parseCategory,
} from '../../src/lib/categories';
import {
  AI_PROVIDER_PRESETS,
  type AIProviderId,
  isBlockedPublicHost,
  normalizeCustomBaseUrl,
} from '../../src/lib/aiConfig';

export interface ChatTurn {
  role: 'user' | 'model' | 'assistant';
  parts?: Array<{ text?: string }>;
  content?: string;
}

export interface AIChatRequest {
  provider: AIProviderId;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  language?: 'ar' | 'en';
  prompt: string;
  history: ChatTurn[];
  animeList: AnimeItemSummary[];
}

export interface AIChatResult {
  text: string;
  fallback?: boolean;
  errorCode?: string;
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
    payload: Record<string, unknown>;
  };
}

export interface AITestRequest {
  provider: AIProviderId;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  language?: 'ar' | 'en';
}

export interface AITestResult {
  ok: boolean;
  provider: AIProviderId;
  model: string;
  latencyMs?: number;
  replyPreview?: string;
  status?: number;
  errorCode?: string;
  error?: string;
}

interface ToolCallParsed {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

const VALID_PROVIDERS = new Set<string>(Object.keys(AI_PROVIDER_PRESETS));

export function resolveProviderId(raw: unknown): AIProviderId {
  if (typeof raw === 'string' && VALID_PROVIDERS.has(raw)) {
    return raw as AIProviderId;
  }
  return 'gemini';
}

export function redactSecret(text: string, secret?: string): string {
  let out = String(text || '');
  const trimmed = typeof secret === 'string' ? secret.trim() : '';
  if (trimmed.length >= 6) {
    out = out.split(trimmed).join('[REDACTED]');
  }
  out = out.replace(/sk-(?:ant-|or-v1-|proj-)?[A-Za-z0-9_-]{12,}/g, '[REDACTED]');
  out = out.replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]');
  out = out.replace(/AQ\.[0-9A-Za-z_.-]{16,}/g, '[REDACTED]');
  return out;
}

export function validateEndpointUrl(rawUrl: string): string {
  const normalized = normalizeCustomBaseUrl(rawUrl);
  let valid = Boolean(normalized);
  if (valid) {
    try {
      const parsed = new URL(normalized);
      valid = parsed.protocol === 'https:' && !isBlockedPublicHost(parsed.hostname);
    } catch {
      valid = false;
    }
  }
  if (!valid) {
    const err = new Error(
      'Invalid custom base URL. Only public https:// endpoints are allowed (localhost, private/internal IPs, and non-HTTPS URLs are blocked).'
    ) as Error & { status?: number; errorCode?: string };
    err.status = 400;
    err.errorCode = 'INVALID_BASE_URL';
    throw err;
  }
  return normalized;
}

const OPENAI_TOOLS = [
  {
    type: 'function' as const,
    function: {
      name: 'add_anime',
      description: 'Add a single anime title to the user ledger.',
      parameters: {
        type: 'object',
        properties: {
          rawTitle: { type: 'string', description: 'Anime title in Arabic, English, or Romaji' },
          status: { type: 'string', description: 'watching, done, or watchlater' },
          category: { type: 'string', description: 'Genre slug (action, romance, mystery, etc.)' },
        },
        required: ['rawTitle'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'add_multiple_anime',
      description: 'Add multiple anime titles to the ledger in one batch.',
      parameters: {
        type: 'object',
        properties: {
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                rawTitle: { type: 'string' },
                status: { type: 'string' },
                category: { type: 'string' },
              },
              required: ['rawTitle'],
            },
          },
        },
        required: ['items'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'update_progress',
      description: 'Update watched episode count or status for an existing anime.',
      parameters: {
        type: 'object',
        properties: {
          titleQuery: { type: 'string' },
          episodeNum: { type: 'number' },
          newStatus: { type: 'string' },
        },
        required: ['titleQuery'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'move_category',
      description: 'Move/recategorize an existing anime to another category slug.',
      parameters: {
        type: 'object',
        properties: {
          titleQuery: { type: 'string' },
          targetCategory: { type: 'string' },
        },
        required: ['titleQuery', 'targetCategory'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'delete_anime',
      description: 'Delete an anime title from the ledger.',
      parameters: {
        type: 'object',
        properties: {
          titleQuery: { type: 'string' },
        },
        required: ['titleQuery'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'export_data',
      description: 'Export the full anime ledger as an offline HTML file.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string' },
        },
      },
    },
  },
];

const ANTHROPIC_TOOLS = OPENAI_TOOLS.map(t => ({
  name: t.function.name,
  description: t.function.description,
  input_schema: t.function.parameters,
}));

function resolveCategoryForAddedAnime(
  rawTitle: string,
  requestedCategory: string | undefined,
  fetchedData: Awaited<ReturnType<typeof fetchJikanAnime>>
): string {
  const parsedArg = requestedCategory ? parseCategory(requestedCategory, '' as any) : '';
  if (parsedArg === 'classic' || parsedArg === 'heavy' || parsedArg === 'secret') {
    return parsedArg;
  }
  const fetchedMeta = fetchedData as (Awaited<ReturnType<typeof fetchJikanAnime>> & {
    genres?: string[];
    tags?: Array<{ name: string; rank?: number }>;
  }) | null;
  if (fetchedMeta?.genres?.length) {
    return inferCategoryFromGenres(fetchedMeta.genres, {
      title: `${rawTitle} ${fetchedMeta.nameEn || ''}`,
      synopsis: fetchedMeta.synopsis,
      year: fetchedMeta.year,
      tags: fetchedMeta.tags ?? null,
      fallback: isAssignableCategory(parsedArg) ? parsedArg : 'misc',
    });
  }
  if (isAssignableCategory(parsedArg)) {
    return parsedArg;
  }
  return inferCategoryFromGenres([], {
    title: `${rawTitle} ${fetchedData?.nameEn || ''}`,
    synopsis: fetchedData?.synopsis,
    fallback: 'misc',
  });
}

async function resolveToolCallAction(
  call: ToolCallParsed,
  lang: 'ar' | 'en'
): Promise<{
  functionResult: Record<string, unknown>;
  action: NonNullable<AIChatResult['action']>;
  fallbackText: string;
} | null> {
  const isEn = lang === 'en';
  if (call.name === 'delete_anime') {
    const titleQuery = String(call.args.titleQuery || '').trim();
    if (!titleQuery) return null;
    return {
      functionResult: { success: true, titleQuery },
      action: { type: 'delete_anime', payload: { titleQuery } },
      fallbackText: isEn
        ? `🗑️ Removed **${titleQuery}** from your ledger.`
        : `🗑️ تم بنجاح حذف وإزالة أنمي **${titleQuery}** من السجل!`,
    };
  }

  if (call.name === 'export_data') {
    return {
      functionResult: { success: true },
      action: { type: 'export_data', payload: {} },
      fallbackText: isEn
        ? '💾 Preparing your offline HTML ledger backup for download!'
        : '💾 جاري تجهيز ملف السجل الشامل (HTML) وتحميله أوفلاين على جهازك مباشرة!',
    };
  }

  if (call.name === 'move_category') {
    const titleQuery = String(call.args.titleQuery || '').trim();
    const targetCategory = String(call.args.targetCategory || '').trim();
    if (!titleQuery || !targetCategory) return null;
    return {
      functionResult: { success: true, titleQuery, targetCategory },
      action: { type: 'move_category', payload: { titleQuery, targetCategory } },
      fallbackText: isEn
        ? `📌 Moved **${titleQuery}** to **${targetCategory}**.`
        : `📌 تم تحديد تصنيف **${titleQuery}** ونقله إلى قائمة **${targetCategory}** بنجاح!`,
    };
  }

  if (call.name === 'add_multiple_anime') {
    const rawItems = (Array.isArray(call.args.items) ? call.args.items : []).slice(0, 25) as Array<{
      rawTitle?: string;
      status?: string;
      category?: string;
    }>;
    const validRaw = rawItems.filter(it => typeof it?.rawTitle === 'string' && it.rawTitle.trim());
    const enrichedItems: Array<{
      rawTitle: string;
      status: string;
      category: string;
      fetchedData: Awaited<ReturnType<typeof fetchJikanAnime>>;
    }> = [];
    for (let i = 0; i < validRaw.length; i += 4) {
      const chunk = validRaw.slice(i, i + 4);
      const batch = await Promise.all(
        chunk.map(async it => {
          const title = it.rawTitle!.trim();
          const fetchedData = await fetchJikanAnime(title);
          return {
            rawTitle: title,
            status: it.status || 'watchlater',
            category: resolveCategoryForAddedAnime(title, it.category, fetchedData),
            fetchedData,
          };
        })
      );
      enrichedItems.push(...batch);
    }
    return {
      functionResult: {
        success: true,
        count: enrichedItems.length,
        addedItems: enrichedItems.map(e => ({
          title: e.rawTitle,
          englishTitle: e.fetchedData?.nameEn || e.rawTitle,
          category: e.category,
          status: e.status,
          score: e.fetchedData?.rating,
          episodes: e.fetchedData?.episodes ?? 0,
        })),
      },
      action: { type: 'add_multiple_anime', payload: { items: enrichedItems } },
      fallbackText: isEn
        ? `🎉 Added ${enrichedItems.length} anime titles to your ledger!`
        : `🎉 تمت إضافة ${enrichedItems.length} أنميات بنجاح ووضعها في المشاهدة لاحقاً مع تصنيفاتها المناسبة!`,
    };
  }

  if (call.name === 'add_anime') {
    const rawTitle = String(call.args.rawTitle || '').trim();
    if (!rawTitle) return null;
    const status = String(call.args.status || 'watchlater');
    const fetchedData = await fetchJikanAnime(rawTitle);
    const category = resolveCategoryForAddedAnime(
      rawTitle,
      typeof call.args.category === 'string' ? call.args.category : undefined,
      fetchedData
    );
    return {
      functionResult: { success: true, animeDetails: fetchedData || { nameEn: rawTitle } },
      action: { type: 'add_anime', payload: { rawTitle, status, category, fetchedData } },
      fallbackText: isEn
        ? `✅ Added **${fetchedData?.nameEn || rawTitle}** to your ledger!`
        : `✅ تم التعرف على **${fetchedData?.nameEn || rawTitle}** وإضافته بنجاح!`,
    };
  }

  if (call.name === 'update_progress') {
    const titleQuery = String(call.args.titleQuery || '').trim();
    if (!titleQuery) return null;
    const episodeNum = call.args.episodeNum != null ? Number(call.args.episodeNum) : null;
    const newStatus = typeof call.args.newStatus === 'string' ? call.args.newStatus : null;
    return {
      functionResult: { success: true, titleQuery, episodeNum, newStatus },
      action: {
        type: 'update_progress',
        payload: {
          titleQuery,
          episodeNum: episodeNum != null && Number.isFinite(episodeNum) ? episodeNum : null,
          newStatus,
        },
      },
      fallbackText: isEn
        ? `📝 Updated progress for **${titleQuery}**.`
        : `📝 تم تحديث تقدمك في **${titleQuery}** بنجاح!`,
    };
  }

  return null;
}

function extractHistoryMessages(history: ChatTurn[]): Array<{ role: 'user' | 'assistant'; text: string }> {
  const out: Array<{ role: 'user' | 'assistant'; text: string }> = [];
  if (!Array.isArray(history)) return out;
  for (const item of history.slice(-30)) {
    if (!item || typeof item !== 'object') continue;
    const role: 'user' | 'assistant' = item.role === 'user' ? 'user' : 'assistant';
    const text = Array.isArray(item.parts)
      ? item.parts.map(p => String(p?.text || '')).join('')
      : typeof item.content === 'string'
        ? item.content
        : '';
    if (text.trim()) {
      out.push({ role, text });
    }
  }
  return out;
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; ok: boolean; data: any; rawText: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    const rawText = await res.text();
    let data: any = null;
    try {
      data = rawText ? JSON.parse(rawText) : null;
    } catch {
      data = null;
    }
    return { status: res.status, ok: res.ok, data, rawText };
  } finally {
    clearTimeout(timer);
  }
}

function resolveUpstreamError(status: number, data: any, rawText: string, apiKey?: string): Error & { status?: number; errorCode?: string } {
  const upstreamMsg =
    data?.error?.message ||
    (typeof data?.error === 'string' ? data.error : '') ||
    data?.message ||
    rawText.slice(0, 300) ||
    `HTTP ${status}`;
  const cleanMsg = redactSecret(String(upstreamMsg), apiKey).slice(0, 350);
  const err = new Error(cleanMsg) as Error & { status?: number; errorCode?: string };
  err.status = status;
  if (status === 401 || status === 403 || /invalid.*api.*key|unauthorized|authentication|permission/i.test(cleanMsg)) {
    err.errorCode = 'INVALID_KEY';
  } else if (status === 429) {
    err.errorCode = 'RATE_LIMITED';
  } else if (status === 404) {
    err.errorCode = 'MODEL_OR_ENDPOINT_NOT_FOUND';
  } else {
    err.errorCode = 'UPSTREAM_ERROR';
  }
  return err;
}

async function runGeminiChat(
  req: AIChatRequest,
  apiKey: string,
  systemInstruction: string
): Promise<AIChatResult> {
  const lang = req.language === 'en' ? 'en' : 'ar';
  const turns = extractHistoryMessages(req.history);
  const formattedContents: any[] = turns.map(t => ({
    role: t.role === 'user' ? 'user' : 'model',
    parts: [{ text: t.text }],
  }));
  formattedContents.push({ role: 'user', parts: [{ text: req.prompt }] });

  let ai = createGeminiClient(apiKey);
  const preferredModel = req.model?.trim() || undefined;

  const invoke = async (client: ReturnType<typeof createGeminiClient>) => {
    try {
      return await callGeminiWithRetry(client, {
        preferredModel,
        contents: formattedContents,
        config: {
          systemInstruction,
          tools: [{ googleSearch: {} }, { functionDeclarations: ALL_DECLARATIONS }],
        },
      });
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (msg.includes('INVALID_ARGUMENT') || msg.includes('400') || msg.includes('Tool')) {
        return await callGeminiWithRetry(client, {
          preferredModel,
          contents: formattedContents,
          config: {
            systemInstruction,
            tools: [{ functionDeclarations: ALL_DECLARATIONS }],
          },
        });
      }
      throw err;
    }
  };

  let callResult;
  try {
    callResult = await invoke(ai);
  } catch (err: any) {
    const msg = err?.message || String(err);
    const isSurfaceMismatch =
      apiKey.startsWith('AQ.') &&
      /API_KEY_SERVICE_BLOCKED|ACCESS_TOKEN_TYPE_UNSUPPORTED|PERMISSION_DENIED|UNAUTHENTICATED|401|403/i.test(msg);
    if (isSurfaceMismatch) {
      ai = createGeminiClient(apiKey, true);
      callResult = await invoke(ai);
    } else {
      throw err;
    }
  }

  const { response: geminiResponse, modelUsed } = callResult;
  const firstCall = geminiResponse.functionCalls?.[0];
  if (firstCall) {
    const resolved = await resolveToolCallAction(
      {
        id: String(firstCall.id || 'call_1'),
        name: String(firstCall.name || ''),
        args: (firstCall.args && typeof firstCall.args === 'object' ? firstCall.args : {}) as Record<string, unknown>,
      },
      lang
    );
    if (resolved) {
      const firstContent = geminiResponse.candidates?.[0]?.content;
      if (!firstContent) {
        return { text: resolved.fallbackText, action: resolved.action, provider: 'gemini', modelUsed };
      }
      try {
        const { response: secondTurn } = await callGeminiWithRetry(ai, {
          preferredModel: modelUsed,
          contents: [
            ...formattedContents,
            firstContent,
            {
              role: 'user',
              parts: [
                {
                  functionResponse: {
                    id: firstCall.id,
                    name: firstCall.name,
                    response: resolved.functionResult,
                  },
                },
              ],
            },
          ],
          config: { systemInstruction },
        });
        return {
          text: secondTurn.text || resolved.fallbackText,
          action: resolved.action,
          provider: 'gemini',
          modelUsed,
        };
      } catch {
        return { text: resolved.fallbackText, action: resolved.action, provider: 'gemini', modelUsed };
      }
    }
  }

  const fallbackEmpty =
    lang === 'en'
      ? 'Could not generate a response. Please try again.'
      : 'لم أستطع معالجة السؤال بشكل صحيح، يرجى إعادة المحاولة.';
  return {
    text: geminiResponse.text || fallbackEmpty,
    fallback: !geminiResponse.text,
    provider: 'gemini',
    modelUsed,
  };
}

function buildOpenAIHeaders(provider: AIProviderId, apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://anime-ledger.local';
    headers['X-Title'] = 'Anime Dashboard & Media Ledger';
  }
  return headers;
}

async function runOpenAICompatibleChat(
  req: AIChatRequest,
  apiKey: string,
  systemInstruction: string
): Promise<AIChatResult> {
  const lang = req.language === 'en' ? 'en' : 'ar';
  const preset = AI_PROVIDER_PRESETS[req.provider];
  const baseUrl =
    req.provider === 'custom'
      ? validateEndpointUrl(req.baseUrl || '')
      : validateEndpointUrl(req.baseUrl || preset.defaultBaseUrl);
  const model = (req.model || preset.defaultModel || '').trim();
  if (!model) {
    const err = new Error('Model name is required for this provider.') as Error & {
      status?: number;
      errorCode?: string;
    };
    err.status = 400;
    err.errorCode = 'MISSING_MODEL';
    throw err;
  }

  const messages: any[] = [
    { role: 'system', content: systemInstruction },
    ...extractHistoryMessages(req.history).map(t => ({ role: t.role, content: t.text })),
    { role: 'user', content: req.prompt },
  ];

  const endpoint = `${baseUrl}/chat/completions`;
  const headers = buildOpenAIHeaders(req.provider, apiKey);

  let res = await fetchJsonWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages, tools: OPENAI_TOOLS, tool_choice: 'auto' }),
    },
    45_000
  );

  // Some OpenAI-compatible endpoints reject `tools`; retry seamlessly without tools.
  if (!res.ok && res.status === 400 && /tool|function/i.test(res.rawText)) {
    res = await fetchJsonWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, messages }),
      },
      45_000
    );
  }

  if (!res.ok) {
    throw resolveUpstreamError(res.status, res.data, res.rawText, apiKey);
  }

  const choiceMsg = res.data?.choices?.[0]?.message;
  const toolCall = Array.isArray(choiceMsg?.tool_calls) ? choiceMsg.tool_calls[0] : null;
  if (toolCall?.function?.name) {
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs =
        typeof toolCall.function.arguments === 'string'
          ? JSON.parse(toolCall.function.arguments || '{}')
          : (toolCall.function.arguments ?? {});
    } catch {
      parsedArgs = {};
    }
    const resolved = await resolveToolCallAction(
      {
        id: String(toolCall.id || 'call_1'),
        name: String(toolCall.function.name),
        args: parsedArgs,
      },
      lang
    );
    if (resolved) {
      try {
        const second = await fetchJsonWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model,
              messages: [
                ...messages,
                choiceMsg,
                {
                  role: 'tool',
                  tool_call_id: toolCall.id,
                  content: JSON.stringify(resolved.functionResult),
                },
              ],
            }),
          },
          30_000
        );
        const replyText = second.ok ? second.data?.choices?.[0]?.message?.content : '';
        return {
          text: (typeof replyText === 'string' && replyText.trim()) || resolved.fallbackText,
          action: resolved.action,
          provider: req.provider,
          modelUsed: model,
        };
      } catch {
        return {
          text: resolved.fallbackText,
          action: resolved.action,
          provider: req.provider,
          modelUsed: model,
        };
      }
    }
  }

  const content = choiceMsg?.content;
  const text =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((p: any) => String(p?.text || '')).join('')
        : '';
  const fallbackEmpty =
    lang === 'en'
      ? 'Could not generate a response. Please try again.'
      : 'لم أستطع معالجة السؤال بشكل صحيح، يرجى إعادة المحاولة.';
  return {
    text: text.trim() || fallbackEmpty,
    fallback: !text.trim(),
    provider: req.provider,
    modelUsed: model,
  };
}

async function runAnthropicChat(
  req: AIChatRequest,
  apiKey: string,
  systemInstruction: string
): Promise<AIChatResult> {
  const lang = req.language === 'en' ? 'en' : 'ar';
  const preset = AI_PROVIDER_PRESETS.anthropic;
  const baseUrl = validateEndpointUrl(req.baseUrl || preset.defaultBaseUrl);
  const model = (req.model || preset.defaultModel).trim();
  const endpoint = `${baseUrl}/messages`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
  };

  const messages: any[] = [
    ...extractHistoryMessages(req.history).map(t => ({ role: t.role, content: t.text })),
    { role: 'user', content: req.prompt },
  ];

  const res = await fetchJsonWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: systemInstruction,
        messages,
        tools: ANTHROPIC_TOOLS,
      }),
    },
    45_000
  );

  if (!res.ok) {
    throw resolveUpstreamError(res.status, res.data, res.rawText, apiKey);
  }

  const blocks = Array.isArray(res.data?.content) ? res.data.content : [];
  const toolUse = blocks.find((b: any) => b?.type === 'tool_use');
  if (toolUse?.name) {
    const resolved = await resolveToolCallAction(
      {
        id: String(toolUse.id || 'tool_1'),
        name: String(toolUse.name),
        args: (toolUse.input && typeof toolUse.input === 'object' ? toolUse.input : {}) as Record<string, unknown>,
      },
      lang
    );
    if (resolved) {
      try {
        const second = await fetchJsonWithTimeout(
          endpoint,
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model,
              max_tokens: 1024,
              system: systemInstruction,
              messages: [
                ...messages,
                { role: 'assistant', content: blocks },
                {
                  role: 'user',
                  content: [
                    {
                      type: 'tool_result',
                      tool_use_id: toolUse.id,
                      content: JSON.stringify(resolved.functionResult),
                    },
                  ],
                },
              ],
            }),
          },
          30_000
        );
        const secondBlocks = second.ok && Array.isArray(second.data?.content) ? second.data.content : [];
        const replyText = secondBlocks
          .filter((b: any) => b?.type === 'text')
          .map((b: any) => String(b.text || ''))
          .join('\n')
          .trim();
        return {
          text: replyText || resolved.fallbackText,
          action: resolved.action,
          provider: 'anthropic',
          modelUsed: model,
        };
      } catch {
        return {
          text: resolved.fallbackText,
          action: resolved.action,
          provider: 'anthropic',
          modelUsed: model,
        };
      }
    }
  }

  const text = blocks
    .filter((b: any) => b?.type === 'text')
    .map((b: any) => String(b.text || ''))
    .join('\n')
    .trim();
  const fallbackEmpty =
    lang === 'en'
      ? 'Could not generate a response. Please try again.'
      : 'لم أستطع معالجة السؤال بشكل صحيح، يرجى إعادة المحاولة.';
  return {
    text: text || fallbackEmpty,
    fallback: !text,
    provider: 'anthropic',
    modelUsed: model,
  };
}

export async function runProviderChat(req: AIChatRequest): Promise<AIChatResult> {
  const lang = req.language === 'en' ? 'en' : 'ar';
  const preset = AI_PROVIDER_PRESETS[req.provider];
  const providedKey = typeof req.apiKey === 'string' ? req.apiKey.trim() : '';
  const apiKey =
    providedKey.length >= 6 && providedKey.length <= 300
      ? providedKey
      : req.provider === 'gemini'
        ? (process.env.GEMINI_API_KEY || '').trim()
        : '';

  if (!apiKey) {
    return {
      text:
        lang === 'en'
          ? `No API key configured for ${preset.label}. Add your key in Settings → AI & BYOK Keys, or switch to the Local offline engine.`
          : `لم يُضبط مفتاح API لمزوّد ${preset.label}. أضف مفتاحك في الإعدادات ← الذكاء والمفاتيح، أو استخدم المحرك المحلي.`,
      fallback: true,
      errorCode: 'MISSING_KEY',
      provider: req.provider,
    };
  }

  const systemInstruction = buildSystemInstruction(req.animeList, lang);
  if (preset.protocol === 'gemini') {
    return runGeminiChat(req, apiKey, systemInstruction);
  }
  if (preset.protocol === 'anthropic') {
    return runAnthropicChat(req, apiKey, systemInstruction);
  }
  return runOpenAICompatibleChat(req, apiKey, systemInstruction);
}

export async function testProviderConnection(req: AITestRequest): Promise<AITestResult> {
  const preset = AI_PROVIDER_PRESETS[req.provider];
  const apiKey =
    typeof req.apiKey === 'string' && req.apiKey.trim().length >= 6
      ? req.apiKey.trim()
      : req.provider === 'gemini'
        ? (process.env.GEMINI_API_KEY || '').trim()
        : '';
  const model = (req.model || preset.defaultModel || '').trim();

  if (!apiKey) {
    return {
      ok: false,
      provider: req.provider,
      model,
      status: 400,
      errorCode: 'MISSING_KEY',
      error:
        req.language === 'en'
          ? `No API key provided for ${preset.label}.`
          : `لم يتم إدخال مفتاح API لمزوّد ${preset.label}.`,
    };
  }

  if (req.provider === 'custom' && !model) {
    return {
      ok: false,
      provider: req.provider,
      model,
      status: 400,
      errorCode: 'MISSING_MODEL',
      error:
        req.language === 'en'
          ? 'Model name is required for custom endpoints.'
          : 'اسم النموذج مطلوب للمزوّد المخصص.',
    };
  }

  const startedAt = Date.now();
  try {
    if (preset.protocol === 'gemini') {
      let ai = createGeminiClient(apiKey);
      const preferredModel = model || 'gemini-2.5-flash';
      let result;
      try {
        result = await callGeminiWithRetry(ai, {
          preferredModel,
          timeoutMs: 15_000,
          contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
        });
      } catch (err: any) {
        const msg = err?.message || String(err);
        if (
          apiKey.startsWith('AQ.') &&
          /API_KEY_SERVICE_BLOCKED|ACCESS_TOKEN_TYPE_UNSUPPORTED|PERMISSION_DENIED|UNAUTHENTICATED|401|403/i.test(msg)
        ) {
          ai = createGeminiClient(apiKey, true);
          result = await callGeminiWithRetry(ai, {
            preferredModel,
            timeoutMs: 15_000,
            contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
          });
        } else {
          throw err;
        }
      }
      return {
        ok: true,
        provider: 'gemini',
        model: result.modelUsed,
        latencyMs: Date.now() - startedAt,
        replyPreview: String(result.response.text || 'OK').trim().slice(0, 60),
      };
    }

    if (preset.protocol === 'anthropic') {
      const baseUrl = validateEndpointUrl(req.baseUrl || preset.defaultBaseUrl);
      const res = await fetchJsonWithTimeout(
        `${baseUrl}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 16,
            messages: [{ role: 'user', content: 'Reply with OK' }],
          }),
        },
        15_000
      );
      if (!res.ok) throw resolveUpstreamError(res.status, res.data, res.rawText, apiKey);
      const preview = Array.isArray(res.data?.content)
        ? res.data.content
            .filter((b: any) => b?.type === 'text')
            .map((b: any) => String(b.text || ''))
            .join(' ')
            .trim()
        : 'OK';
      return {
        ok: true,
        provider: 'anthropic',
        model,
        latencyMs: Date.now() - startedAt,
        replyPreview: preview.slice(0, 60) || 'OK',
      };
    }

    const baseUrl =
      req.provider === 'custom'
        ? validateEndpointUrl(req.baseUrl || '')
        : validateEndpointUrl(req.baseUrl || preset.defaultBaseUrl);
    const res = await fetchJsonWithTimeout(
      `${baseUrl}/chat/completions`,
      {
        method: 'POST',
        headers: buildOpenAIHeaders(req.provider, apiKey),
        body: JSON.stringify({
          model,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply with OK' }],
        }),
      },
      15_000
    );
    if (!res.ok) throw resolveUpstreamError(res.status, res.data, res.rawText, apiKey);
    const preview = String(res.data?.choices?.[0]?.message?.content || 'OK').trim();
    return {
      ok: true,
      provider: req.provider,
      model,
      latencyMs: Date.now() - startedAt,
      replyPreview: preview.slice(0, 60) || 'OK',
    };
  } catch (err: any) {
    const status =
      typeof err?.status === 'number'
        ? err.status
        : isTransientError(err)
          ? 503
          : /INVALID_KEY|API_KEY_INVALID|401|403/i.test(String(err?.message || ''))
            ? 401
            : 502;
    const errorCode =
      err?.errorCode || (status === 401 || status === 403 ? 'INVALID_KEY' : 'CONNECTION_FAILED');
    return {
      ok: false,
      provider: req.provider,
      model,
      status,
      errorCode,
      error: redactSecret(err?.message || String(err), apiKey).slice(0, 350),
    };
  }
}

export { isTransientError };
