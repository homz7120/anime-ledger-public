/** Universal AI chat and connection test handlers: POST /api/ai/chat, POST /api/gemini/chat, POST /api/ai/test */
import type { Request, Response } from 'express';
import type { AnimeItemSummary } from '../gemini/systemPrompt';
import {
  isTransientError,
  redactSecret,
  resolveProviderId,
  runProviderChat,
  testProviderConnection,
} from '../ai/providerAdapter';

const MAX_LIST_ITEMS = 1000;

function extractRequestApiKey(req: Request): string {
  const headerKey = req.header('x-ai-api-key');
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  return '';
}

export async function chatHandler(req: Request, res: Response) {
  const userApiKey = extractRequestApiKey(req);
  const body = req.body ?? {};
  const provider = resolveProviderId(body.provider);
  const language: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';

  try {
    const { prompt, history = [], animeList = [] } = body;
    if (!prompt || typeof prompt !== 'string' || prompt.length > 24000) {
      return res.status(400).json({ error: language === 'en' ? 'Invalid prompt payload.' : 'المحتوى غير صالح' });
    }

    const safeList = Array.isArray(animeList) ? animeList.slice(0, MAX_LIST_ITEMS) : [];
    const simplifiedList: AnimeItemSummary[] = safeList.map((a: any) => ({
      id: a.id,
      name: a.name,
      nameEn: a.nameEn || '',
      status: a.status || 'watchlater',
      watchedEps: a.watchedEps || 0,
      episodes: a.episodes > 0 ? a.episodes : null,
      rating: a.rating ?? null,
      category: a.category || 'misc',
      season: typeof a.season === 'string' ? a.season.slice(0, 200) : undefined,
    }));

    const result = await runProviderChat({
      provider,
      model: typeof body.model === 'string' ? body.model.trim() : undefined,
      baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl.trim() : undefined,
      apiKey: userApiKey || undefined,
      language,
      prompt,
      history: Array.isArray(history) ? history : [],
      animeList: simplifiedList,
    });

    return res.json(result);
  } catch (error: any) {
    const sanitizedMsg = redactSecret(error?.message || String(error), userApiKey);
    // Log strictly redacted error summary (never headers, body, or key)
    console.error(`AI Chat API Error (${provider}):`, sanitizedMsg.slice(0, 300));

    if (error?.errorCode === 'INVALID_BASE_URL' || error?.errorCode === 'MISSING_MODEL') {
      return res.status(400).json({
        error: sanitizedMsg,
        errorCode: error.errorCode,
      });
    }

    if (isTransientError(error)) {
      return res.json({
        text:
          language === 'en'
            ? '⏳ The AI provider is temporarily overloaded or rate-limited. Please try again shortly.'
            : '⏳ يواجه نموذج الذكاء الاصطناعي ضغطاً مؤقتاً في الطلبات. يرجى المحاولة مرة أخرى بعد لحظات قليلة.',
        fallback: true,
        errorCode: 'RATE_LIMITED',
      });
    }

    const isAuthError =
      error?.errorCode === 'INVALID_KEY' ||
      error?.status === 401 ||
      error?.status === 403 ||
      /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED|ACCESS_TOKEN_TYPE_UNSUPPORTED|API_KEY_SERVICE_BLOCKED|401|403/i.test(
        sanitizedMsg
      );
    if (isAuthError) {
      return res.status(401).json({
        error:
          language === 'en'
            ? `API key rejected by ${provider}: ${sanitizedMsg.slice(0, 260)}`
            : `رفض مزوّد ${provider} المفتاح: ${sanitizedMsg.slice(0, 260)}`,
        errorCode: 'INVALID_KEY',
        details: sanitizedMsg.slice(0, 400),
      });
    }

    return res.status(502).json({
      error:
        language === 'en'
          ? `Upstream error from ${provider}.`
          : `حدث خطأ أثناء معالجة الطلب في خادم ${provider}`,
      details: sanitizedMsg.slice(0, 400),
    });
  }
}

export async function testConnectionHandler(req: Request, res: Response) {
  const userApiKey = extractRequestApiKey(req);
  const body = req.body ?? {};
  const provider = resolveProviderId(body.provider);
  const language: 'ar' | 'en' = body.language === 'en' ? 'en' : 'ar';

  const result = await testProviderConnection({
    provider,
    model: typeof body.model === 'string' ? body.model.trim() : undefined,
    baseUrl: typeof body.baseUrl === 'string' ? body.baseUrl.trim() : undefined,
    apiKey: userApiKey || undefined,
    language,
  });

  if (result.ok) {
    return res.json(result);
  }
  const httpStatus = result.status && result.status >= 400 && result.status < 600 ? result.status : 502;
  return res.status(httpStatus).json(result);
}
