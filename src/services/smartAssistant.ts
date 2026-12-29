import { AnimeItem, AnimeStatus, AnimeCategory } from '../types';
import { fetchAnimeDetails } from './jikanApi';
import { STATUSES, getCategoryMeta, inferGenreCategory } from '../data/constants';
import { getAnimeMetadata } from '../data/preWatchMetadata';
import { describeSeasonInfo, isNewsworthy, KIND_LABELS } from '../lib/seasons';

export interface SmartQueryHandlers {
  animeData: AnimeItem[];
  lastDiscussedTitle?: string;
  addAnime: (anime: Omit<AnimeItem, 'id'>) => Promise<AnimeItem>;
  addMultipleAnime?: (items: Array<Omit<AnimeItem, 'id'>>) => Promise<AnimeItem[]>;
  updateAnimeProgress: (
    titleQuery: string,
    episodeNum?: number | null,
    newStatus?: AnimeStatus | null
  ) => AnimeItem | null;
  updateCategory?: (
    titleQuery: string,
    targetCategory: string
  ) => Promise<AnimeItem | null> | AnimeItem | null;
  deleteAnime?: (titleQuery: string) => AnimeItem | null;
  exportData?: () => void;
}

function resolveAnimeReference(raw: string, lastDiscussedTitle?: string): string {
  const cleaned = raw
    .replace(/(^|[^\p{L}\p{N}_])(ابحث عنه|ابحث عنها|ابحث|عنه|عنها|وه|هذا|هذه|العمل|الأنمي|الانمي|أنمي|انمي)(?=$|[^\p{L}\p{N}_])/giu, '$1 ')
    .replace(/^(و|ف|ل|ب)\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 2 && !/^(ه|ها|هم|نا)$/i.test(cleaned)) {
    return cleaned;
  }
  return lastDiscussedTitle?.trim() || '';
}

export function detectCategoryFromText(text: string, genres?: string[] | null): AnimeCategory {
  const t = text.toLowerCase();
  if (t.includes('romance') || t.includes('رومانسي') || t.includes('رومانسية') || t.includes('حب') || t.includes('حريم')) return 'romance';
  if (t.includes('heavy') || t.includes('عمالقة') || t.includes('ثقيل') || t.includes('دراما') || t.includes('فلسف')) return 'heavy';
  if (t.includes('classic') || t.includes('كلاسيك') || t.includes('قديم') || t.includes('سبيستون')) return 'classic';
  if (t.includes('psychological') || t.includes('نفسي') || t.includes('غموض') || t.includes('إثارة') || t.includes('رعب')) return 'psychological';
  if (t.includes('secret') || t.includes('كتمان') || t.includes('سري')) return 'secret';
  if (t.includes('action') || t.includes('أكشن') || t.includes('اكشن') || t.includes('قتال') || t.includes('مغامرات') || t.includes('شونين')) return 'action';
  return inferGenreCategory(genres);
}

export async function processSmartQuery(
  query: string,
  handlers: SmartQueryHandlers
): Promise<{ text: string; actionExecuted?: boolean }> {
  const q = query.toLowerCase().trim();
  const { animeData, addAnime, addMultipleAnime, updateAnimeProgress, updateCategory, deleteAnime, exportData } = handlers;

  // 0. أمر حذف عمل من السجل أو من المشاهدة لاحقاً
  if (q.includes('احذف') || q.includes('حذف') || q.includes('إزالة') || q.includes('ازالة') || q.includes('مسح')) {
    let cleanTitle = query
      .replace(/احذف|حذف|إزالة|ازالة|مسح|أنمي|انمي|من قائمة المشاهدة لاحقاً|من قائمة المشاهدة لاحقا|من المشاهدة لاحقاً|من المشاهدة لاحقا|من قائمة|من السجل|من|قائمة المشاهدة لاحقاً|قائمه المشاهده الاحقا|قائمة المشاهدة|قائمه المشاهده|المشاهدة لاحقاً|المشاهده الاحقا|المشاهدة لاحقا|باسم/gi, '')
      .trim();

    if (deleteAnime && cleanTitle) {
      const deleted = deleteAnime(cleanTitle);
      if (deleted) {
        return {
          text: `🗑️ **تم بنجاح حذف وإزالة أنمي "${deleted.name}" (${deleted.nameEn}) من السجل وقائمتك!**`,
          actionExecuted: true
        };
      }
      return {
        text: `⚠️ لم يتم العثور على أنمي يطابق "${cleanTitle}" في سجلك لحذفه. يرجى التأكد من اسم الأنمي.`,
        actionExecuted: false
      };
    } else if (!cleanTitle) {
      return {
        text: `يرجى تحديد اسم الأنمي المراد حذفه، مثال:\n• **'احذف أنمي Bleach'**\n• **'احذف من المشاهدة لاحقاً أنمي Solo Leveling'**`,
        actionExecuted: false
      };
    }
  }

  // 1. تصدير وتحميل السجل أوفلاين
  if (q.includes('تصدير') || q.includes('تحميل السجل') || q.includes('تنزيل') || q.includes('offline') || q.includes('أوفلاين')) {
    if (exportData) {
      exportData();
    } else {
      const { exportOfflineHTML } = await import('../utils/exportHtml');
      exportOfflineHTML(animeData);
    }
    return {
      text: '💾 **تم تجهيز ملف السجل الشامل (HTML) وتحميله بنجاح!**\nيمكنك الآن فتح الملف في أي وقت بدون إنترنت وتصفح كافة أعمالك وإحصائياتك.',
      actionExecuted: true
    };
  }

  // 2. أمر إضافة عدة أعمال أو عمل مفرد (مثال: أضف You are Ms. Servant و Pseudo Harem للمشاهدة لاحقاً)
  if (q.includes('أضف') || q.includes('اضف') || q.includes('إضافة') || q.includes('اضافة')) {
    const rawAfterAdd = query.replace(/^.*?(أضف|اضف|إضافة|اضافة)\s*/i, '');
    let cleanText = rawAfterAdd
      .replace(/للمشاهدة لاحقاً|للمشاهدة لاحقا|في المشاهدة لاحقاً|في المشاهدة لاحقا|المشاهدة لاحقاً|المشاهدة لاحقا/gi, '')
      .replace(/لقائمة|في قائمة|إلى قائمة|إلى|في/gi, '')
      .replace(/المكتملة|المكتمل|أتابعه|يتابع|حالياً/gi, '')
      .trim();

    // Check if multiple items are listed using ' و ' or ' and ' or ','
    const rawTitles = cleanText
      .split(/\s+و\s+|,|،/i)
      .map(s => s.replace(/أنمي|انمي/gi, '').trim())
      .filter(Boolean);

    let status: AnimeStatus = 'watchlater';
    if (q.includes('مكتمل') || q.includes('أنهيته') || q.includes('انهيته')) {
      status = 'done';
    } else if (q.includes('أتابعه') || q.includes('يتابع') || q.includes('أتابع')) {
      status = 'watching';
    }

    if (rawTitles.length > 1) {
      const preparedItems: Array<Omit<AnimeItem, 'id'>> = [];

      for (const title of rawTitles) {
        const fetchedData = await fetchAnimeDetails(title);
        const cat = detectCategoryFromText(title + ' ' + q, fetchedData?.genres);
        const meta = getAnimeMetadata({
          id: 0,
          name: title,
          nameEn: fetchedData?.nameEn || title,
          status,
          category: cat,
          rating: null,
          episodes: fetchedData?.episodes ?? 0,
          watchedEps: status === 'done' ? (fetchedData?.episodes ?? 0) : 0,
          synopsis: fetchedData?.synopsis || ''
        });

        preparedItems.push({
          name: title,
          nameEn: fetchedData ? fetchedData.nameEn : title,
          status,
          category: cat,
          rating: null,
          globalRating: fetchedData?.rating ?? meta.globalRating,
          episodes: fetchedData ? fetchedData.episodes : 0,
          mediaFormat: fetchedData?.format ?? null,
          episodeMinutes: fetchedData?.episodeMinutes ?? null,
          watchedEps: status === 'done' ? (fetchedData ? fetchedData.episodes : 0) : 0,
          synopsis: fetchedData ? fetchedData.synopsis : 'تمت الإضافة عبر المساعد الذكي.',
          episodeStopped: null,
          imageUrl: fetchedData?.imageUrl || null,
          malId: fetchedData?.malId || null,
          metadataSource: fetchedData?.source ?? null
        });
      }

      if (addMultipleAnime) {
        await addMultipleAnime(preparedItems);
      } else {
        for (const item of preparedItems) {
          await addAnime(item);
        }
      }

      const titlesFormatted = preparedItems.map(p => `• **${p.nameEn}** (${getCategoryMeta(p.category).label})`).join('\n');
      return {
        text: `📦 **تمت إضافة ${preparedItems.length} أعمال أنمي بنجاح إلى المشاهدة لاحقاً والتصنيفات المناسبة:**\n${titlesFormatted}`,
        actionExecuted: true
      };
    } else if (rawTitles.length === 1) {
      const rawTitle = rawTitles[0];
      const fetchedData = await fetchAnimeDetails(rawTitle);
      const cat = detectCategoryFromText(rawTitle + ' ' + q, fetchedData?.genres);
      const meta = getAnimeMetadata({
        id: 0,
        name: rawTitle,
        nameEn: fetchedData?.nameEn || rawTitle,
        status,
        category: cat,
        rating: null,
        episodes: fetchedData?.episodes ?? 0,
        watchedEps: status === 'done' ? (fetchedData?.episodes ?? 0) : 0,
        synopsis: fetchedData?.synopsis || ''
      });

      const newAnimePayload: Omit<AnimeItem, 'id'> = {
        name: rawTitle,
        nameEn: fetchedData ? fetchedData.nameEn : rawTitle,
        status,
        category: cat,
        rating: null,
        globalRating: fetchedData?.rating ?? meta.globalRating,
        episodes: fetchedData ? fetchedData.episodes : 0,
        episodeMinutes: fetchedData?.episodeMinutes ?? null,
        watchedEps: status === 'done' ? (fetchedData ? fetchedData.episodes : 0) : 0,
        synopsis: fetchedData ? fetchedData.synopsis : 'تمت الإضافة التلقائية عبر المساعد الذكي.',
        episodeStopped: null,
        imageUrl: fetchedData?.imageUrl || null,
        malId: fetchedData?.malId || null,
        metadataSource: fetchedData?.source ?? null
      };

      const added = await addAnime(newAnimePayload);
      return {
        text: `✅ **تم التعرّف على الأنمي وإضافته بنجاح!**\n• الاسم: **${added.nameEn}** (${added.name})\n• التصنيف: ${getCategoryMeta(added.category).label}\n• التقييم العالمي: ★ ${added.globalRating || meta.globalRating}/10\n• الحلقات: ${added.episodes} حلقة\n• الحالة: ${STATUSES[added.status].label}`,
        actionExecuted: true
      };
    }
  }

  // 3. أمر نقل وتصنيف أنمي (مثال: صنف Death Note وانقله للقائمة المناسبة أو ابحث عنه وصنفه)
  if (q.includes('صنف') || q.includes('انقل') || q.includes('تصنيف') || q.includes('نقل')) {
    const rawWithoutCmd = query
      .replace(/وصنفه|صنفه|صنفها|صنف|انقله|انقلها|انقل|تصنيف|نقل|أنمي|انمي|إلى قائمة|في قائمة|إلى|في|للقائمة المناسبة|للتصنيف المناسب/gi, ' ')
      .trim();
    const resolvedTitle = resolveAnimeReference(rawWithoutCmd, handlers.lastDiscussedTitle);
    if (!resolvedTitle) {
      return {
        text: 'يرجى كتابة اسم الأنمي الذي تريد تصنيفه (مثال: **صنف My Little Monster**).',
        actionExecuted: false,
      };
    }

    const existing = animeData.find(
      a => a.name.toLowerCase() === resolvedTitle.toLowerCase() ||
        a.nameEn.toLowerCase() === resolvedTitle.toLowerCase() ||
        a.nameEn.toLowerCase().includes(resolvedTitle.toLowerCase())
    );
    const fetchedData = existing ? null : await fetchAnimeDetails(resolvedTitle);
    if (!existing && !fetchedData) {
      return {
        text: `⚠️ لم أتمكن من العثور على أنمي باسم "${resolvedTitle}". تأكد من الاسم الإنجليزي ثم أعد المحاولة.`,
        actionExecuted: false,
      };
    }

    const targetCategory = detectCategoryFromText(
      `${resolvedTitle} ${fetchedData?.synopsis || existing?.synopsis || ''} ${query}`,
      fetchedData?.genres
    );

    if (existing && updateCategory) {
      const updated = await updateCategory(existing.nameEn || existing.name, targetCategory);
      if (updated) {
        return {
          text: `📌 **تم بنجاح تصنيف ونقل أنمي "${updated.name}" إلى قائمة [${getCategoryMeta(updated.category).label}]!**`,
          actionExecuted: true,
        };
      }
    } else if (fetchedData) {
      const added = await addAnime({
        name: fetchedData.nameEn || resolvedTitle,
        nameEn: fetchedData.nameEn || resolvedTitle,
        status: 'watchlater',
        category: targetCategory,
        rating: null,
        globalRating: fetchedData.rating ?? null,
        episodes: fetchedData.episodes > 0 ? fetchedData.episodes : 0,
        mediaFormat: fetchedData.format ?? null,
        episodeMinutes: fetchedData.episodeMinutes ?? null,
        watchedEps: 0,
        synopsis: fetchedData.synopsis || 'تم تصنيفه وإضافته عبر المساعد الذكي.',
        episodeStopped: null,
        imageUrl: fetchedData.imageUrl || null,
        malId: fetchedData.malId || null,
        metadataSource: fetchedData.source ?? null,
      });
      return {
        text: `📌 **تم التعرّف على "${added.nameEn}" وتصنيفه وإضافته إلى قائمة [${getCategoryMeta(added.category).label}]!**\n• الحلقات: ${added.episodes || 'غير معروف'} | التقييم العالمي: ★ ${added.globalRating ?? 'غير متاح'}`,
        actionExecuted: true,
      };
    }
  }

  // 4. أمر تحديث التقدم (مثال: وصلت الحلقة 26 في ون بيس أو أنهيت أنمي Solo Leveling)
  if (
    q.includes('وصلت') ||
    q.includes('حلقة') ||
    q.includes('أنهيت') ||
    q.includes('انهيت') ||
    q.includes('خلصت') ||
    q.includes('تحديث')
  ) {
    const epMatch = q.match(/\d+/);
    const epNum = epMatch ? parseInt(epMatch[0], 10) : null;

    let animeSearch = query
      .replace(/وصلت|الحلقة|حلقة|في|عند|أنمي|انمي|أنهيت|انهيت|خلصت|تحديث|حالة|إلى|اليوم/gi, '')
      .trim();

    if (q.includes('أنهيت') || q.includes('انهيت') || q.includes('خلصت')) {
      const updated = updateAnimeProgress(animeSearch || query, null, 'done');
      if (updated) {
        return {
          text: `🎉 **مبارك إنهاء العمل!**\nتم تحديث حالة **${updated.name}** (${updated.nameEn}) إلى: **مكتمل بالكامل** (شاهدت ${updated.episodes} حلقة).`,
          actionExecuted: true
        };
      }
    } else if (epNum !== null && animeSearch) {
      const updated = updateAnimeProgress(animeSearch, epNum);
      if (updated) {
        return {
          text: `📝 **تم تحديث تقدم المشاهدة!**\nوصلت في **${updated.name}** إلى الحلقة (${epNum}/${updated.episodes}).`,
          actionExecuted: true
        };
      }
    }

    const fallbackUpdated = updateAnimeProgress(query, epNum);
    if (fallbackUpdated) {
      return {
        text: `📝 تم تحديث تقدمك في **${fallbackUpdated.name}** (${fallbackUpdated.watchedEps}/${fallbackUpdated.episodes > 0 ? fallbackUpdated.episodes : 'عدد غير معروف'} حلقة).`,
        actionExecuted: true
      };
    }
  }

  // 4.5 المواسم الجديدة (من نتائج الفحص الآلي)
  if (['موسم', 'مواسم', 'الجديد', 'جديد', 'ينزل', 'نزول', 'موعد', 'يعرض', 'يُعرض'].some(k => q.includes(k))) {
    const withNews = animeData.filter(a => isNewsworthy(a.seasonInfo));
    const checkedCount = animeData.filter(a => a.seasonInfo).length;
    if (checkedCount === 0) {
      return {
        text: '📡 لم يتم فحص المواسم بعد. اضغط زر **"فحص كل الأعمال الآن"** في قسم متتبع المواسم الجديدة، وبعدها اسألني مرة أخرى.',
      };
    }
    if (withNews.length === 0) {
      return { text: `✅ فحصت ${checkedCount} عمل: لا يوجد أي موسم جديد يُعرض أو معلن حالياً.` };
    }
    const order = ['airing', 'upcoming', 'announced', 'hiatus'] as const;
    let text = `📡 **المستجدات في سجلك (${withNews.length} عمل):**\n`;
    for (const kind of order) {
      const group = withNews.filter(a => a.seasonInfo!.kind === kind);
      if (group.length === 0) continue;
      text += `\n**${KIND_LABELS[kind]}:**\n`;
      group.forEach(a => {
        text += `• **${a.name}** — ${describeSeasonInfo(a.seasonInfo!)}\n`;
      });
    }
    return { text };
  }

  // 5. ترشيح أنمي للمشاهدة لاحقاً
  if (q.includes('لاحق') || q.includes('رشح') || q.includes('اقتراح') || q.includes('ماذا اشاهد') || q.includes('ماذا أشاهد') || q.includes('اختر لي')) {
    const laterList = animeData.filter(a => a.status === 'watchlater' || a.category === 'watchlater');
    if (laterList.length > 0) {
      const randomPick = laterList[Math.floor(Math.random() * laterList.length)];
      const meta = getAnimeMetadata(randomPick);
      return {
        text: `🎲 **ترشيح ذكي من قائمتك للمشاهدة لاحقاً:**\n\n📌 **${randomPick.name}** (${randomPick.nameEn})\n⭐ التقييم العالمي: ★ ${randomPick.globalRating || meta.globalRating}/10\n🎯 نسبة التوافق المتوقعة: **${meta.predictedMatch}%**\n🎬 عدد الحلقات: ${randomPick.episodes > 0 ? randomPick.episodes : 'غير معروف'} حلقة\n🎭 الطابع والأجواء: ${meta.toneAndVibe}\n⚡ طبيعة الرتم: ${meta.pacingAdvisory}\n${randomPick.synopsis ? `\n📖 ملخص: ${randomPick.synopsis}` : ''}`,
      };
    }
    return {
      text: "قائمة 'المشاهدة لاحقاً' فارغة حالياً! يمكنك إضافة أعمال جديدة بالقول: 'أضف أنمي [الاسم]'.",
    };
  }

  // 6. الأنميات قيد المتابعة
  if (q.includes('يتابع') || q.includes('اتابع') || q.includes('أتابع') || q.includes('قيد المتابعة')) {
    const watchingList = animeData.filter(a => a.status === 'watching');
    if (watchingList.length > 0) {
      let text = `📺 **الأنميات التي تتابعها حالياً (${watchingList.length} أعمال):**\n`;
      watchingList.forEach(a => {
        text += `• **${a.name}** (${a.watchedEps}/${a.episodes > 0 ? a.episodes : 'عدد غير معروف'} حلقة)${a.episodeStopped ? ` - ${a.episodeStopped}` : ''}\n`;
      });
      return { text };
    }
    return { text: "لا توجد أعمال قيد المتابعة حالياً." };
  }

  // 7. حساب ساعات تصنيف معين
  if (q.includes('ساعة') || q.includes('وقت') || q.includes('ساعات') || q.includes('إحصائيات') || q.includes('احصائيات')) {
    const targetCat = detectCategoryFromText(query);
    const filtered = animeData.filter(a => a.category === targetCat);
    let totalEps = 0;
    filtered.forEach(a => totalEps += (a.watchedEps || 0));
    const getWatchMinutes = (anime: AnimeItem) => {
      const runtime = Number(anime.episodeMinutes);
      return (Number(anime.watchedEps) || 0) * (Number.isFinite(runtime) && runtime >= 1 && runtime <= 300 ? runtime : 23);
    };
    const totalHours = Math.round(filtered.reduce((sum, anime) => sum + getWatchMinutes(anime), 0) / 60);

    const totalAllEps = animeData.reduce((acc, a) => acc + (a.watchedEps || 0), 0);
    const totalAllHours = Math.round(animeData.reduce((sum, anime) => sum + getWatchMinutes(anime), 0) / 60);

    return {
      text: `📊 **إحصائيات السجل:**\n• تصنيف **${getCategoryMeta(targetCat).label}**: ${filtered.length} أعمال | ${totalEps} حلقة (${totalHours} ساعة)\n• الإجمالي الكلي للمشاهدة: **${totalAllEps} حلقة** (~${totalAllHours} ساعة).`
    };
  }

  // 8. أعلى التقييمات
  if (q.includes('تقييم') || q.includes('اعلى') || q.includes('أعلى') || q.includes('أفضل') || q.includes('افضل')) {
    const rated = animeData
      .filter(a => (a.rating !== null && a.rating !== undefined) || (a.globalRating !== null && a.globalRating !== undefined))
      .sort((a, b) => ((b.rating || b.globalRating || 0) - (a.rating || a.globalRating || 0)));

    if (rated.length > 0) {
      let text = `🏆 **أعلى الأنميات تقييماً في سجلك:**\n`;
      rated.slice(0, 5).forEach((a, idx) => {
        text += `${idx + 1}. **${a.name}** (${a.nameEn}): ★ ${a.rating ? `${a.rating} (شخصي)` : `${a.globalRating} (عالمي)`}\n`;
      });
      return { text };
    }
  }

  // إذا كتب المستخدم اسم أنمي مباشرةً (وليس تحية أو طلب مساعدة)، نبحث عنه في السجل ثم عبر الإنترنت
  const isGreeting = /^(مرحبا|اهلا|أهلا|السلام|هلا|hi|hello|help|مساعدة|ساعدني)\b/i.test(q);
  if (!isGreeting && q.length >= 2 && q.length <= 120) {
    const cleanQ = q.toLowerCase();
    const localHit = animeData.find(
      a => a.name.toLowerCase() === cleanQ || a.nameEn.toLowerCase() === cleanQ || a.nameEn.toLowerCase().includes(cleanQ)
    );
    if (localHit) {
      const statusLabel = STATUSES[localHit.status]?.label || localHit.status;
      return {
        text: `📌 **${localHit.name}** (${localHit.nameEn})\n• الحالة: ${statusLabel}\n• الحلقات: ${localHit.watchedEps}/${localHit.episodes || 'غير معروف'}\n• التقييم العالمي: ${localHit.globalRating ? `${localHit.globalRating}/10` : 'غير متاح'} | الشخصي: ${localHit.rating ? `${localHit.rating}/10` : 'لم يُقيّم'}\n• النبذة: ${localHit.synopsis}`,
      };
    }

    const details = await fetchAnimeDetails(q);
    if (details) {
      return {
        text: `🔎 **${details.nameEn}** *(المصدر: ${details.source || 'Jikan'})*\n• النوع: ${details.format || 'TV'} | الحلقات: ${details.episodes > 0 ? details.episodes : 'غير معروف'}${details.episodeMinutes ? ` (${details.episodeMinutes} د/حلقة)` : ''}\n• التقييم العالمي: ${details.rating ? `${details.rating}/10` : 'غير متاح'}\n• النبذة: ${details.synopsis}\n\n💡 لإضافته إلى سجلك اكتب: **أضف ${details.nameEn}**`,
      };
    }
  }

  // الرد الافتراضي التوجيهي
  return {
    text: `أهلاً بك! يمكنك إعطائي أي أمر ذكي مثل:\n• **'أضف أنمي Solo Leveling'** (لجلب بياناته وإضافته لقائمتك)\n• **'أضف You are Ms. Servant و Pseudo Harem للمشاهدة لاحقاً'** (إضافة جماعية ذكية)\n• **'صنف Death Note وانقله للقائمة المناسبة'** (تحليل وتصنيف تلقائي)\n• **'وصلت الحلقة 26 في ون بيس'** (تحديث تقدم المشاهدة)\n• **'أنهيت أنمي Jujutsu Kaisen'** (وضع علامة مكتمل)\n• **'ماذا أشاهد لاحقاً؟'** (ترشيح ذكي بالتشريح والمطابقة)\n• **'تصدير وتحميل السجل أوفلاين'** (تنزيل ملف HTML كامل)`
  };
}

