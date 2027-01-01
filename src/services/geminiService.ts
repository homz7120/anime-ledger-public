import { AnimeItem } from '../types';
import { askAI, type AIResponse, type ChatHistoryItem } from './aiService';

export type GeminiResponse = AIResponse;
export type { ChatHistoryItem };

/** Backwards-compatible wrapper delegating to the universal provider-agnostic AI adapter. */
export async function askGemini(
  prompt: string,
  animeList: AnimeItem[],
  history?: ChatHistoryItem[],
  options: { apiKey?: string; model?: string; language?: 'ar' | 'en' } = {}
): Promise<GeminiResponse> {
  return askAI(prompt, animeList, history || [], {
    provider: 'gemini',
    model: options.model,
    apiKey: options.apiKey,
    language: options.language,
  });
}
