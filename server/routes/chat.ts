/** نقطة المساعد الذكي: POST /api/gemini/chat */
import type { Request, Response } from 'express';
import { ALL_DECLARATIONS } from '../gemini/declarations';
import { callGeminiWithRetry, createGeminiClient, isTransientError } from '../gemini/client';
import { AnimeItemSummary, buildSystemInstruction } from '../gemini/systemPrompt';
import { fetchJikanAnime } from '../jikan';

const MAX_LIST_ITEMS = 1000;
const MAX_HISTORY = 20;

export async function chatHandler(req: Request, res: Response) {
  try {
    const body = req.body ?? {};
    const userApiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
    // لا نخزّن المفتاح في الخادم أو السجلات؛ أولوية لمفتاح المستخدم، ثم متغير البيئة.
    const apiKey =
      userApiKey.length >= 20 && userApiKey.length <= 200
        ? userApiKey
        : process.env.GEMINI_API_KEY;

    const { prompt, history = [], animeList = [] } = body;
    if (!prompt || typeof prompt !== 'string' || prompt.length > 24000) {
      return res.status(400).json({ error: 'المحتوى غير صالح' });
    }

    if (!apiKey) {
      return res.json({
        text: 'لم يُضبط مفتاح Gemini. استخدم المحرك المحلي، أو أدخل مفتاحك في إعدادات الذكاء، أو أضف GEMINI_API_KEY إلى بيئة الخادم.',
        fallback: true,
      });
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

    const systemInstruction = buildSystemInstruction(simplifiedList);

    // Build turn contents with prior history
    const formattedContents: any[] = [];
    if (Array.isArray(history) && history.length > 0) {
      for (const item of history.slice(-MAX_HISTORY)) {
        if (item && item.role && item.parts && Array.isArray(item.parts)) {
          formattedContents.push({
            role: item.role === 'user' ? 'user' : 'model',
            parts: item.parts.map((p: any) => ({ text: String(p.text || '') })),
          });
        }
      }
    }
    formattedContents.push({ role: 'user', parts: [{ text: prompt }] });

    let ai = createGeminiClient(apiKey);

    const runGemini = async (client: ReturnType<typeof createGeminiClient>) => {
      try {
        return await callGeminiWithRetry(client, {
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

    let geminiCall;
    try {
      geminiCall = await runGemini(ai);
    } catch (err: any) {
      const msg = err?.message || String(err);
      const isSurfaceMismatch =
        apiKey.startsWith('AQ.') &&
        /API_KEY_SERVICE_BLOCKED|ACCESS_TOKEN_TYPE_UNSUPPORTED|PERMISSION_DENIED|UNAUTHENTICATED|401|403/i.test(msg);
      if (isSurfaceMismatch) {
        ai = createGeminiClient(apiKey, true);
        geminiCall = await runGemini(ai);
      } else {
        throw err;
      }
    }
    const { response: geminiResponse, modelUsed } = geminiCall;

    const functionCalls = geminiResponse.functionCalls;

    if (functionCalls && functionCalls.length > 0) {
      const call = functionCalls[0];

      // Sends the function result back to Gemini so it can write a natural reply,
      // then returns that reply plus the UI action to the client.
      const replyWithAction = async (
        functionResult: Record<string, unknown>,
        action: { type: string; payload: Record<string, unknown> },
        fallbackText: string
      ) => {
        const firstTurnContent = geminiResponse.candidates?.[0]?.content;
        if (!firstTurnContent) {
          return res.json({ text: fallbackText, action });
        }
        const { response: secondTurn } = await callGeminiWithRetry(ai, {
          preferredModel: modelUsed,
          contents: [
            ...formattedContents,
            firstTurnContent,
            {
              role: 'user',
              parts: [{ functionResponse: { id: call.id, name: call.name, response: functionResult } }],
            },
          ],
          config: { systemInstruction },
        });
        return res.json({ text: secondTurn.text || fallbackText, action });
      };

      if (call.name === 'delete_anime') {
        const { titleQuery } = call.args as { titleQuery: string };
        return replyWithAction(
          { success: true, titleQuery },
          { type: 'delete_anime', payload: { titleQuery } },
          `🗑️ تم بنجاح حذف وإزالة أنمي **${titleQuery}** من السجل!`
        );
      }

      if (call.name === 'export_data') {
        return replyWithAction(
          { success: true },
          { type: 'export_data', payload: {} },
          '💾 جاري تجهيز ملف السجل الشامل (HTML) وتحميله أوفلاين على جهازك مباشرة!'
        );
      }

      if (call.name === 'move_category') {
        const { titleQuery, targetCategory } = call.args as { titleQuery: string; targetCategory: string };
        return replyWithAction(
          { success: true, titleQuery, targetCategory },
          { type: 'move_category', payload: { titleQuery, targetCategory } },
          `📌 تم تحديد تصنيف **${titleQuery}** ونقله إلى قائمة **${targetCategory}** بنجاح!`
        );
      }

      if (call.name === 'add_multiple_anime') {
        const args = call.args as {
          items: Array<{ rawTitle: string; status?: string; category?: string }>;
        };
        const rawItems = Array.isArray(args.items) ? args.items.slice(0, 25) : [];

        const enrichedItems = [];
        for (let index = 0; index < rawItems.length; index += 4) {
          const batch = rawItems.slice(index, index + 4);
          const enrichedBatch = await Promise.all(
            batch.map(async (it) => ({
              rawTitle: it.rawTitle,
              status: it.status || 'watchlater',
              category: it.category || 'misc',
              fetchedData: await fetchJikanAnime(it.rawTitle),
            }))
          );
          enrichedItems.push(...enrichedBatch);
        }

        return replyWithAction(
          {
            success: true,
            count: enrichedItems.length,
            addedItems: enrichedItems.map((e) => ({
              title: e.rawTitle,
              englishTitle: e.fetchedData?.nameEn || e.rawTitle,
              category: e.category,
              status: e.status,
              score: e.fetchedData?.rating,
              episodes: e.fetchedData?.episodes ?? 0,
            })),
          },
          { type: 'add_multiple_anime', payload: { items: enrichedItems } },
          `🎉 تمت إضافة ${enrichedItems.length} أنميات بنجاح ووضعها في المشاهدة لاحقاً مع تصنيفاتها المناسبة!`
        );
      }

      if (call.name === 'add_anime') {
        const args = call.args as { rawTitle: string; status?: string; category?: string };
        const rawTitle = args.rawTitle;
        const status = args.status || 'watchlater';
        const category = args.category || 'misc';
        const fetchedData = await fetchJikanAnime(rawTitle);

        return replyWithAction(
          { success: true, animeDetails: fetchedData || { nameEn: rawTitle } },
          { type: 'add_anime', payload: { rawTitle, status, category, fetchedData } },
          `✅ تم التعرف على **${fetchedData?.nameEn || rawTitle}** وإضافته بنجاح!`
        );
      }

      if (call.name === 'update_progress') {
        const { titleQuery, episodeNum, newStatus } = call.args as {
          titleQuery: string;
          episodeNum?: number;
          newStatus?: string;
        };
        return replyWithAction(
          { success: true, titleQuery, episodeNum, newStatus },
          {
            type: 'update_progress',
            payload: { titleQuery, episodeNum: episodeNum ?? null, newStatus: newStatus || null },
          },
          `📝 تم تحديث تقدمك في **${titleQuery}** بنجاح!`
        );
      }
    }

    return res.json({
      text: geminiResponse.text || 'لم أستطع معالجة السؤال بشكل صحيح، يرجى إعادة المحاولة.',
      fallback: !geminiResponse.text,
    });
  } catch (error: any) {
    console.error('Gemini Chat API Error:', error);
    if (isTransientError(error)) {
      return res.json({
        text: '⏳ يواجه نموذج الذكاء الاصطناعي ضغطاً مؤقتاً في الطلبات. تم تسجيل طلبك، يرجى المحاولة مرة أخرى بعد لحظات قليلة.',
        fallback: true,
      });
    }

    const rawMsg = error?.message || String(error);
    const sanitizedMsg = rawMsg;
    const isAuthError = /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED|ACCESS_TOKEN_TYPE_UNSUPPORTED|API_KEY_SERVICE_BLOCKED|401|403/i.test(sanitizedMsg);
    if (isAuthError) {
      return res.status(401).json({
        error: `رفض خادم Google المفتاح (مفاتيح AQ. مدعومة). السبب من Google: ${sanitizedMsg.slice(0, 260)}`,
        errorCode: 'INVALID_KEY',
        details: sanitizedMsg.slice(0, 400),
      });
    }

    return res.status(500).json({
      error: 'حدث خطأ أثناء معالجة الطلب في خادم Gemini',
      details: sanitizedMsg.slice(0, 400),
    });
  }
}
