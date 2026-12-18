import { AnimeItem } from '../types';

/**
 * Verified episode-count overrides for the initial personal ledger.
 * This is intentionally conservative: ongoing series show their known count separately
 * from the number released; we do not invent a final episode count for unbounded series.
 * Last verified: 2026-10-23 (Asia/Dubai). Re-check these references when refreshing this table.
 */
export interface VerifiedEpisodeAudit {
  aliases: string[];
  episodes: number;
  releasedEpisodes: number;
  sourceLabel: string;
  sourceUrl: string;
  note: string;
}

export const VERIFIED_EPISODE_AUDITS: VerifiedEpisodeAudit[] = [
  {
    aliases: ['Bleach'],
    episodes: 416,
    releasedEpisodes: 415,
    sourceLabel: 'Bleach official on-air schedule',
    sourceUrl: 'https://bleach-anime.com/onair/',
    note: '366 حلقة للسلسلة الأصلية + 49 حلقة منشورة من حرب الألف سنة حتى 23 أكتوبر 2026؛ الحلقة 50 معلنة في 26 أكتوبر.',
  },
  {
    aliases: ['One Piece'],
    episodes: 1180,
    releasedEpisodes: 1180,
    sourceLabel: 'One Piece official episode guide',
    sourceUrl: 'https://one-piece.com/anime/',
    note: '1180 هو أحدث رقم حلقة منشور في المصدر الرسمي؛ لا يوجد إجمالي نهائي معروف للسلسلة المستمرة.',
  },
  {
    aliases: ['Detective Conan'],
    episodes: 1217,
    releasedEpisodes: 1217,
    sourceLabel: 'TheTVDB Detective Conan episode list',
    sourceUrl: 'https://thetvdb.com/series/detective-conan',
    note: '1217 حلقة في قائمة المصدر كما ظهرت في أكتوبر 2026؛ أعداد الحلقات الخاصة غير المرقمة قد تختلف حسب قاعدة البيانات.',
  },
  {
    aliases: ['Jujutsu Kaisen'],
    episodes: 59,
    releasedEpisodes: 59,
    sourceLabel: 'Jujutsu Kaisen official episode news',
    sourceUrl: 'https://jujutsukaisen.jp/news/20260319_04.php',
    note: 'الحلقة 59 هي خاتمة الموسم الثالث. أُعلن عن الجزء التالي، لكن عدد حلقاته غير مؤكد؛ لا نحسب حلقات مستقبلية غير محددة.',
  },
  {
    aliases: ['Demon Slayer'],
    episodes: 63,
    releasedEpisodes: 63,
    sourceLabel: 'TV episode guide / Ufotable arc list',
    sourceUrl: 'https://fictionunits.com/converters/demon-slayer-arc-episodes/',
    note: '63 حلقة تلفزيونية حتى تدريب الهاشيرا (26+7+11+11+8). الأفلام السينمائية لا تُحسب كحلقات تلفزيونية إضافية.',
  },
  {
    aliases: ['Spy x Family', 'Spy × Family'],
    episodes: 50,
    releasedEpisodes: 50,
    sourceLabel: 'TVmaze / episode list',
    sourceUrl: 'https://www.tvmaze.com/shows/59698/spyfamily/episodes',
    note: '50 حلقة تلفزيونية عبر ثلاثة مواسم رسمية: الموسم الأول من جزأين (12+13)، الموسم الثاني 12، الموسم الثالث 13. الفيلم وCode: White لا يُحسبان حلقات تلفزيونية.',
  },
  {
    aliases: ['Kusuriya no Hitorigoto'],
    episodes: 72,
    releasedEpisodes: 51,
    sourceLabel: 'Official Apothecary Diaries on-air page',
    sourceUrl: 'https://kusuriyanohitorigoto.jp/season3/onair/',
    note: '48 حلقة من أول موسمين + 24 مخططة للموسم الثالث المقسوم إلى جزأين. في صباح 23 أكتوبر 2026 كان 3 من الجزء الأول قد صدرت؛ الحلقة الرابعة مجدولة لاحقاً في اليوم نفسه بتوقيت المنطقة.',
  },
  {
    aliases: ['Frieren', 'Frieren: Beyond Journey\'s End'],
    episodes: 38,
    releasedEpisodes: 38,
    sourceLabel: 'Crunchyroll Season 2 finale / overall episode 38',
    sourceUrl: 'https://www.crunchyroll.com/pl/news/features/2026/3/28/frieren-season-2-ep-10-recap',
    note: 'الموسم الأول 28 حلقة والموسم الثاني 10 حلقات؛ الحلقة 38 خاتمة الموسم الثاني.',
  },
  {
    aliases: ['Classroom of the Elite'],
    episodes: 54,
    releasedEpisodes: 54,
    sourceLabel: 'KADOKAWA official animation portal',
    sourceUrl: 'https://kadokawa-anime.com/titles/entry-180.html',
    note: '38 حلقة للمواسم الثلاثة الأولى + 16 حلقة للموسم الرابع، الذي انتهى عرضه قبل تاريخ هذا التدقيق.',
  },
  {
    aliases: ['Blue Box', 'Ao no Hako'],
    episodes: 37,
    releasedEpisodes: 28,
    sourceLabel: 'Blue Box season episode list',
    sourceUrl: 'https://en.wikipedia.org/wiki/List_of_Blue_Box_episodes',
    note: '25 حلقة في الموسم الأول + 12 مخططة للموسم الثاني. حتى 23 أكتوبر 2026 كانت 3 حلقات من الموسم الثاني قد صدرت؛ الحلقة 4 مجدولة في 25 أكتوبر.',
  },
  {
    aliases: ['Gachiakuta'],
    episodes: 24,
    releasedEpisodes: 24,
    sourceLabel: 'Gachiakuta official episode guide',
    sourceUrl: 'https://www.gachiakuta-anime.com/story/',
    note: 'المصدر الرسمي يعرض الحلقات 1–24 للموسم الأول.',
  },
  {
    aliases: ['WIND BREAKER'],
    episodes: 25,
    releasedEpisodes: 25,
    sourceLabel: 'WIND BREAKER official episode guide',
    sourceUrl: 'https://windbreaker-anime.com/episode/',
    note: '13 حلقة للموسم الأول و12 للثاني، أي 25 إجمالاً.',
  },
  {
    aliases: ['My Hero Academia'],
    episodes: 170,
    releasedEpisodes: 170,
    sourceLabel: 'My Hero Academia official final episode guide',
    sourceUrl: 'https://heroaca.com/episodes/final/',
    note: 'الحلقة النهائية الرسمية تحمل الرقم 170.',
  },
  {
    aliases: ['Dr. STONE', 'Dr Stone'],
    episodes: 95,
    releasedEpisodes: 95,
    sourceLabel: 'Dr. STONE final episode recap / episode total',
    sourceUrl: 'https://animecorner.me/dr-stone-anime-ends-after-seven-years-and-95-episodes/',
    note: '95 مادة متحركة: 94 حلقة تلفزيونية منتظمة + حلقة Ryusui الخاصة.',
  },
  {
    aliases: ['OSHI NO KO', "Oshi no Ko"],
    episodes: 35,
    releasedEpisodes: 35,
    sourceLabel: 'KADOKAWA official animation portal',
    sourceUrl: 'https://kadokawa-anime.com/titles/entry-183.html',
    note: '11 حلقة للموسم الثالث بالإضافة إلى الموسمين السابقين؛ المجموع الحالي 35 حلقة.',
  },
  {
    aliases: ['Golden Kamuy'],
    episodes: 62,
    releasedEpisodes: 62,
    sourceLabel: 'TheTVDB Golden Kamuy episode list',
    sourceUrl: 'https://thetvdb.com/series/golden-kamuy',
    note: '12+12+12+13+13 عبر المواسم الخمسة، بما فيها الموسم الختامي الذي انتهى في مارس 2026.',
  },
  {
    aliases: ['Tokyo Revengers'],
    episodes: 63,
    releasedEpisodes: 53,
    sourceLabel: 'TheTVDB / current season schedule',
    sourceUrl: 'https://thetvdb.com/series/tokyo-revengers/seasons/official/4',
    note: 'إجمالي مخطط 63 حلقة (24+13+13+13). حتى 23 أكتوبر 2026 كانت أول 3 حلقات من الموسم الرابع قد صدرت؛ الرابعة مجدولة في 24 أكتوبر.',
  },
];

function titleKey(value: string | null | undefined): string {
  return (value || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/×/g, 'x')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const AUDIT_BY_TITLE = new Map<string, VerifiedEpisodeAudit>();
for (const audit of VERIFIED_EPISODE_AUDITS) {
  for (const alias of audit.aliases) AUDIT_BY_TITLE.set(titleKey(alias), audit);
}

export function getVerifiedEpisodeAudit(item: Pick<AnimeItem, 'name' | 'nameEn'>): VerifiedEpisodeAudit | null {
  return AUDIT_BY_TITLE.get(titleKey(item.nameEn)) || AUDIT_BY_TITLE.get(titleKey(item.name)) || null;
}

/**
 * Apply the verified correction table to an older localStorage record exactly once per title.
 * We never overwrite a user's manually edited season breakdown, and we preserve status/ratings.
 * Only clamp watched episodes when the previous number is impossible for the corrected total.
 */
export function applyVerifiedEpisodeAudits(items: AnimeItem[]): AnimeItem[] {
  return items.map(item => {
    const audit = getVerifiedEpisodeAudit(item);
    if (!audit || item.seasonProgress?.length) return item;

    // Old seed records already carry the one-time audit timestamp, but predate the human-readable
    // source-label field. Enrich audit metadata without changing their counts or personal progress.
    if (item.episodeAuditAt) {
      if (item.episodeAuditSourceLabel && item.episodeAuditSourceUrl) return item;
      return {
        ...item,
        episodeAuditSourceLabel: item.episodeAuditSourceLabel || audit.sourceLabel,
        episodeAuditSourceUrl: item.episodeAuditSourceUrl || audit.sourceUrl,
        // A missing source label identifies an older seeded audit note, so refresh that note from the corrected audit table.
        episodeAuditNote: item.episodeAuditSourceLabel
          ? (item.episodeAuditNote || audit.note)
          : audit.note,
      };
    }

    const watchedEps = Math.min(
      audit.episodes,
      Math.max(0, Math.trunc(Number(item.watchedEps) || 0)),
    );
    return {
      ...item,
      episodes: audit.episodes,
      releasedEpisodes: audit.releasedEpisodes,
      watchedEps,
      episodeAuditAt: '2026-10-23T00:00:00.000Z',
      episodeAuditSourceLabel: audit.sourceLabel,
      episodeAuditSourceUrl: audit.sourceUrl,
      episodeAuditNote: audit.note,
    };
  });
}
