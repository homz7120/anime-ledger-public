import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseAnimeUrl, searchJikanAnimeList } from '../src/services/jikanApi';

const jsonResponse = (body: unknown, ok = true) => ({
  ok,
  json: async () => body,
}) as Response;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('anime search API fallback chain', () => {
  it('falls through Jikan and AniList to Kitsu when earlier sources return no results', async () => {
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

  it('parses AniList and MyAnimeList URLs accurately', () => {
    expect(parseAnimeUrl('https://anilist.co/anime/151807/Solo-Leveling/')).toEqual({ provider: 'anilist', id: 151807 });
    expect(parseAnimeUrl('https://myanimelist.net/anime/52299/Ore_dake_Level_Up_na_Ken')).toEqual({ provider: 'mal', id: 52299 });
    expect(parseAnimeUrl('Solo Leveling')).toBeNull();
  });
});
