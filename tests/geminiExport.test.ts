import { describe, it, expect } from 'vitest';
import { AnimeItem } from '../src/types';
import {
  generateGeminiPrompt,
  generateGeminiJson,
  generateGeminiMarkdownTable,
  GEMINI_GOAL_CONFIGS,
} from '../src/utils/geminiExport';

const mockList: AnimeItem[] = [
  {
    id: 1,
    name: 'هجوم العمالقة',
    nameEn: 'Attack on Titan',
    status: 'done',
    category: 'action',
    episodes: 89,
    watchedEps: 89,
    rating: 9.8,
    globalRating: 9.0,
    synopsis: 'ملحمة العمالقة والحرية.',
    seasons: [
      { id: 'aot-s1', title: 'الموسم 1', episodes: 25, watchedEps: 25 },
      { id: 'aot-s2', title: 'الموسم 2', episodes: 12, watchedEps: 12 },
      { id: 'aot-s3', title: 'الموسم 3', episodes: 22, watchedEps: 22 },
      { id: 'aot-s4', title: 'الموسم الأخير', episodes: 30, watchedEps: 30 },
    ],
  },
  {
    id: 2,
    name: 'سولو ليفلينج',
    nameEn: 'Solo Leveling',
    status: 'watching',
    category: 'action',
    episodes: 25,
    watchedEps: 12,
    rating: 8.8,
    globalRating: 8.5,
    synopsis: 'صياد ضعيف يكتسب قوة لا محدودة.',
    seasons: [
      { id: 'sl-s1', title: 'الموسم 1', episodes: 12, watchedEps: 12 },
      { id: 'sl-s2', title: 'الموسم 2 (Arise from the Shadow)', episodes: 13, watchedEps: 0 },
    ],
  },
  {
    id: 3,
    name: 'فريرين',
    nameEn: 'Frieren: Beyond Journey\'s End',
    status: 'watchlater',
    category: 'heavy',
    episodes: 28,
    watchedEps: 0,
    rating: null,
    globalRating: 9.3,
    synopsis: 'رحلة إلف ساحرة بعد انتهاء مغامرة الأبطال.',
  },
];

describe('Gemini Export Utilities', () => {
  it('يولد نص Prompt متكامل لـ Gemini مع تفكيك المواسم وحلقات الموسم الأول بدقة', () => {
    const prompt = generateGeminiPrompt(mockList, {
      goal: 'recommendations',
      includeSeasonsBreakdown: true,
    });

    expect(prompt).toContain('بيانات سجلي الشامل للأنميات والمواسم');
    expect(prompt).toContain('هجوم العمالقة');
    expect(prompt).toContain('الموسم 1: 25/25 حلقة');
    expect(prompt).toContain('سولو ليفلينج');
    expect(prompt).toContain('الموسم 2 (Arise from the Shadow): 0/13 حلقة');
    expect(prompt).toContain(GEMINI_GOAL_CONFIGS.recommendations.instruction);
  });

  it('يولد جدول Markdown منظم للأنميات والمواسم', () => {
    const table = generateGeminiMarkdownTable(mockList, {
      goal: 'seasons_check',
    });

    expect(table).toContain('| # | اسم العمل');
    expect(table).toContain('Attack on Titan');
    expect(table).toContain('الموسم 1: 25/25');
  });

  it('يولد ملف JSON مهيكل ونظيف يمكن تحليله برمجياً', () => {
    const jsonStr = generateGeminiJson(mockList);
    const parsed = JSON.parse(jsonStr);

    expect(parsed.targetAI).toBe('Google Gemini');
    expect(parsed.summary.total).toBe(3);
    expect(parsed.summary.done).toBe(1);
    expect(parsed.items.length).toBe(3);

    const aot = parsed.items.find((i: { id: number }) => i.id === 1);
    expect(aot.seasons.length).toBe(4);
    expect(aot.seasons[0].episodes).toBe(25);
  });

  it('يدعم استثناء الأعمال المؤجلة أو الفلترة بالتصنيف', () => {
    const prompt = generateGeminiPrompt(mockList, {
      includeUnwatched: false,
    });

    expect(prompt).not.toContain('فريرين');
    expect(prompt).toContain('هجوم العمالقة');
  });
});
