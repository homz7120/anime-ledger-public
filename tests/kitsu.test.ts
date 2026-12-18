import { describe, expect, it } from 'vitest';
import { searchKitsuAnime, fetchKitsuAiring } from '../src/services/kitsuApi';

describe('Kitsu API Client', () => {
  it('يبحث في واجهة Kitsu ويعيد نتائج سليمة البنية', async () => {
    const results = await searchKitsuAnime('The Ramparts of Ice');
    expect(Array.isArray(results)).toBe(true);
    if (results.length > 0) {
      const first = results[0];
      expect(first).toHaveProperty('id');
      expect(first).toHaveProperty('name');
      expect(first).toHaveProperty('status');
    }
  });

  it('يجلب قائمة الأنميات المعروضة حالياً من Kitsu', async () => {
    const airing = await fetchKitsuAiring(5);
    expect(Array.isArray(airing)).toBe(true);
    expect(airing.length).toBeGreaterThan(0);
  });
});
