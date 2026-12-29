import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOfflineCategoryOptions } from '../src/utils/exportHtml';
import { processSmartQuery } from '../src/services/smartAssistant';
import type { AnimeItem } from '../src/types';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('dynamic genre categories and title parsing', () => {
  it('keeps "Spice and Wolf" whole and infers Sports from AniList without coercing it to action', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          Media: {
            id: 101,
            idMal: 102,
            title: { romaji: 'Spice and Wolf', english: 'Spice and Wolf' },
            format: 'TV',
            episodes: 13,
            duration: 24,
            genres: ['Sports'],
            averageScore: 80,
            description: 'A deterministic fixture.',
            coverImage: { large: 'https://example.test/spice.jpg' },
          },
        },
      }),
    } as Response));

    const added: Array<Omit<AnimeItem, 'id'>> = [];
    await processSmartQuery('أضف Spice and Wolf للمشاهدة لاحقاً', {
      animeData: [],
      addAnime: async item => {
        added.push(item);
        return { ...item, id: 1 };
      },
      updateAnimeProgress: () => null,
    });

    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ nameEn: 'Spice and Wolf', category: 'sports' });
    expect(added[0].category).not.toBe('action');
  });

  it('renders known and custom dynamic categories in offline export options', () => {
    const options = getOfflineCategoryOptions([
      { category: 'sports' },
      { category: 'رياضة' },
    ]);

    expect(options).toContainEqual({ key: 'sports', label: 'رياضي', icon: '⚽' });
    expect(options).toContainEqual({ key: 'رياضة', label: 'رياضة', icon: '◆' });
    expect(options.some(option => option.key === 'action')).toBe(false);
  });
});
