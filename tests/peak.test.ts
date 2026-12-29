import { describe, expect, it } from 'vitest';
import { selectPeakAnime } from '../src/components/PeakSection';
import { anime } from './helpers';

describe('selectPeakAnime', () => {
  it('requires watched progress and a rating strictly above nine, excluding future and secret entries', () => {
    const selected = selectPeakAnime([
      anime({ id: 1, nameEn: 'Qualified', status: 'done', category: 'sports', watchedEps: 1, rating: 9.1 }),
      anime({ id: 2, nameEn: 'Exact Nine', watchedEps: 12, rating: 9 }),
      anime({ id: 3, nameEn: 'Not Watched', watchedEps: 0, rating: 10 }),
      anime({ id: 4, nameEn: 'Watch Later', status: 'watchlater', watchedEps: 1, rating: 10 }),
      anime({ id: 5, nameEn: 'Upcoming', status: 'upcoming', watchedEps: 1, rating: 10 }),
      anime({ id: 6, nameEn: 'Secret', category: 'secret', watchedEps: 1, rating: 10 }),
    ]);

    expect(selected.map(item => item.nameEn)).toEqual(['Qualified']);
  });
});
