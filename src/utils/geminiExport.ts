import { AnimeItem } from '../types';
import { getCategoryMeta, STATUSES } from '../data/constants';
import { getTotalEpisodes, getTotalWatched } from '../lib/animeList';
import { describeSeasonInfo } from '../lib/seasons';

function getExportSeasons(anime: AnimeItem) {
  if (anime.seasonProgress?.length) {
    return anime.seasonProgress.map((season, index) => ({
      id: season.key || String(index),
      title: season.title || `الموسم ${index + 1}`,
      episodes: season.episodes,
      watchedEps: season.watchedEpisodes,
      airingStatus: season.status || undefined,
      year: season.startDate ? Number(season.startDate.slice(0, 4)) || null : null,
    }));
  }
  return anime.seasons || [];
}

function getExportTotalEpisodes(anime: AnimeItem): number {
  if (anime.seasonProgress?.length) {
    return anime.seasonProgress.reduce(
      (sum, season) => sum + (season.includeInSeriesTotal ? season.episodes || 0 : 0),
      0
    );
  }
  return getTotalEpisodes(anime);
}

function getExportTotalWatched(anime: AnimeItem): number {
  if (anime.seasonProgress?.length) {
    return anime.seasonProgress.reduce(
      (sum, season) => sum + (season.includeInSeriesTotal ? season.watchedEpisodes || 0 : 0),
      0
    );
  }
  return getTotalWatched(anime);
}

export type GeminiAnalysisGoal = 
  | 'recommendations' // تحليل الذوق وترشيح أعمال جديدة
  | 'seasons_check'   // فحص المواسم وجدول البث وترتيب الأولويات
  | 'critic_review'   // مراجعة نقدية وإحصائية شاملة للسجل
  | 'plan_next'       // وضع خطة للمشاهدة لاحقاً
  | 'custom';         // مخصص

export interface GeminiExportOptions {
  goal?: GeminiAnalysisGoal;
  customInstruction?: string;
  includeSeasonsBreakdown?: boolean;
  includeUnwatched?: boolean;
  filterCategory?: string;
  maxItems?: number;
  exportFormat?: 'prompt' | 'json' | 'table';
}

export const GEMINI_GOAL_CONFIGS: Record<
  GeminiAnalysisGoal,
  { label: string; icon: string; description: string; instruction: string }
> = {
  recommendations: {
    label: 'تحليل الذوق وترشيح تحف جديدة',
    icon: '🎯',
    description: 'تحليل الأنميات المكتملة والمفضلة لديك وترشيح 5 أعمال عميقة ومطابقة لذوقك مع تبرير الترشيح.',
    instruction: `المطلوب منك كخبير أنمي ومساعد Gemini:
1. حلل ذوقي بناءً على الأعمال التي قيّمتها بأعلى الدرجات والأنميات المكتملة في سجلي.
2. رشح لي 5 أعمال أنمي غير موجودة في قائمتي مطلقاً تتطابق مع ذوقي (مع ذكر سبب دقيق لكل ترشيح، والتشابه مع أعمالي المفضلة).
3. رتّب الترشيحات حسب درجة الملاءمة المتوقعة.`,
  },
  seasons_check: {
    label: 'فحص المواسم وترتيب المتابعة',
    icon: '📡',
    description: 'مراجعة الأنميات التي لم تكتمل ومواسمها المعروضة أو القادمة ووضع جدول أسبوعي لمتابعتها.',
    instruction: `المطلوب منك كخبير أنمي ومساعد Gemini:
1. افحص الأعمال قيد المشاهدة (watching) وتوزيع مواسمها وحلقاتها المشاهدة في سجلي.
2. ركز على الأجزاء والمواسم المعروضة حالياً أو المرتقبة في 2026.
3. ضع لي خطة مريحة لمتابعة وتكملة هذه المواسم وتجنب التراكم، مع الإشارة لأي مواسم جديدة تم الإعلان عنها.`,
  },
  critic_review: {
    label: 'مراجعة نقدية وإحصائية للسجل',
    icon: '📊',
    description: 'تشريح نقدي للسجل ونقاط القوة والضعف في اختياراتك وتنوع التصنيفات.',
    instruction: `المطلوب منك كخبير أنمي ومساعد Gemini:
1. قدّم تحليلاً نقدياً وممتعاً لسجل مشاهداتي (توزيع التصنيفات، معدل تقييماتي، نوعية القصص التي أميل إليها).
2. اذكر ما هي "البصمة الفريدة" لذوقي من واقع اختياراتي.
3. اقترح تصنيفاً أو نمطاً لم أجربه كفاية وأنصح بالدخول فيه مع عمل مدخلي رائع.`,
  },
  plan_next: {
    label: 'ترتيب أولويات "المشاهدة لاحقاً"',
    icon: '📋',
    description: 'فلترة وترتيب قائمة الأنميات المؤجلة لاختيار العمل التالي للمشاهدة.',
    instruction: `المطلوب منك كخبير أنمي ومساعد Gemini:
1. انظر في قائمة الأنميات المجدولة في (المشاهدة لاحقاً / watchlater) في سجلي.
2. رتب أفضل 3 أنميات يجب أن أبدأ بها الليلة بناءً على تقييماتها العالمية وتطابقها مع سجل الأعمال التي استمتعت بها.
3. اشرح باختصار لماذا هذا التوقيت هو الأنسب لمشاهدة كل منها.`,
  },
  custom: {
    label: 'أمر تحليلي مخصص',
    icon: '✨',
    description: 'كتابة سؤالك أو طلبك الخاص مع تزويد Gemini بالسجل كاملاً.',
    instruction: 'يرجى مراجعة بيانات سجلي والإجابة عن استفساري المرفق بأعلى قدر من الدقة.',
  },
};

/**
 * توليد نص Prompt متكامل واحترافي موجه لـ Gemini يضم بيانات السجل والمواسم
 */
export function generateGeminiPrompt(
  animeList: AnimeItem[],
  options: GeminiExportOptions = {}
): string {
  const goal = options.goal || 'recommendations';
  const goalConfig = GEMINI_GOAL_CONFIGS[goal];
  const includeSeasons = options.includeSeasonsBreakdown !== false;

  let filteredList = [...animeList];
  if (options.filterCategory && options.filterCategory !== 'all') {
    filteredList = filteredList.filter(a => a.category === options.filterCategory);
  }
  if (options.includeUnwatched === false) {
    filteredList = filteredList.filter(a => a.status !== 'watchlater' && a.status !== 'upcoming');
  }

  const total = filteredList.length;
  const done = filteredList.filter(a => a.status === 'done').length;
  const watching = filteredList.filter(a => a.status === 'watching').length;
  const later = filteredList.filter(a => a.status === 'watchlater').length;
  const totalWatchedEps = filteredList.reduce((sum, a) => sum + getExportTotalWatched(a), 0);
  const totalSeriesEps = filteredList.reduce((sum, a) => sum + getExportTotalEpisodes(a), 0);

  // تصنيف الأنميات للملخص
  const topRated = filteredList
    .filter(a => a.rating && a.rating >= 8.5)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0))
    .slice(0, 15);

  const currentlyWatching = filteredList
    .filter(a => a.status === 'watching')
    .slice(0, 15);

  // إعداد نص Prompt
  const lines: string[] = [];

  lines.push('### 📋 بيانات سجلي الشامل للأنميات والمواسم (سياق لـ Gemini AI):');
  lines.push('');
  lines.push(`- **إجمالي الأعمال**: ${total} عمل (${done} مكتمل، ${watching} قيد المشاهدة، ${later} مؤجل).`);
  lines.push(`- **مجموع الحلقات المشاهدة**: ${totalWatchedEps} حلقة من أصل ${totalSeriesEps} حلقة.`);
  lines.push('');

  if (topRated.length > 0) {
    lines.push('#### ⭐ أبرز الأعمال ذات التقييم العالي الشخصي (ذوقي المفضل):');
    topRated.forEach(a => {
      lines.push(`- **${a.name}** (${a.nameEn}) — تقييمي الشخصي: ${a.rating}/10 | تصنيف: [${getCategoryMeta(a.category).label}]`);
    });
    lines.push('');
  }

  if (currentlyWatching.length > 0) {
    lines.push('#### ⏳ أعمال قيد المشاهدة حالياً وتفاصيل المواسم:');
    currentlyWatching.forEach(a => {
      const watched = getExportTotalWatched(a);
      const eps = getExportTotalEpisodes(a);
      const seasons = getExportSeasons(a);
      const seasonsText = seasons.length > 1
        ? ` (${seasons.length} مواسم: ${seasons.map(s => `${s.title}: ${s.watchedEps}/${s.episodes}`).join('، ')})`
        : '';
      const seasonNews = a.seasonInfo ? ` [تحديث: ${describeSeasonInfo(a.seasonInfo)}]` : '';
      lines.push(`- **${a.name}**: شاهدت ${watched}/${eps} حلقة${seasonsText}${seasonNews}`);
    });
    lines.push('');
  }

  // جدول مفصل بالأعمال المسجلة
  lines.push('#### 📑 تفصيل الأعمال المسجلة:');
  const maxItems = options.maxItems ?? 150;
  const itemsToInclude = filteredList.slice(0, maxItems);

  itemsToInclude.forEach((a, idx) => {
    const statusLabel = STATUSES[a.status]?.label || a.status;
    const catLabel = getCategoryMeta(a.category).label;
    const ratingStr = a.rating ? `تقييم شخصي: ${a.rating}/10` : (a.globalRating ? `عالمي: ${a.globalRating}/10` : 'بدون تقييم');
    const watched = getExportTotalWatched(a);
    const eps = getExportTotalEpisodes(a);

    let seasonDetails = '';
    const seasons = getExportSeasons(a);
    if (includeSeasons && seasons.length > 0) {
      seasonDetails = ` | المواسم: [${seasons.map((s, sIdx) => `${s.title || `الموسم ${sIdx + 1}`}: ${s.watchedEps}/${s.episodes} حلقة`).join(' | ')}]`;
    }

    const seasonNews = a.seasonInfo ? ` | 📡 خبر الموسم: ${describeSeasonInfo(a.seasonInfo)}` : '';

    lines.push(`${idx + 1}. **${a.name}** (${a.nameEn}) — [${statusLabel}] [${catLabel}] | ${ratingStr} | الحلقات: ${watched}/${eps}${seasonDetails}${seasonNews}`);
  });

  if (filteredList.length > maxItems) {
    lines.push(`... بالإضافة إلى ${filteredList.length - maxItems} عمل آخر في السجل تم اختصارها لتناسب الحجم.`);
  }

  lines.push('');
  lines.push('══════════════════════════════════════════');
  lines.push('### 🎯 المهمة والتعليمات المطلوبة منك يا Gemini:');
  lines.push(options.customInstruction?.trim() || goalConfig.instruction);
  lines.push('══════════════════════════════════════════');

  return lines.join('\n');
}

/**
 * توليد جدول Markdown منسق وأنيق لـ Gemini
 */
export function generateGeminiMarkdownTable(
  animeList: AnimeItem[],
  options: GeminiExportOptions = {}
): string {
  const goal = options.goal || 'recommendations';
  const goalConfig = GEMINI_GOAL_CONFIGS[goal];

  let filteredList = [...animeList];
  if (options.filterCategory && options.filterCategory !== 'all') {
    filteredList = filteredList.filter(a => a.category === options.filterCategory);
  }
  if (options.includeUnwatched === false) {
    filteredList = filteredList.filter(a => a.status !== 'watchlater' && a.status !== 'upcoming');
  }

  const lines: string[] = [];
  lines.push('### 📋 جدول بيانات سجل الأنميات والمواسم (موجه لتحليل Gemini AI)');
  lines.push('');
  lines.push('| # | اسم العمل (عربي / English) | التصنيف | الحالة | تقييمي | العالمي | المشاهد / الإجمالي | تفصيل المواسم |');
  lines.push('|---|---|---|---|---|---|---|---|');

  filteredList.forEach((a, idx) => {
    const statusLabel = STATUSES[a.status]?.label || a.status;
    const catLabel = getCategoryMeta(a.category).label;
    const ratingStr = a.rating ? `${a.rating}/10` : '-';
    const globalStr = a.globalRating ? `${a.globalRating}/10` : '-';
    const watched = getExportTotalWatched(a);
    const eps = getExportTotalEpisodes(a);
    const seasons = getExportSeasons(a);
    const seasonsStr = seasons.length > 0
      ? seasons.map(s => `${s.title}: ${s.watchedEps}/${s.episodes}`).join(' ; ')
      : '-';

    lines.push(`| ${idx + 1} | **${a.name}** <br>_${a.nameEn}_ | ${catLabel} | ${statusLabel} | ${ratingStr} | ${globalStr} | ${watched} / ${eps} | ${seasonsStr} |`);
  });

  lines.push('');
  lines.push('### 🎯 المطلوب من Gemini:');
  lines.push(options.customInstruction?.trim() || goalConfig.instruction);

  return lines.join('\n');
}

/**
 * تجهيز بيانات السجل بتنسيق JSON نظيف وخفيف لـ Gemini
 */
export function generateGeminiJson(animeList: AnimeItem[], options: GeminiExportOptions = {}): string {
  let filteredList = [...animeList];
  if (options.filterCategory && options.filterCategory !== 'all') {
    filteredList = filteredList.filter(a => a.category === options.filterCategory);
  }
  if (options.includeUnwatched === false) {
    filteredList = filteredList.filter(a => a.status !== 'watchlater' && a.status !== 'upcoming');
  }

  const payload = {
    exportedAt: new Date().toISOString(),
    generator: 'The Ultimate Anime Master Ledger',
    targetAI: 'Google Gemini',
    instructions: options.customInstruction?.trim() || (options.goal ? GEMINI_GOAL_CONFIGS[options.goal]?.instruction : undefined),
    summary: {
      total: filteredList.length,
      done: filteredList.filter(a => a.status === 'done').length,
      watching: filteredList.filter(a => a.status === 'watching').length,
      watchlater: filteredList.filter(a => a.status === 'watchlater').length,
      totalWatchedEpisodes: filteredList.reduce((sum, a) => sum + getExportTotalWatched(a), 0),
      totalSeriesEpisodes: filteredList.reduce((sum, a) => sum + getExportTotalEpisodes(a), 0),
    },
    items: filteredList.map(a => ({
      id: a.id,
      nameAr: a.name,
      nameEn: a.nameEn,
      status: a.status,
      category: a.category,
      categoryLabel: getCategoryMeta(a.category).label,
      personalRating: a.rating,
      globalRating: a.globalRating,
      episodesTotal: getExportTotalEpisodes(a),
      episodesWatched: getExportTotalWatched(a),
      seasons: getExportSeasons(a).map(s => ({
        title: s.title,
        episodes: s.episodes,
        watched: s.watchedEps,
        year: s.year,
        airingStatus: s.airingStatus,
      })),
      seasonUpdate: a.seasonInfo ? describeSeasonInfo(a.seasonInfo) : undefined,
      synopsis: a.synopsis?.slice(0, 200),
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * نسخ نص Prompt إلى الحافظة
 */
export async function copyGeminiPromptToClipboard(prompt: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(prompt);
      return true;
    }
    const textArea = document.createElement('textarea');
    textArea.value = prompt;
    textArea.style.position = 'fixed';
    textArea.style.opacity = '0';
    document.body.appendChild(textArea);
    textArea.select();
    document.execCommand('copy');
    document.body.removeChild(textArea);
    return true;
  } catch {
    return false;
  }
}

/**
 * تنزيل نص Prompt أو Markdown كملف نصي
 */
export function downloadTextFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * تنزيل ملف JSON مخصص لـ Gemini
 */
export function downloadGeminiJsonFile(animeList: AnimeItem[], options: GeminiExportOptions = {}, filename = 'anime_ledger_gemini.json'): void {
  const jsonStr = generateGeminiJson(animeList, options);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
