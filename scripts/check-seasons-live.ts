/**
 * فحص حي لكل أعمال البيانات الأولية مقابل AniList (للتحقق اليدوي).
 * التشغيل: npx tsx scripts/check-seasons-live.ts [limit]
 */
import { INITIAL_ANIME_DATA } from '../src/data/initialAnime';
import { checkSeasons } from '../src/services/anilist';
import { describeSeasonInfo, KIND_LABELS } from '../src/lib/seasons';

// نفس قاعدة التطبيق: أعمال "طي الكتمان" لا تُفحص
const isCheckable = (a: { category: string; name: string; nameEn: string }) =>
  a.category !== 'secret' && !!(a.nameEn || a.name);

const limit = Number(process.argv[2]) || INITIAL_ANIME_DATA.length;
const targets = INITIAL_ANIME_DATA.filter(isCheckable).slice(0, limit).map(a => ({
  key: a.id,
  title: a.nameEn || a.name,
  malId: a.malId ?? null,
}));

const started = Date.now();
const results = await checkSeasons(targets, {
  onProgress: (d, t) => process.stderr.write(`\r${d}/${t}`),
});
process.stderr.write('\n');

const byId = new Map(INITIAL_ANIME_DATA.map(a => [a.id, a]));
for (const r of results) {
  const a = byId.get(r.key)!;
  console.log(
    [a.nameEn, '→', r.info.matchedTitle ?? '-', '|', KIND_LABELS[r.info.kind], '|', describeSeasonInfo(r.info)].join(' ')
  );
}
console.error(`done in ${Math.round((Date.now() - started) / 1000)}s`);
