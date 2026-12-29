import { describe, expect, it } from 'vitest';
import {
  applyProgress,
  applySeasonInfo,
  completeSeasonInAnime,
  findAnimeIndex,
  getTotalEpisodes,
  getTotalWatched,
  mergeInitialItems,
  parseCategory,
  deduplicateSeasonsList,
  sanitizeAndDeduplicate,
  smartAutoCorrectAnimeSeasons,
  updateSeasonEpisodeInAnime,
  updateSeasonTotalEpisodesInAnime,
} from '../src/lib/animeList';
import { analyzeSeasons } from '../src/lib/seasons';
import { anime, node, sequel } from './helpers';
import type { AnimeSeasonProgress } from '../src/types';

describe('findAnimeIndex', () => {
  const list = [
    anime({ id: 1, name: 'بدون اسم إنجليزي', nameEn: '' }),
    anime({ id: 2, name: 'هجوم العمالقة', nameEn: 'Attack on Titan' }),
    anime({ id: 3, name: 'ون بيس', nameEn: 'One Piece' }),
  ];

  it('لا يطابق عملاً اسمه الإنجليزي فارغ (كان يحذف/يعدل العمل الخطأ)', () => {
    expect(findAnimeIndex(list, 'One Piece')).toBe(2);
  });

  it('التطابق الكامل أولاً ثم الجزئي', () => {
    expect(findAnimeIndex(list, 'attack on titan')).toBe(1);
    expect(findAnimeIndex(list, 'titan')).toBe(1);
    expect(findAnimeIndex(list, 'وصلت الحلقة 5 من ون بيس')).toBe(2);
  });

  it('استعلام فارغ أو غير موجود', () => {
    expect(findAnimeIndex(list, '  ')).toBe(-1);
    expect(findAnimeIndex(list, 'Naruto')).toBe(-1);
  });
});

describe('unknown episode totals', () => {
  it('keeps user progress when the provider has not supplied a total count', () => {
    const item = anime({ episodes: 0, watchedEps: 0, status: 'watching' });
    expect(applyProgress(item, 7)).toMatchObject({
      episodes: 0,
      watchedEps: 7,
      status: 'watching',
    });
  });

  it('does not infer that an unknown-count title was fully watched from the done status alone', () => {
    const item = anime({ episodes: 0, watchedEps: 6, status: 'watching' });
    expect(applyProgress(item, undefined, 'done')).toMatchObject({
      episodes: 0,
      watchedEps: 6,
      status: 'done',
    });
  });

  it('clamps progress to a verified total but keeps an unknown total open', () => {
    expect(applyProgress(anime({ episodes: 12 }), 15).watchedEps).toBe(12);
    expect(applyProgress(anime({ episodes: 0 }), 15).watchedEps).toBe(15);
  });
});

describe('season progress synchronization', () => {
  const parts: AnimeSeasonProgress[] = [
    {
      key: 's1', anilistId: 1, title: 'Season 1', format: 'TV', startDate: null,
      status: 'FINISHED', episodes: 12, releasedEpisodes: 12, episodeMinutes: 24,
      watchedEpisodes: 4, includeInSeriesTotal: true, source: 'AniList',
    },
    {
      key: 'movie', anilistId: 2, title: 'Movie', format: 'MOVIE', startDate: null,
      status: 'FINISHED', episodes: 1, releasedEpisodes: 1, episodeMinutes: 100,
      watchedEpisodes: 1, includeInSeriesTotal: false, source: 'AniList',
    },
    {
      key: 's2', anilistId: 3, title: 'Season 2', format: 'TV', startDate: null,
      status: 'RELEASING', episodes: 12, releasedEpisodes: 8, episodeMinutes: 24,
      watchedEpisodes: 0, includeInSeriesTotal: true, source: 'AniList',
    },
  ];

  it('distributes card and assistant progress over counted seasons without changing excluded movies', () => {
    const updated = applyProgress(anime({
      episodes: 24, watchedEps: 4, seasonProgress: parts,
    }), 15);
    expect(updated.watchedEps).toBe(15);
    expect(updated.seasonProgress?.map(part => part.watchedEpisodes)).toEqual([12, 1, 3]);
  });

  it('marks all counted season episodes watched when the known series is marked done', () => {
    const updated = applyProgress(anime({
      episodes: 24, watchedEps: 4, seasonProgress: parts,
    }), null, 'done');
    expect(updated.watchedEps).toBe(24);
    expect(updated.seasonProgress?.map(part => part.watchedEpisodes)).toEqual([12, 1, 12]);
    expect(updated.seasonProgress?.[1].watchedEpisodes).toBe(1);
  });

  it('keeps progress in an unknown-total season instead of dropping it', () => {
    const unknown = [{ ...parts[0], episodes: 0, watchedEpisodes: 0 }];
    const updated = applyProgress(anime({
      episodes: 0, watchedEps: 0, seasonProgress: unknown,
    }), 7);
    expect(updated.watchedEps).toBe(7);
    expect(updated.seasonProgress?.[0].watchedEpisodes).toBe(7);
  });
});

describe('sanitizeAndDeduplicate', () => {
  it('يزيل التكرار ويضمن معرّفات فريدة', () => {
    const out = sanitizeAndDeduplicate([
      anime({ id: 5, nameEn: 'A' }),
      anime({ id: 5, nameEn: 'B' }),
      anime({ id: 9, nameEn: 'a' }),
    ]);
    expect(out.map(a => a.nameEn)).toEqual(['A', 'B']);
    expect(new Set(out.map(a => a.id)).size).toBe(2);
  });

  it('لا يغيّر حالة الأعمال (كان يجبر Kamisama على "مكتمل" مع كل إضافة)', () => {
    const out = sanitizeAndDeduplicate([anime({ nameEn: 'Kamisama Hajimemashita', status: 'watching', watchedEps: 3 })]);
    expect(out[0]).toMatchObject({ status: 'watching', watchedEps: 3 });
  });

  it('المزامنة مع البيانات الأولية تحدث التقييم العالمي فقط عند الطلب', () => {
    const init = [anime({ nameEn: 'X', globalRating: 9.1, category: 'heavy' })];
    const saved = [anime({ nameEn: 'X', globalRating: 7, category: 'watchlater', status: 'watchlater', rating: 8 })];
    expect(sanitizeAndDeduplicate(saved)[0].globalRating).toBe(7);
    expect(sanitizeAndDeduplicate(saved, init)[0]).toMatchObject({ globalRating: 9.1, category: 'heavy', rating: null });
  });
});

describe('mergeInitialItems', () => {
  it('يضيف الجديد ويتجاهل المحذوف', () => {
    const saved = [anime({ name: 'أ', nameEn: 'A' })];
    const initial = [
      anime({ name: 'أ', nameEn: 'A' }),
      anime({ name: 'ب', nameEn: 'B' }),
      anime({ name: 'محذوف', nameEn: 'Deleted' }),
    ];
    const out = mergeInitialItems(saved, initial, a => a.nameEn === 'Deleted');
    expect(out.map(a => a.nameEn)).toEqual(['A', 'B']);
  });
});

describe('applyProgress', () => {
  const base = anime({ episodes: 24, watchedEps: 0, status: 'watchlater' });
  it('تحديث الحلقة يجعل الحالة "يتابع"', () => {
    expect(applyProgress(base, 5)).toMatchObject({ watchedEps: 5, status: 'watching' });
  });
  it('الوصول للنهاية ⇐ مكتمل', () => {
    expect(applyProgress(base, 30)).toMatchObject({ watchedEps: 24, status: 'done', episodeStopped: null });
  });
  it('تحديد الحالة يدوياً', () => {
    expect(applyProgress(base, null, 'done')).toMatchObject({ watchedEps: 24, status: 'done' });
    expect(applyProgress(anime({ watchedEps: 4 }), null, 'paused').status).toBe('paused');
  });
});

describe('parseCategory', () => {
  it.each([
    ['أكشن', 'action'],
    ['romance', 'romance'],
    ['المشاهدة لاحقاً', 'watchlater'],
    ['غموض', 'mystery'],
    ['رياضي', 'sports'],
    ['فانتازيا', 'fantasy'],
    ['طي الكتمان', 'secret'],
    ['شيء غريب', 'شيء غريب'],
  ])('%s ⇐ %s', (input, expected) => expect(parseCategory(input)).toBe(expected));

  it('preserves unknown and Arabic dynamic category values', () => {
    const items = sanitizeAndDeduplicate([
      anime({ id: 1, nameEn: 'Custom Genre', category: 'رياضة' }),
      anime({ id: 2, nameEn: 'Unclassified Genre', category: 'misc' }),
    ]);
    expect(items.map(item => item.category)).toEqual(['رياضة', 'misc']);
  });
});

describe('applySeasonInfo', () => {
  it('يحدث nextRelease من نتيجة الفحص', () => {
    const s2 = node({ title: 'S2', status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 1, day: null } });
    const info = analyzeSeasons(node({ id: 42, relations: { edges: [sequel(s2)] } }));
    const out = applySeasonInfo(anime({}), info);
    expect(out.anilistId).toBe(42);
    expect(out.nextRelease).toMatchObject({ title: 'S2', date: 'يناير 2027' });
  });

  it('لا يمسح الإدخال اليدوي إذا لم يُعثر على العمل', () => {
    const manual = { type: 'موسم مرتقب', title: 'الموسم الخامس', date: 'أكتوبر 2026' };
    const out = applySeasonInfo(anime({ nextRelease: manual }), analyzeSeasons(null));
    expect(out.nextRelease).toEqual(manual);
    expect(out.seasonInfo?.kind).toBe('not_found');
  });

  it('مكتمل ⇐ يزيل بطاقة الإصدار القديمة', () => {
    const out = applySeasonInfo(anime({ nextRelease: { type: 'x', title: 'y', date: 'z' } }), analyzeSeasons(node({})));
    expect(out.nextRelease).toBeNull();
  });

  it('يرصد الموسم الجديد ويضيفه تلقائياً لقائمة المواسم مع فصل الحلقات وحساب الإجمالي', () => {
    const s2Node = node({ id: 200, title: 'Attack on Titan Season 2', episodes: 12, status: 'FINISHED' });
    const rootNode = node({ id: 100, title: 'Attack on Titan Season 1', episodes: 25, relations: { edges: [sequel(s2Node)] } });
    const info = analyzeSeasons(rootNode);

    const baseAnime = anime({
      id: 1,
      name: 'هجوم العمالقة',
      nameEn: 'Attack on Titan',
      episodes: 25,
      watchedEps: 25,
      status: 'done',
    });

    const out = applySeasonInfo(baseAnime, info);
    expect(out.seasons).toBeDefined();
    expect(out.seasons?.length).toBe(2);
    // الموسم الأول محتفظ بحلقاته السابقة
    expect(out.seasons?.[0].title).toBe('الموسم 1');
    expect(out.seasons?.[0].watchedEps).toBe(25);
    // الموسم الثاني مضاف تلقائياً بحلقات منفصلة
    expect(out.seasons?.[1].title).toBe('Attack on Titan Season 2');
    expect(out.seasons?.[1].episodes).toBe(12);
    expect(out.seasons?.[1].watchedEps).toBe(0);
    // إجمالي الحلقات تم تحديثه
    expect(out.episodes).toBe(37); // 25 + 12
    expect(out.watchedEps).toBe(25);
  });
});

describe('Multi-season helpers', () => {
  it('updateSeasonEpisodeInAnime يحدث الموسم المطلوب ويحدث إجمالي العمل', () => {
    const item = anime({
      id: 1,
      episodes: 37,
      watchedEps: 25,
      seasons: [
        { id: 's1', title: 'الموسم 1', episodes: 25, watchedEps: 25 },
        { id: 's2', title: 'الموسم 2', episodes: 12, watchedEps: 0 },
      ],
    });

    const updated = updateSeasonEpisodeInAnime(item, 's2', 5);
    expect(updated.seasons?.[1].watchedEps).toBe(5);
    expect(getTotalWatched(updated)).toBe(30);
    expect(getTotalEpisodes(updated)).toBe(37);
    expect(updated.status).toBe('watching');
  });

  it('completeSeasonInAnime يكمل موسم محدد بنقرة واحدة', () => {
    const item = anime({
      id: 1,
      episodes: 37,
      watchedEps: 25,
      seasons: [
        { id: 's1', title: 'الموسم 1', episodes: 25, watchedEps: 25 },
        { id: 's2', title: 'الموسم 2', episodes: 12, watchedEps: 0 },
      ],
    });

    const completed = completeSeasonInAnime(item, 's2');
    expect(completed.seasons?.[1].watchedEps).toBe(12);
    expect(getTotalWatched(completed)).toBe(37);
    expect(completed.status).toBe('done');
  });

  it('updateSeasonTotalEpisodesInAnime يصحح إجمالي حلقات الموسم ويعيد احتساب إجمالي العمل بدقة', () => {
    const item = anime({
      id: 1,
      episodes: 101, // خطأ: كان مجموع المواسم + إضافة خاطئة
      watchedEps: 89,
      seasons: [
        { id: 's1', title: 'الموسم 1', episodes: 89, watchedEps: 89 }, // حلقات الموسم الأول كانت خطأ 89
        { id: 's2', title: 'الموسم 2', episodes: 12, watchedEps: 0 },
      ],
    });

    // تصحيح حلقات الموسم الأول إلى 25 حلقة
    const corrected = updateSeasonTotalEpisodesInAnime(item, 's1', 25);
    expect(corrected.seasons?.[0].episodes).toBe(25);
    expect(corrected.seasons?.[0].watchedEps).toBe(25);
    // إجمالي العمل أصبح 25 + 12 = 37 بدلاً من 101
    expect(corrected.episodes).toBe(37);
    expect(corrected.watchedEps).toBe(25);
  });

  it('يصحح حلقات الموسم الأول تلقائياً عند فحص العمل إذا كانت مسجلة بمجموع المواسم', () => {
    const s2Node = node({ id: 202, title: 'Attack on Titan Season 2', episodes: 12, status: 'FINISHED' });
    const rootNode = node({ id: 101, title: 'Attack on Titan Season 1', episodes: 25, relations: { edges: [sequel(s2Node)] } });
    const info = analyzeSeasons(rootNode);

    // لنفترض أن العمل كان مسجلاً خطأ بـ 89 حلقة (مجموع كل المواسم)
    const baseAnime = anime({
      id: 1,
      name: 'عمل تجريبي',
      nameEn: 'Custom Test Anime',
      episodes: 89, // مجموع كل المواسم بالخطأ
      watchedEps: 25,
      status: 'watching',
    });

    const out = applySeasonInfo(baseAnime, info);
    expect(out.seasons).toBeDefined();
    expect(out.seasons?.length).toBe(2);
    // تم تصحيح حلقات الموسم الأول من 89 إلى 25 بناءً على rootEpisodes من الفحص
    expect(out.seasons?.[0].episodes).toBe(25);
    expect(out.seasons?.[1].episodes).toBe(12);
    // الإجمالي تم تصحيحه ليكون 25 + 12 = 37 وليس 89 + 12 = 101!
    expect(out.episodes).toBe(37);
  });

  it('deduplicateSeasonsList يمنع التكرار المزدوج للمواسم المتطابقة في الرقم أو المعرف', () => {
    const rawSeasons = [
      { id: 's1', title: 'الموسم 1', episodes: 25, watchedEps: 25 },
      { id: 's2_ar', title: 'الموسم 2', episodes: 12, watchedEps: 6 },
      { id: 's2_en', title: 'Attack on Titan Season 2', episodes: 12, watchedEps: 0 }, // مكرر بالإنجليزية
      { id: 's3', title: 'الموسم 3', episodes: 22, watchedEps: 0 },
    ];

    const deduped = deduplicateSeasonsList(rawSeasons);
    expect(deduped.length).toBe(3);
    expect(deduped[0].title).toBe('الموسم 1');
    expect(deduped[1].title).toBe('الموسم 2');
    expect(deduped[1].watchedEps).toBe(6);
    expect(deduped[2].title).toBe('الموسم 3');
  });

  it('لا يكرر المواسم عند فحص عمل يمتلك مواسمه كاملة مسبقاً', () => {
    const s2Node = node({ id: 200, title: 'Attack on Titan Season 2', episodes: 12, status: 'FINISHED' });
    const s3Node = node({ id: 300, title: 'Attack on Titan Season 3', episodes: 22, status: 'FINISHED' });
    const rootNode = node({
      id: 100,
      title: 'Attack on Titan',
      episodes: 25,
      relations: { edges: [sequel(s2Node), sequel(s3Node)] },
    });
    const info = analyzeSeasons(rootNode);

    // العمل يمتلك مسبقاً المواسم الثلاثة
    const multiAnime = anime({
      id: 1,
      name: 'هجوم العمالقة',
      nameEn: 'Attack on Titan',
      episodes: 59,
      watchedEps: 59,
      seasons: [
        { id: 's1', title: 'الموسم 1', episodes: 25, watchedEps: 25 },
        { id: 's2', title: 'الموسم 2', episodes: 12, watchedEps: 12 },
        { id: 's3', title: 'الموسم 3', episodes: 22, watchedEps: 22 },
      ],
    });

    const out = applySeasonInfo(multiAnime, info);
    // لم تتم مضاعفة المواسم أو إضافة نسخ إنجليزية مكررة
    expect(out.seasons?.length).toBe(3);
    expect(out.episodes).toBe(59);
  });

  describe('smartAutoCorrectAnimeSeasons (نموذج التصحيح الذكي للمواسم)', () => {
    it('يصحح حلقات الموسم الأول لبليتش ويستبدل الأرقام بالتسميات الرسمية مع الحفاظ التام على المشاهدة', () => {
      const bleachBefore = anime({
        id: 7,
        name: 'بليتش',
        nameEn: 'Bleach',
        status: 'watching',
        episodes: 406,
        watchedEps: 406,
        seasons: [
          { id: 's1', title: 'الموسم 1', episodes: 406, watchedEps: 406 }, // خطأ مجموع كل السلسلة
        ],
      });

      const corrected = smartAutoCorrectAnimeSeasons(bleachBefore);
      expect(corrected.seasons).toBeDefined();
      expect(corrected.seasons?.length).toBe(4);
      // تصحيح الموسم الأول
      expect(corrected.seasons?.[0].episodes).toBe(366);
      expect(corrected.seasons?.[0].title).toContain('السلسلة الأصلية');
      // المواسم اللاحقة أضيفت بتسمياتها الرسمية
      expect(corrected.seasons?.[1].episodes).toBe(13);
      expect(corrected.seasons?.[1].title).toContain('حرب الألف سنة الدموية');
      expect(corrected.seasons?.[2].episodes).toBe(13);
      expect(corrected.seasons?.[3].episodes).toBe(14);
      // إجمالي حلقات العمل 366 + 13 + 13 + 14 = 406
      expect(corrected.episodes).toBe(406);
      // الحفاظ التام على تقدم المشاهدة (406 حلقة) دون أي فقدان
      expect(corrected.watchedEps).toBe(406);
      expect(corrected.seasons?.[0].watchedEps).toBe(366);
      expect(corrected.seasons?.[1].watchedEps).toBe(13);
      expect(corrected.seasons?.[2].watchedEps).toBe(13);
      expect(corrected.seasons?.[3].watchedEps).toBe(14);
    });

    it('يدمج المواسم المكررة لسولو ليفلينج ويحافظ على تقدم المشاهدة ويضع التسمية الرسمية', () => {
      const soloDuplicate = anime({
        id: 20,
        name: 'سولو ليفلينج',
        nameEn: 'Solo Leveling',
        status: 'watching',
        episodes: 38,
        watchedEps: 17,
        seasons: [
          { id: 's1', title: 'الموسم 1', episodes: 12, watchedEps: 12 },
          { id: 's2_generic', title: 'الموسم 2', episodes: 13, watchedEps: 5 },
          { id: 's2_arc', title: 'سولو ليفلينج: النهوض من الظلال (Arise from the Shadow)', episodes: 13, watchedEps: 0 },
        ],
      });

      const corrected = smartAutoCorrectAnimeSeasons(soloDuplicate);
      // تم دمج الموسم الثاني ومنع التكرار المزدوج
      expect(corrected.seasons?.length).toBe(2);
      expect(corrected.seasons?.[0].title).toContain('سولو ليفلينج');
      expect(corrected.seasons?.[1].title).toBe('سولو ليفلينج: النهوض من الظلال (Arise from the Shadow)');
      // تم دمج المشاهدة (5 حلقات للموسم الثاني) بدلاً من تصفيره
      expect(corrected.seasons?.[1].watchedEps).toBe(5);
      expect(corrected.episodes).toBe(25);
      expect(corrected.watchedEps).toBe(17);
    });
  });
});

