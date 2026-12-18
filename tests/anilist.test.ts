import { describe, expect, it, vi } from 'vitest';
import { AniListClient, checkSeasons } from '../src/services/anilist';

const tvNode = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: { english: `Show ${id}`, romaji: `Show ${id}` },
  format: 'TV',
  status: 'FINISHED',
  startDate: { year: 2020, month: 1, day: 1 },
  episodes: 12,
  nextAiringEpisode: null,
  siteUrl: `https://anilist.co/anime/${id}`,
  popularity: 1000,
  synonyms: [],
  ...extra,
});

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

const noSleep = async () => {};

describe('checkSeasons', () => {
  it('يجمع الأعمال في دفعات ويكمل السلاسل الطويلة بطلبات متابعة', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (_url: any, init: any) => {
      const q: string = JSON.parse(init.body).query;
      calls.push(q);
      if (q.includes('search:')) {
        // العمل 1: السلسلة 1 ⇐ 2 ⇐ 3 (3 بدون علاقات = تحتاج متابعة)
        return jsonResponse({
          data: {
            a0: {
              media: [
                tvNode(1, {
                  title: { english: 'Alpha', romaji: 'Alpha' },
                  relations: {
                    edges: [
                      {
                        relationType: 'SEQUEL',
                        node: tvNode(2, { relations: { edges: [{ relationType: 'SEQUEL', node: tvNode(3) }] } }),
                      },
                    ],
                  },
                }),
              ],
            },
            a1: { media: [] },
          },
        });
      }
      // طلب المتابعة للعقدة 3: موسم قادم
      return jsonResponse({
        data: {
          n0: tvNode(3, {
            relations: {
              edges: [
                {
                  relationType: 'SEQUEL',
                  node: tvNode(4, {
                    status: 'NOT_YET_RELEASED',
                    startDate: { year: 2027, month: 4, day: null },
                    relations: { edges: [] },
                  }),
                },
              ],
            },
          }),
        },
      });
    });

    const client = new AniListClient(fetchMock as any, 0, noSleep);
    const progress: number[] = [];
    const results = await checkSeasons(
      [
        { key: 10, title: 'Alpha' },
        { key: 11, title: 'Nothing' },
      ],
      { client, onProgress: d => progress.push(d), now: () => new Date('2026-10-10') }
    );

    expect(calls).toHaveLength(2);
    expect(results.find(r => r.key === 10)!.info).toMatchObject({ kind: 'upcoming', title: 'Show 4', date: '2027-04' });
    expect(results.find(r => r.key === 11)!.info.kind).toBe('not_found');
    expect(progress).toEqual([2]);
  });

  it('يستخدم معرّف AniList المحفوظ بدل البحث', async () => {
    const fetchMock = vi.fn(async (_u: any, init: any) => {
      const q: string = JSON.parse(init.body).query;
      expect(q).toContain('Media(id:555');
      return jsonResponse({ data: { a0: tvNode(555, { status: 'RELEASING' }) } });
    });
    const client = new AniListClient(fetchMock as any, 0, noSleep);
    const [r] = await checkSeasons([{ key: 1, title: 'x', anilistId: 555 }], { client });
    expect(r.info).toMatchObject({ kind: 'airing', isSelf: true, anilistId: 555 });
  });

  it('يعيد المحاولة بعد 429 ويحترم Retry-After', async () => {
    const sleeps: number[] = [];
    let n = 0;
    const fetchMock = vi.fn(async () => {
      n++;
      if (n === 1) return jsonResponse({}, 429, { 'Retry-After': '2' });
      return jsonResponse({ data: { a0: { media: [tvNode(1, { title: { english: 'A', romaji: 'A' } })] } } });
    });
    const client = new AniListClient(fetchMock as any, 0, async ms => void sleeps.push(ms));
    const [r] = await checkSeasons([{ key: 1, title: 'A' }], { client });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleeps).toContain(2000);
    expect(r.info.kind).toBe('finished');
  });

  it('فشل دفعة لا يوقف الفحص كاملاً', async () => {
    let n = 0;
    const fetchMock = vi.fn(async () => {
      n++;
      if (n === 1) return jsonResponse({ errors: [{ message: 'boom' }] }, 400);
      return jsonResponse({ data: { a0: { media: [tvNode(9, { title: { english: 'F', romaji: 'F' } })] } } });
    });
    const client = new AniListClient(fetchMock as any, 0, noSleep);
    const targets = [1, 2, 3, 4, 5, 6].map(k => ({ key: k, title: k === 6 ? 'F' : `t${k}` }));
    const results = await checkSeasons(targets, { client });
    expect(results.map(r => r.key)).toEqual([6]);
  });

  it('الإلغاء يوقف الفحص', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    const client = new AniListClient(fetchMock as any, 0, noSleep);
    const results = await checkSeasons([{ key: 1, title: 'A' }], { client, signal: controller.signal });
    expect(results).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('يستبعد التصنيف المنحرف والإباحي تماماً', async () => {
    const { isDeviantOrAdultAnime } = await import('../src/services/anilist');
    expect(isDeviantOrAdultAnime(['Ecchi', 'Comedy'])).toBe(true);
    expect(isDeviantOrAdultAnime(['Hentai'])).toBe(true);
    expect(isDeviantOrAdultAnime(['Erotica'])).toBe(true);
    expect(isDeviantOrAdultAnime([], 'Something R-18', '')).toBe(true);

    // الأعمال النظيفة والرومانسية مسموحة
    expect(isDeviantOrAdultAnime(['Romance', 'Comedy', 'Slice of Life'], 'The Ramparts of Ice')).toBe(false);
    expect(isDeviantOrAdultAnime(['Action', 'Adventure'], 'One Piece')).toBe(false);
  });

  it('يجمع حتى 10 أعمال ذات معرّف في طلب واحد لتسريع الفحص', async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (_u: any, init: any) => {
      const q: string = JSON.parse(init.body).query;
      calls.push(q);
      const data: Record<string, unknown> = {};
      for (let i = 0; i < 10; i++) {
        data[`a${i}`] = tvNode(100 + i);
      }
      return jsonResponse({ data });
    });

    const client = new AniListClient(fetchMock as any, 0, noSleep);
    const targets = Array.from({ length: 10 }, (_, i) => ({
      key: i + 1,
      title: `Show ${100 + i}`,
      anilistId: 100 + i,
    }));

    const results = await checkSeasons(targets, { client });
    expect(calls).toHaveLength(1);
    expect(results).toHaveLength(10);
  });

  it('يعيد استخدام العقد المعروفة بين الدفعات دون إعادة جلبها', async () => {
    const relationCalls: string[] = [];
    const fetchMock = vi.fn(async (_u: any, init: any) => {
      const q: string = JSON.parse(init.body).query;
      if (q.includes('a0:')) {
        if (q.includes('Media(id:1,')) {
          return jsonResponse({
            data: {
              a0: tvNode(1, {
                relations: { edges: [{ relationType: 'SEQUEL', node: tvNode(2, { relations: { edges: [{ relationType: 'SEQUEL', node: tvNode(3) }] } }) }] },
              }),
            },
          });
        }
        return jsonResponse({
          data: {
            a0: tvNode(10, {
              relations: { edges: [{ relationType: 'SEQUEL', node: tvNode(3) }] },
            }),
          },
        });
      }
      relationCalls.push(q);
      return jsonResponse({
        data: {
          n0: tvNode(3, { relations: { edges: [] } }),
        },
      });
    });

    const client = new AniListClient(fetchMock as any, 0, noSleep);
    // الدفعة 1: anilistId=1 (يجلب العقدة 3 في المتابعة)، الدفعة 2: بحث بالاسم (يشير إلى العقدة 3)
    const results = await checkSeasons(
      [
        { key: 1, title: 'First', anilistId: 1 },
        { key: 2, title: 'Second' },
      ],
      { client }
    );

    expect(relationCalls).toHaveLength(1);
    expect(results).toHaveLength(2);
  });

  it('يتباطأ تلقائياً عندما ينخفض X-RateLimit-Remaining', async () => {
    const sleeps: number[] = [];
    let call = 0;
    const fetchMock = vi.fn(async () => {
      call++;
      return jsonResponse(
        { data: { a0: tvNode(call) } },
        200,
        call === 1 ? { 'X-RateLimit-Remaining': '3' } : { 'X-RateLimit-Remaining': '80' }
      );
    });

    const client = new AniListClient(fetchMock as any, 700, async ms => void sleeps.push(ms));
    await client.fetchRoots([{ key: 1, title: 'One', anilistId: 1 }]);
    await client.fetchRoots([{ key: 2, title: 'Two', anilistId: 2 }]);

    expect(sleeps.some(ms => ms >= 2000)).toBe(true);
  });
});


