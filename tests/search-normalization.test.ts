import { describe, expect, it } from 'vitest';
import { findAnimeIndex, normalizeSearchText } from '../src/lib/animeList';
import type { AnimeItem } from '../src/types';

const sample = (id: number, name: string, nameEn: string): AnimeItem => ({
  id,
  name,
  nameEn,
  status: 'watching',
  category: 'action',
  rating: null,
  globalRating: null,
  episodes: 12,
  watchedEps: 4,
  synopsis: 'Adventure and pirates',
});

describe('normalized anime search', () => {
  const list = [
    sample(1, 'ون بيس', 'One Piece'),
    sample(2, 'مذكرة الموت', 'Death Note'),
    sample(3, 'هجوم العمالقة', 'Attack on Titan'),
  ];

  it('normalizes Arabic hamza, diacritics, and common letter variants', () => {
    expect(normalizeSearchText('أَنْميّة')).toBe(normalizeSearchText('انميه'));
  });

  it('matches English and Arabic titles after normalization', () => {
    expect(findAnimeIndex(list, 'ONE PIECE')).toBe(0);
    expect(findAnimeIndex(list, 'هُجُوم العَمَالِقَة')).toBe(2);
  });

  it('supports multi-word tokens and refuses an empty query', () => {
    expect(findAnimeIndex(list, 'Piece One')).toBe(0);
    expect(findAnimeIndex(list, '   ')).toBe(-1);
  });

  it('does not return the first anime for punctuation-only input', () => {
    expect(normalizeSearchText('?!...')).toBe('');
    expect(findAnimeIndex(list, '?!...')).toBe(-1);
  });
});
