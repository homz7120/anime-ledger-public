import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchAnimeDetails, parseAnimeUrl, searchJikanAnimeList } from '../src/services/jikanApi';

const jsonResponse = (body: unknown, ok = true) => ({
  ok,
  json: async () => body,
}) as Response;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('anime search API fallback chain', () => {
  it('tries AniList, Jikan, then Kitsu by request URL when earlier sources return no results', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: [] }))
      .mockResolvedValueOnce(jsonResponse({ data: { Page: { media: [] } } }))
      .mockResolvedValueOnce(jsonResponse({
        data: [{
          id: 'kitsu-1',
          attributes: {
            canonicalTitle: 'Cowboy Bebop',
            titles: { en: 'Cowboy Bebop', en_jp: 'Cowboy Bebop' },
            episodeCount: 26,
            averageRating: '86.42',
            synopsis: 'Bounty hunters in space.',
            posterImage: { medium: 'https://example.test/poster.jpg' },
          },
        }],
      }));
    vi.stubGlobal('fetch', fetchMock);

    const results = await searchJikanAnimeList('Cowboy Bebop');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname))
      .toEqual(['graphql.anilist.co', 'api.jikan.moe', 'kitsu.io']);
    expect(results).toHaveLength(1);
    expect(results[0].nameEn).toBe('Cowboy Bebop');
    expect(results[0].source).toBe('Kitsu');
    expect(results[0].episodes).toBe(26);
    expect(results[0].rating).toBe(8.6);
    expect(results[0].imageUrl).toBe('https://example.test/poster.jpg');
  });

  it('returns an empty list if all sources fail without throwing', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockResolvedValueOnce(jsonResponse({}, false))
      .mockResolvedValueOnce(jsonResponse({}, false));
    vi.stubGlobal('fetch', fetchMock);

    await expect(searchJikanAnimeList('unknown title')).resolves.toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('uses the AniList, Jikan, Kitsu order for detail lookups too', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({ data: { Media: null } }))
      .mockResolvedValueOnce(jsonResponse({ data: [] }))
      .mockResolvedValueOnce(jsonResponse({
        data: [{
          id: 'kitsu-detail-1',
          attributes: {
            canonicalTitle: 'Unique Detail Fixture',
            titles: { en: 'Unique Detail Fixture' },
            episodeCount: 8,
            averageRating: '80',
          },
        }],
      }));
    vi.stubGlobal('fetch', fetchMock);

    const details = await fetchAnimeDetails('Unique Detail Fixture');

    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).hostname))
      .toEqual(['graphql.anilist.co', 'api.jikan.moe', 'kitsu.io']);
    expect(details).toMatchObject({ nameEn: 'Unique Detail Fixture', source: 'Kitsu' });
  });

  it('parses AniList and MyAnimeList URLs accurately', () => {
    expect(parseAnimeUrl('https://anilist.co/anime/151807/Solo-Leveling/')).toEqual({ provider: 'anilist', id: 151807 });
    expect(parseAnimeUrl('https://myanimelist.net/anime/52299/Ore_dake_Level_Up_na_Ken')).toEqual({ provider: 'mal', id: 52299 });
    expect(parseAnimeUrl('Solo Leveling')).toBeNull();
  });
});
