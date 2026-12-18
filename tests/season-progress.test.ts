import { describe, expect, it } from 'vitest';
import { reconcileSeasonProgress } from '../src/lib/animeList';
import type { AnimeSeasonProgress } from '../src/types';
import { anime } from './helpers';

const part = (partial: Partial<AnimeSeasonProgress> & Pick<AnimeSeasonProgress, 'key' | 'title' | 'episodes'>): AnimeSeasonProgress => ({
  key: partial.key,
  anilistId: partial.anilistId ?? null,
  title: partial.title,
  format: partial.format ?? 'TV',
  startDate: partial.startDate ?? null,
  status: partial.status ?? 'FINISHED',
  episodes: partial.episodes,
  releasedEpisodes: 'releasedEpisodes' in partial ? partial.releasedEpisodes! : partial.episodes,
  episodeMinutes: partial.episodeMinutes ?? 24,
  watchedEpisodes: partial.watchedEpisodes ?? 0,
  includeInSeriesTotal: partial.includeInSeriesTotal ?? true,
  source: partial.source ?? 'AniList',
  siteUrl: partial.siteUrl ?? null,
  nextEpisode: partial.nextEpisode ?? null,
  nextAiringAt: partial.nextAiringAt ?? null,
});

describe('per-season episode tracking', () => {
  it('distributes legacy series progress across seasons without treating the whole-series count as season one', () => {
    const legacy = part({
      key: 'manual:legacy:7',
      title: 'Frieren',
      episodes: 38,
      releasedEpisodes: 38,
      watchedEpisodes: 38,
      source: 'Manual',
    });
    const result = reconcileSeasonProgress(
      anime({ id: 7, nameEn: 'Frieren', episodes: 38, watchedEps: 38, seasonProgress: [legacy] }),
      [
        part({ key: 'anilist:100', anilistId: 100, title: 'Frieren', episodes: 28, releasedEpisodes: 28 }),
        part({ key: 'anilist:200', anilistId: 200, title: 'Frieren Season 2', episodes: 10, releasedEpisodes: 10 }),
      ],
    );

    expect(result.map(row => row.episodes)).toEqual([28, 10]);
    expect(result.map(row => row.watchedEpisodes)).toEqual([28, 10]);
    expect(result.some(row => row.key.startsWith('manual:legacy:'))).toBe(false);
  });

  it('preserves a user-edited season total, title, and watched count after refreshing AniList', () => {
    const manual = part({
      key: 'anilist:100',
      anilistId: 100,
      title: 'My season label',
      episodes: 14,
      releasedEpisodes: 14,
      watchedEpisodes: 9,
      source: 'Manual',
    });
    const result = reconcileSeasonProgress(
      anime({ nameEn: 'Series', seasonProgress: [manual] }),
      [part({ key: 'anilist:100', anilistId: 100, title: 'Original title', episodes: 12, releasedEpisodes: 12 })],
    );

    expect(result[0]).toMatchObject({
      title: 'My season label',
      episodes: 14,
      releasedEpisodes: 14,
      watchedEpisodes: 9,
      source: 'Manual',
    });
  });

  it('preserves previous watched progress while keeping an unknown season total at zero/unknown', () => {
    const legacy = part({
      key: 'manual:legacy:7',
      title: 'Unknown total series',
      episodes: 0,
      releasedEpisodes: null,
      watchedEpisodes: 7,
      source: 'Manual',
    });
    const result = reconcileSeasonProgress(
      anime({ id: 7, nameEn: 'Unknown total series', episodes: 0, watchedEps: 7, seasonProgress: [legacy] }),
      [part({
        key: 'anilist:unknown',
        anilistId: 777,
        title: 'Unknown total series',
        episodes: 0,
        releasedEpisodes: null,
        status: 'RELEASING',
      })],
    );
    expect(result[0]).toMatchObject({
      episodes: 0,
      releasedEpisodes: null,
      watchedEpisodes: 7,
    });
  });

  it('keeps provider-unknown release counts distinct from confirmed zero', () => {
    const sourceUnknown = reconcileSeasonProgress(
      anime({ episodes: 24, watchedEps: 20 }),
      [part({ key: 'anilist:airing', anilistId: 200, title: 'Airing season', episodes: 24, releasedEpisodes: null })],
    );
    const confirmedZero = reconcileSeasonProgress(
      anime({ episodes: 24, watchedEps: 3 }),
      [part({ key: 'anilist:future', anilistId: 201, title: 'Future season', episodes: 12, releasedEpisodes: 0, status: 'NOT_YET_RELEASED' })],
    );

    expect(sourceUnknown[0].releasedEpisodes).toBeNull();
    expect(sourceUnknown[0].watchedEpisodes).toBe(20);
    expect(confirmedZero[0].releasedEpisodes).toBe(0);
    expect(confirmedZero[0].watchedEpisodes).toBe(0);
  });

  it('does not inflate series totals with movies by default', () => {
    const result = reconcileSeasonProgress(
      anime({ nameEn: 'Series', episodes: 24, watchedEps: 20 }),
      [
        part({ key: 'anilist:tv', anilistId: 300, title: 'Series', episodes: 24, releasedEpisodes: 24 }),
        part({ key: 'anilist:movie', anilistId: 301, title: 'Series Movie', format: 'MOVIE', episodes: 1, releasedEpisodes: 1, includeInSeriesTotal: false, episodeMinutes: 104 }),
      ],
    );
    expect(result.filter(row => row.includeInSeriesTotal).reduce((sum, row) => sum + row.episodes, 0)).toBe(24);
    expect(result.find(row => row.format === 'MOVIE')?.episodeMinutes).toBe(104);
  });
});
