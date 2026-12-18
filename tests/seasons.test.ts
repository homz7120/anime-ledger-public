import { describe, expect, it } from 'vitest';
import {
  analyzeSeasons,
  attachRelations,
  collectSequels,
  daysUntil,
  describeSeasonInfo,
  formatArabicDate,
  normalizeTitle,
  pickBestMatch,
  cleanSearchQuery,
} from '../src/lib/seasons';
import { node, rel, sequel } from './helpers';

const NOW = new Date('2026-10-10T00:00:00Z');

describe('pickBestMatch', () => {
  it('يفضل التطابق الكامل الأكثر شعبية (Hunter x Hunter 2011)', () => {
    const old = node({ id: 136, title: 'Hunter x Hunter', popularity: 135_000 });
    const v2011 = node({ id: 11061, title: 'Hunter x Hunter (2011)', popularity: 847_000 });
    expect(pickBestMatch('Hunter x Hunter', [old, v2011])?.id).toBe(11061);
  });

  it('لا يختار عملاً مغموراً تطابق اسمه البديل فقط (Demon Slayer ≠ Onigiri)', () => {
    const onigiri = node({ id: 1, title: 'Onigiri', format: 'TV_SHORT', popularity: 9000, synonyms: ['Demon Slayer'] });
    const kny = node({ id: 2, title: 'Demon Slayer: Kimetsu no Yaiba', popularity: 1_000_000 });
    expect(pickBestMatch('Demon Slayer', [onigiri, kny])?.id).toBe(2);
  });

  it('التطابق الكامل للعنوان الرسمي يفوز على الأشهر الذي يبدأ بنفس الاسم', () => {
    const thunder = node({ id: 1, title: 'THUNDER', popularity: 500 });
    const thunder3 = node({ id: 2, title: 'Thunder 3', popularity: 20_000 });
    expect(pickBestMatch('Thunder', [thunder3, thunder])?.id).toBe(1);
  });

  it('يتجاهل ما بين الأقواس عند المقارنة (JoJo TV)', () => {
    const ova = node({ id: 1, title: "JoJo's Bizarre Adventure", format: 'OVA', popularity: 47_000 });
    const tv = node({ id: 2, title: "JoJo's Bizarre Adventure (TV)", popularity: 480_000 });
    expect(pickBestMatch("JoJo's Bizarre Adventure", [ova, tv])?.id).toBe(2);
  });

  it('يرجع null لقائمة فارغة', () => {
    expect(pickBestMatch('x', [])).toBeNull();
  });

  it('normalizeTitle', () => {
    expect(normalizeTitle('HUNTER×HUNTER (2011)')).toBe('hunter x hunter');
  });
});

describe('collectSequels / attachRelations', () => {
  it('يجمع السلسلة ويبلغ عن العقد غير المكتملة', () => {
    const s3 = node({ id: 3, relations: undefined });
    const s2 = node({ id: 2, relations: { edges: [sequel(s3)] } });
    const root = node({ id: 1, relations: { edges: [sequel(s2), rel('PREQUEL', node({ id: 99 }))] } });
    const r = collectSequels(root);
    expect(r.sequels.map(n => n.id)).toEqual([2, 3]);
    expect(r.unresolvedIds).toEqual([3]);
  });

  it('يتجاهل المانغا والموسيقى لكن يمر عبر الحلقات الخاصة', () => {
    const s3 = node({ id: 3 });
    const special = node({ id: 2, format: 'SPECIAL', relations: { edges: [sequel(s3)] } });
    const manga = node({ id: 5, format: 'MANGA' });
    const root = node({ id: 1, relations: { edges: [sequel(special), sequel(manga)] } });
    expect(collectSequels(root).sequels.map(n => n.id).sort()).toEqual([2, 3]);
  });

  it('يملأ كل نسخ نفس العقدة (فرعان يؤديان لنفس الموسم)', () => {
    const copyA = node({ id: 7, relations: undefined });
    const copyB = node({ id: 7, relations: undefined });
    const movie = node({ id: 5, format: 'MOVIE', relations: { edges: [sequel(copyA)] } });
    const tv = node({ id: 6, relations: { edges: [sequel(copyB)] } });
    const root = node({ id: 1, relations: { edges: [sequel(movie), sequel(tv)] } });
    const s8 = node({ id: 8, status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 1, day: null } });
    attachRelations(root, new Map([[7, node({ id: 7, relations: { edges: [sequel(s8)] } })]]));
    expect(collectSequels(root).unresolvedIds).toEqual([]);
    expect(analyzeSeasons(root, NOW).title).toBe(s8.title.english);
  });
});

describe('analyzeSeasons', () => {
  it('not_found', () => {
    expect(analyzeSeasons(null, NOW).kind).toBe('not_found');
  });

  it('العمل نفسه يُعرض الآن مع الحلقة القادمة', () => {
    const root = node({ status: 'RELEASING', nextAiringEpisode: { episode: 1181, airingAt: 1791640800 } });
    const info = analyzeSeasons(root, NOW);
    expect(info).toMatchObject({ kind: 'airing', isSelf: true, nextEpisode: 1181 });
    expect(describeSeasonInfo(info, NOW)).toContain('الحلقة 1181');
  });

  it('موسم لاحق يُعرض الآن', () => {
    const s2 = node({ title: 'Black Clover Season 2', status: 'RELEASING', startDate: { year: 2026, month: 10, day: 3 } });
    const info = analyzeSeasons(node({ relations: { edges: [sequel(s2)] } }), NOW);
    expect(info).toMatchObject({ kind: 'airing', isSelf: false, title: 'Black Clover Season 2' });
  });

  it('موعد قادم: يختار الأقرب ويحسب الأيام', () => {
    const far = node({ title: 'S4', status: 'NOT_YET_RELEASED', startDate: { year: 2028, month: 1, day: null } });
    const near = node({ title: 'S3', status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 1, day: 5 }, relations: { edges: [sequel(far)] } });
    const info = analyzeSeasons(node({ relations: { edges: [sequel(near)] } }), NOW);
    expect(info).toMatchObject({ kind: 'upcoming', title: 'S3', date: '2027-01-05' });
    expect(daysUntil(info.date, NOW)).toBe(87);
    expect(describeSeasonInfo(info, NOW)).toContain('5 يناير 2027');
  });

  it('معلن بدون شهر ⇐ announced', () => {
    const s = node({ title: 'Final', status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: null, day: null } });
    const info = analyzeSeasons(node({ relations: { edges: [sequel(s)] } }), NOW);
    expect(info.kind).toBe('announced');
    expect(describeSeasonInfo(info, NOW)).toContain('2027');
  });

  it('متوقف مؤقتاً', () => {
    const s = node({ status: 'HIATUS' });
    expect(analyzeSeasons(node({ relations: { edges: [sequel(s)] } }), NOW).kind).toBe('hiatus');
  });

  it('مكتمل: يذكر آخر جزء صادر', () => {
    const s3 = node({ title: 'Final Season', startDate: { year: 2023, month: 3, day: 1 } });
    const s2 = node({ title: 'S2', startDate: { year: 2017, month: 4, day: 1 }, relations: { edges: [sequel(s3)] } });
    const info = analyzeSeasons(node({ startDate: { year: 2013, month: 4, day: 1 }, relations: { edges: [sequel(s2)] } }), NOW);
    expect(info).toMatchObject({ kind: 'finished', sequelCount: 2, latestTitle: 'Final Season', latestDate: '2023-03-01' });
  });

  it('حلقة خاصة قادمة لا تغطي على موسم رئيسي قادم', () => {
    const tv = node({ title: 'TV S2', status: 'NOT_YET_RELEASED', startDate: { year: 2027, month: 4, day: null } });
    const sp = node({ title: 'Recap', format: 'SPECIAL', status: 'NOT_YET_RELEASED', startDate: { year: 2026, month: 12, day: 1 } });
    const info = analyzeSeasons(node({ relations: { edges: [sequel(sp), sequel(tv)] } }), NOW);
    expect(info.title).toBe('TV S2');
  });
});

describe('formatArabicDate', () => {
  it('يدعم السنة فقط والشهر واليوم', () => {
    expect(formatArabicDate('2027')).toBe('2027');
    expect(formatArabicDate('2027-10')).toBe('أكتوبر 2027');
    expect(formatArabicDate('2026-10-03')).toBe('3 أكتوبر 2026');
    expect(formatArabicDate(null)).toBeNull();
  });
});

describe('cleanSearchQuery', () => {
  it('يفصل الاسم الرئيسي عن الاسم الروماجي المكتوب بين قوسين (The Ramparts of Ice)', () => {
    const res = cleanSearchQuery('The Ramparts of Ice (Koori no Jouheki)');
    expect(res.primary).toBe('The Ramparts of Ice');
    expect(res.alternate).toBe('Koori no Jouheki');
  });

  it('يزيل وسوم Sub و Dub واللواحق بدون التأثير على الاسم الأساسي', () => {
    expect(cleanSearchQuery('Attack on Titan [Sub]').primary).toBe('Attack on Titan');
    expect(cleanSearchQuery('Frieren: Beyond Journey\'s End (Dub)').primary).toBe('Frieren: Beyond Journey\'s End');
  });

  it('يتعرف على التطابق بالاسم الأساسي أو البديل في pickBestMatch', () => {
    const koori = node({
      id: 186497,
      title: { english: 'The Ramparts of Ice', romaji: 'Koori no Jouheki' },
      popularity: 50_000,
    });
    const match = pickBestMatch('The Ramparts of Ice (Koori no Jouheki)', [koori]);
    expect(match?.id).toBe(186497);
  });
});

