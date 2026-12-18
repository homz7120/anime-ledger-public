import { AnimeItem } from '../types';
import { describeSeasonInfo } from '../lib/seasons';

export interface GeminiResponse {
  text: string;
  /** true ⇐ المساعد غير متاح الآن (لا مفتاح/ضغط/خطأ اتصال) واستخدم المحرك المحلي */
  fallback?: boolean;
  errorReason?: string;
  action?: {
    type: 'add_anime' | 'add_multiple_anime' | 'update_progress' | 'move_category' | 'delete_anime' | 'export_data';
    payload: any;
  };
}

export interface ChatHistoryItem {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

export async function askGemini(
  prompt: string,
  animeList: AnimeItem[],
  history?: ChatHistoryItem[],
  options: { apiKey?: string } = {},
): Promise<GeminiResponse> {
  try {
    // Only send essential fields to keep payload lightweight and avoid parsing issues
    const lightweightList = animeList.map((a) => ({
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

    const response = await fetch('/api/gemini/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt,
        animeList: lightweightList,
        history: history || [],
        // المفتاح يمر في طلب HTTPS فقط ولا يُحفظ على الخادم؛ التخزين المحلي في الواجهة مؤقت للجلسة.
        apiKey: options.apiKey?.trim() || undefined,
      }),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const responseText = await response.text();
      console.warn('Server returned non-JSON response:', responseText.slice(0, 150));
      return {
        text: 'عذراً، يواجه خادم المساعد الذكي إعادة تشغيل أو تأخير مؤقت. يرجى إعادة المحاولة بعد ثوانٍ قليلة.',
        fallback: true,
      };
    }

    const data = await response.json();
    if (!response.ok) {
      return {
        text: data.error || 'فشل الاتصال مع خادم Gemini',
        fallback: true,
        errorReason: data.error || data.details || `HTTP ${response.status}`,
      };
    }

    return data as GeminiResponse;
  } catch (err: any) {
    console.error('Error calling Gemini service:', err);
    return {
      text: 'عذراً، حدث خطأ أثناء الاتصال بالمساعد الذكي (Gemini API). يرجى التأكد من مفتاح البيئة وإعادة المحاولة.',
      fallback: true,
      errorReason: err?.message || 'تعذر الاتصال بخادم Gemini',
    };
  }
}
