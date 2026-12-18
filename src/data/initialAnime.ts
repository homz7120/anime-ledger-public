import { AnimeItem } from '../types';

/**
 * النسخة العامة (Public Edition): تبدأ بسجل فارغ تماماً ليبني كل مستخدم قائمته الخاصة.
 * تُحفظ بيانات كل مستخدم بشكل دائم على جهازه (localStorage)، أو تُربط بحسابه عند تسجيل الدخول بـ Google.
 */
export const INITIAL_ANIME_DATA: AnimeItem[] = [];
