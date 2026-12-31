import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnimeItem } from '../src/types';
import {
  applyApprovedRecategorizations,
  buildRecategorizeProposals,
  computeCategoryTabCounts,
  evaluateContentBlock,
  findBlockedRecategorizeItems,
  getAssignableCategoryList,
  getEffectiveDisplayCategory,
  getMatchingCategoriesForItem,
  inferCategoryFromGenres,
  inferCategoryFromText,
  LEGACY_ASSIGNABLE_CATEGORIES,
  mapCategoryToLegacy,
  matchesCategoryFilter,
  normalizeAnimeGenres,
  type RecategorizeMetadataInput,
} from '../src/lib/categories';
import {
  DEFAULT_MULTI_CATEGORY_ENABLED,
  resolveMultiCategoryEnabled,
} from '../src/hooks/useUserSyncState';
import { AniListClient, clearAniListGenreCache, fetchAniListGenresForItems } from '../src/services/anilist';

const makeAnime = (overrides: Partial<AnimeItem>): AnimeItem => ({
  id: 1,
  name: 'عمل تجريبي',
  nameEn: 'Test Anime',
  status: 'watching',
  category: 'action',
  rating: null,
  globalRating: null,
  episodes: 12,
  watchedEps: 3,
  synopsis: '',
  ...overrides,
});

describe('dual-category switching, tab counts, secret isolation, and ecchi exclusion', () => {
  it('switches legacy <-> expanded display without mutating stored category or losing expanded genres', () => {
    const items: AnimeItem[] = [
      makeAnime({ id: 1, category: 'sci-fi', genres: ['Sci-Fi', 'Action'] }),
      makeAnime({ id: 2, category: 'fantasy', genres: ['Fantasy', 'Adventure'] }),
      makeAnime({ id: 3, category: 'mystery', genres: ['Mystery', 'Drama'] }),
      makeAnime({ id: 4, category: 'comedy', genres: ['Comedy'] }),
      makeAnime({ id: 5, category: 'drama', genres: ['Drama', 'Romance'] }),
      makeAnime({ id: 6, category: 'secret', genres: ['Action', 'Romance'] }),
      makeAnime({ id: 7, category: 'fantasy', legacyCategory: 'classic', genres: ['Fantasy'] }),
    ];
    const snapshot = structuredClone(items);

    expect(items.map(i => getEffectiveDisplayCategory(i, 'legacy'))).toEqual([
      'action',
      'action',
      'psychological',
      'misc',
      'romance',
      'secret',
      'classic',
    ]);
    expect(items.map(i => getEffectiveDisplayCategory(i, 'expanded'))).toEqual(
      snapshot.map(i => i.category)
    );
    expect(items).toEqual(snapshot);
    expect(mapCategoryToLegacy('sci-fi')).toBe('action');
    expect(mapCategoryToLegacy('horror')).toBe('psychological');
    expect(mapCategoryToLegacy('slice-of-life')).toBe('misc');
  });

  it('filters strictly in legacy and primary-only modes, matches genres in multi mode, isolates secret, and excludes ecchi', () => {
    const multi = { category: 'action', genres: ['Action', 'Sci-Fi', 'Ecchi', 'Award Winning'] };
    const secret = { category: 'secret', genres: ['Action', 'Romance'] };

    expect(normalizeAnimeGenres(multi.genres)).toEqual(['action', 'sci-fi']);
    expect(getAssignableCategoryList(['ecchi', 'historical'], 'legacy')).toEqual([
      ...LEGACY_ASSIGNABLE_CATEGORIES,
    ]);
    expect(getAssignableCategoryList([], 'expanded').includes('ecchi')).toBe(false);

    // Multi-category (Crunchyroll) vs primary-only
    expect(matchesCategoryFilter(multi, 'sci-fi', true, 'expanded')).toBe(true);
    expect(matchesCategoryFilter(multi, 'sci-fi', false, 'expanded')).toBe(false);
    expect(matchesCategoryFilter(multi, 'ecchi', true, 'expanded')).toBe(false);

    // Legacy strict mode
    expect(matchesCategoryFilter(multi, 'action', false, 'legacy')).toBe(true);
    expect(matchesCategoryFilter(multi, 'sci-fi', true, 'legacy')).toBe(false);

    // Secret isolation
    expect(matchesCategoryFilter(secret, 'secret', false, 'expanded')).toBe(true);
    expect(matchesCategoryFilter(secret, 'secret', false, 'legacy')).toBe(true);
    expect(matchesCategoryFilter(secret, 'action', true, 'expanded')).toBe(false);
    expect(matchesCategoryFilter(secret, 'romance', true, 'legacy')).toBe(false);
  });
});

describe('content filtering and allowlist/blocklist overrides', () => {
  it('never allows allowlist to bypass hard blocks, while blocklist overrides allowlist and soft ecchi is overridable', () => {
    const hardAdult = { anilistId: 10, isAdult: true, genres: ['Action'] };
    const hardHentai = { anilistId: 11, genres: ['Hentai'] };
    const softEcchi = { anilistId: 12, genres: ['Comedy', 'Ecchi'], tags: [{ name: 'Ecchi', rank: 85 }] };
    const seriousNudity = {
      anilistId: 13,
      genres: ['Action', 'Sci-Fi'],
      tags: [{ name: 'Nudity', rank: 70 }],
    };

    expect(evaluateContentBlock(hardAdult, { allowlist: [10] })?.severity).toBe('hard');
    expect(evaluateContentBlock(hardHentai, { allowlist: [11] })?.severity).toBe('hard');
    expect(evaluateContentBlock(softEcchi)?.severity).toBe('soft');
    expect(evaluateContentBlock(softEcchi, { allowlist: [12] })).toBeNull();
    expect(evaluateContentBlock(softEcchi, { allowlist: [12], blocklist: [12] })?.severity).toBe('user-blocklist');
    expect(evaluateContentBlock(seriousNudity)).toBeNull();
  });
});

describe('weighted inference, auto-category on add, and non-destructive legacy recategorize', () => {
  it('respects categorySystem in inferCategoryFromGenres and inferCategoryFromText with safe misc fallback', () => {
    expect(inferCategoryFromGenres(['Drama', 'Mystery'], { categorySystem: 'expanded' })).toBe('mystery');
    expect(inferCategoryFromGenres(['Drama', 'Mystery'], { categorySystem: 'legacy' })).toBe('psychological');
    expect(inferCategoryFromGenres(['Fantasy', 'Adventure'], { categorySystem: 'legacy' })).toBe('action');
    expect(inferCategoryFromGenres(['Comedy'], { categorySystem: 'legacy' })).toBe('misc');
    expect(inferCategoryFromGenres([], { title: 'Unknown Work', categorySystem: 'legacy' })).toBe('misc');

    // Clean generic text inference
    expect(inferCategoryFromText('A romantic comedy story', 'misc', 'expanded')).toBe('romance');
    expect(inferCategoryFromText('Space cyberpunk sci-fi', 'misc', 'legacy')).toBe('action');
    expect(inferCategoryFromText('Random untagged title', 'misc', 'legacy')).toBe('misc');

    // Weighted AniList tag scoring
    expect(
      inferCategoryFromGenres(['Action', 'Psychological'], {
        tags: [
          { name: 'Mind Games', rank: 95, category: 'Theme-Psychological' },
          { name: 'Philosophy', rank: 88, category: 'Theme-Other' },
        ],
        categorySystem: 'expanded',
      })
    ).toBe('psychological');
  });

  it('deduplicates effective same-to-same proposals in legacy mode and writes legacyCategory without overwriting expanded category', () => {
    const list: AnimeItem[] = [
      // Already displayed as 'action' in legacy mode because mapCategoryToLegacy('fantasy') === 'action'
      makeAnime({ id: 1, nameEn: 'Fantasy Action', anilistId: 101, category: 'fantasy', genres: ['Fantasy', 'Action'] }),
      // Expanded 'comedy' displays as 'misc' in legacy mode; AniList says Mystery -> legacy 'psychological'
      makeAnime({ id: 2, nameEn: 'Mystery Show', anilistId: 102, category: 'comedy', genres: ['Comedy'] }),
      // Soft-blocked item
      makeAnime({ id: 3, nameEn: 'Ecchi Show', anilistId: 103, category: 'drama' }),
      // Hard-blocked item
      makeAnime({ id: 4, nameEn: 'Adult Show', anilistId: 104, category: 'action' }),
      // Secret item
      makeAnime({ id: 5, nameEn: 'Secret Show', anilistId: 105, category: 'secret' }),
    ];

    const meta = new Map<number, RecategorizeMetadataInput>([
      [1, { anilistId: 101, genres: ['Action', 'Fantasy'] }],
      [2, { anilistId: 102, genres: ['Drama', 'Mystery'] }],
      [3, { anilistId: 103, genres: ['Comedy', 'Ecchi'], tags: [{ name: 'Ecchi', rank: 82 }] }],
      [4, { anilistId: 104, genres: ['Hentai'], isAdult: true }],
      [5, { anilistId: 105, genres: ['Romance'] }],
    ]);

    const legacyProposals = buildRecategorizeProposals(list, meta, {
      categorySystem: 'legacy',
      preserveCuratedBuckets: false,
    });
    // Item 1 MUST be omitted (fantasy effectively === action in legacy mode)
    expect(legacyProposals.map(p => ({ id: p.animeId, from: p.currentCategory, to: p.proposedCategory }))).toEqual([
      { id: 2, from: 'misc', to: 'psychological' },
    ]);

    const blocked = findBlockedRecategorizeItems(list, meta);
    expect(blocked.map(b => ({ id: b.animeId, severity: b.severity, overridable: b.overridable }))).toEqual([
      { id: 3, severity: 'soft', overridable: true },
      { id: 4, severity: 'hard', overridable: false },
    ]);

    // Applying in legacy mode writes legacyCategory ONLY and preserves expanded category
    const applied = applyApprovedRecategorizations(
      list,
      new Map([
        [2, 'psychological'],
        [5, 'action'],
      ]),
      new Map([[2, ['drama', 'mystery']]]),
      { categorySystem: 'legacy' }
    );
    expect(applied.updatedCount).toBe(1);
    expect(applied.genresUpdatedCount).toBe(1);
    expect(applied.skippedSecretCount).toBe(1);

    const updated = applied.items.find(i => i.id === 2)!;
    expect(updated.category).toBe('comedy'); // expanded category preserved!
    expect(updated.legacyCategory).toBe('psychological');
    expect(updated.genres).toEqual(['drama', 'mystery']);
    expect(getEffectiveDisplayCategory(updated, 'legacy')).toBe('psychological');
    expect(getEffectiveDisplayCategory(updated, 'expanded')).toBe('comedy');

    // Secret item untouched
    expect(applied.items.find(i => i.id === 5)).toBe(list[4]);
  });
});

describe('fetchAniListGenresForItems (batched & cached)', () => {
  beforeEach(() => clearAniListGenreCache());
  afterEach(() => {
    clearAniListGenreCache();
    vi.restoreAllMocks();
  });

  it('batches up to 50 anilistIds per request, reports progress, flags adult/soft ecchi, and caches hits', async () => {
    const batchSizes: number[] = [];
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body || '{}'));
      expect(parsed.query).toContain('Page(page: 1, perPage: 50)');
      expect(parsed.query).toContain('id_in: $ids');
      const ids: number[] = parsed.variables?.ids || [];
      batchSizes.push(ids.length);
      return new Response(
        JSON.stringify({
          data: {
            Page: {
              media: ids.map(id => ({
                id,
                idMal: id + 1000,
                isAdult: id === 1005,
                genres: id === 1002 ? ['Comedy', 'Ecchi'] : ['Action', 'Sci-Fi'],
                tags: [{ name: 'Sci-Fi', rank: 88, category: 'Theme-Sci-Fi' }],
                seasonYear: 2024,
                startDate: { year: 2024 },
                title: { english: `Anime ${id}`, romaji: `Anime ${id}` },
              })),
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const client = new AniListClient(fetchMock as unknown as typeof fetch, 0);
    const targets = Array.from({ length: 65 }, (_, i) => ({
      key: i + 1,
      title: `Anime ${1001 + i}`,
      anilistId: 1001 + i,
    }));

    const progress: number[] = [];
    const first = await fetchAniListGenresForItems(targets, {
      client,
      onProgress: done => progress.push(done),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(batchSizes).toEqual([50, 15]);
    expect(progress).toEqual([50, 65]);
    expect(first.get(2)?.isBlocked).toBe(true);
    expect(first.get(5)?.isBlocked).toBe(true);
    expect(first.get(1)?.isBlocked).toBe(false);

    // Cached second call makes 0 network fetches
    const second = await fetchAniListGenresForItems(targets, { client });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(second.size).toBe(65);
  });
});

describe('multi-category default ON, tags, legacy mapping, and single counting in All', () => {
  it('defaults multiCategoryEnabled to true when no saved preference exists', () => {
    expect(DEFAULT_MULTI_CATEGORY_ENABLED).toBe(true);
    expect(resolveMultiCategoryEnabled(undefined)).toBe(true);
    expect(resolveMultiCategoryEnabled({})).toBe(true);
    expect(resolveMultiCategoryEnabled({ multiCategoryEnabled: false })).toBe(false);
  });

  it('places an Action+Mystery work in both tabs across expanded and legacy modes while rendering once in All', () => {
    const actionMystery = makeAnime({
      id: 201,
      nameEn: 'Action Mystery Show',
      status: 'watching',
      category: 'action',
      genres: ['Action', 'Mystery'],
    });
    const legacyOverlap = makeAnime({
      id: 202,
      nameEn: 'Action SciFi Fantasy',
      status: 'watching',
      category: 'action',
      genres: ['Action', 'Sci-Fi', 'Fantasy'],
    });
    const taggedItem = {
      ...makeAnime({
        id: 203,
        nameEn: 'Tagged Detective Action',
        status: 'watching',
        category: 'action',
        genres: ['Action'],
      }),
      tags: [
        { name: 'Detective', rank: 90, category: 'Theme-Other' },
        { name: 'Ecchi', rank: 95, category: 'Sexual Content' },
      ],
    };
    const secretWatchlater = makeAnime({
      id: 204,
      nameEn: 'Secret Item',
      status: 'watchlater',
      category: 'secret',
      genres: ['Action', 'Mystery'],
    });
    const library = [actionMystery, legacyOverlap, taggedItem, secretWatchlater];

    // Default ON when multiCategoryEnabled is omitted
    expect(matchesCategoryFilter(actionMystery, 'action')).toBe(true);
    expect(matchesCategoryFilter(actionMystery, 'mystery')).toBe(true);
    expect(matchesCategoryFilter(actionMystery, 'action', undefined, 'legacy')).toBe(true);
    expect(matchesCategoryFilter(actionMystery, 'psychological', undefined, 'legacy')).toBe(true);

    // Expanded mode: multi ON vs OFF
    expect(getMatchingCategoriesForItem(actionMystery, true, 'expanded')).toEqual(['action', 'mystery']);
    expect(matchesCategoryFilter(actionMystery, 'mystery', false, 'expanded')).toBe(false);
    expect(computeCategoryTabCounts([actionMystery], true, 'expanded')).toEqual({
      watchlater: 0,
      action: 1,
      mystery: 1,
    });
    expect(computeCategoryTabCounts([actionMystery], false, 'expanded')).toEqual({
      watchlater: 0,
      action: 1,
    });

    // Legacy mode: multi ON vs OFF + deduplication (Action+Sci-Fi+Fantasy counted ONCE in action)
    expect(getMatchingCategoriesForItem(actionMystery, true, 'legacy')).toEqual(['action', 'psychological']);
    expect(matchesCategoryFilter(actionMystery, 'psychological', false, 'legacy')).toBe(false);
    expect(computeCategoryTabCounts([actionMystery], true, 'legacy')).toEqual({
      watchlater: 0,
      action: 1,
      psychological: 1,
    });
    expect(computeCategoryTabCounts([actionMystery], false, 'legacy')).toEqual({
      watchlater: 0,
      action: 1,
    });
    expect(getMatchingCategoriesForItem(legacyOverlap, true, 'legacy')).toEqual(['action']);
    expect(computeCategoryTabCounts([legacyOverlap], true, 'legacy').action).toBe(1);

    // Tag-inferred matching & ecchi exclusion
    expect(matchesCategoryFilter(taggedItem, 'mystery', true, 'expanded')).toBe(true);
    expect(matchesCategoryFilter(taggedItem, 'psychological', true, 'legacy')).toBe(true);
    expect(matchesCategoryFilter(taggedItem, 'ecchi', true, 'expanded')).toBe(false);
    expect(matchesCategoryFilter(taggedItem, 'ecchi', true, 'legacy')).toBe(false);

    // Secret isolation (even when status is watchlater and genres overlap)
    const expCounts = computeCategoryTabCounts(library, undefined, 'expanded');
    expect(expCounts.secret).toBe(1);
    expect(expCounts.watchlater).toBe(0);
    expect(expCounts.action).toBe(3);
    expect(expCounts.mystery).toBe(2);
    expect(expCounts.ecchi).toBeUndefined();

    const legCounts = computeCategoryTabCounts(library, undefined, 'legacy');
    expect(legCounts.secret).toBe(1);
    expect(legCounts.watchlater).toBe(0);
    expect(legCounts.action).toBe(3);
    expect(legCounts.psychological).toBe(2);
    expect(legCounts.ecchi).toBeUndefined();

    // "All" view renders/counts each work strictly once in both modes
    expect(library.filter(item => matchesCategoryFilter(item, 'all', true, 'expanded'))).toHaveLength(4);
    expect(library.filter(item => matchesCategoryFilter(item, 'all', true, 'legacy'))).toHaveLength(4);
    expect([actionMystery].map(i => getEffectiveDisplayCategory(i, 'expanded'))).toEqual(['action']);
    expect([actionMystery].map(i => getEffectiveDisplayCategory(i, 'legacy'))).toEqual(['action']);
  });
});

