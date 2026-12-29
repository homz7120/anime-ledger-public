import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchKitsuAnime, fetchKitsuAiring } from '../src/services/kitsuApi';

const kitsuRecord = {
  id: 'ice-1',
  attributes: {
    canonicalTitle: 'The Ramparts of Ice',
    titles: { en: 'The Ramparts of Ice', ja_jp: '氷の城壁' },
    synopsis: 'A deterministic fixture.',
    status: 'current',
    episodeCount: 12,
    averageRating: '78.5',
    startDate: '2025-01-01',
    subtype: 'TV',
    ageRatingGuide: 'PG',
    posterImage: { medium: 'https://example.test/poster.jpg' },
  },
};

const jsonResponse = (data: unknown[]) => ({
  ok: true,
  json: async () => ({ data }),
}) as Response;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Kitsu API Client', () => {
  it('searches Kitsu offline from a deterministic safe fixture', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([kitsuRecord]));
    vi.stubGlobal('fetch', fetchMock);

    const results = await searchKitsuAnime('The Ramparts of Ice');

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toContain('filter[text]=The%20Ramparts%20of%20Ice');
    expect(String(fetchMock.mock.calls[0][0])).toContain('filter[ageRating]=G,PG,R');
    expect(results).toMatchObject([{
      id: 'ice-1',
      name: 'The Ramparts of Ice',
      nameEn: 'The Ramparts of Ice',
      status: 'current',
      episodes: 12,
      averageRating: 7.9,
      ageRating: 'PG',
    }]);
  });

  it('loads the current-airing list with the requested limit', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([kitsuRecord]));
    vi.stubGlobal('fetch', fetchMock);

    const airing = await fetchKitsuAiring(5);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(String(fetchMock.mock.calls[0][0])).toContain('filter[status]=current');
    expect(String(fetchMock.mock.calls[0][0])).toContain('page[limit]=5');
    expect(airing).toMatchObject([{ id: 'ice-1', status: 'current' }]);
  });
});
