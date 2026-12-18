import { describe, expect, it } from 'vitest';
import { applyVerifiedEpisodeAudits, getVerifiedEpisodeAudit } from '../src/data/episodeAudits';
import type { AnimeSeasonProgress } from '../src/types';
import { anime } from './helpers';

const manualPart: AnimeSeasonProgress = {
  key: 'manual:one',
  anilistId: null,
  title: 'Manual season',
  format: 'TV',
  startDate: null,
  status: 'FINISHED',
  episodes: 13,
  releasedEpisodes: 13,
  watchedEpisodes: 8,
  includeInSeriesTotal: true,
  source: 'Manual',
};

describe('verified episode-count audits', () => {
  it('corrects known seed-list totals without overwriting status, watched history, or ratings', () => {
    const result = applyVerifiedEpisodeAudits([
      anime({ id: 1, nameEn: 'One Piece', episodes: 12, watchedEps: 10, status: 'watching', rating: 9 }),
    ])[0];

    expect(result).toMatchObject({
      episodes: 1180,
      releasedEpisodes: 1180,
      watchedEps: 10,
      status: 'watching',
      rating: 9,
    });
    expect(result.episodeAuditSourceUrl).toContain('one-piece.com');
    expect(result.episodeAuditNote).toContain('1180');
  });

  it('does not override a previously audited count', () => {
    const alreadyAudited = anime({
      nameEn: 'One Piece',
      episodes: 1179,
      watchedEps: 100,
      episodeAuditAt: '2026-10-22T00:00:00.000Z',
    });
    expect(applyVerifiedEpisodeAudits([alreadyAudited])[0].episodes).toBe(1179);
  });

  it('adds a missing source label to an old audited record without changing its count', () => {
    const oldSeed = anime({
      nameEn: 'One Piece',
      episodes: 1179,
      watchedEps: 100,
      episodeAuditAt: '2026-10-23T00:00:00.000Z',
      episodeAuditSourceUrl: 'https://one-piece.com/anime/',
    });
    const result = applyVerifiedEpisodeAudits([oldSeed])[0];
    expect(result.episodes).toBe(1179);
    expect(result.watchedEps).toBe(100);
    expect(result.episodeAuditSourceLabel).toBeTruthy();
    expect(result.episodeAuditSourceUrl).toBe(oldSeed.episodeAuditSourceUrl);
  });

  it('does not override a manually maintained season breakdown', () => {
    const withSeasons = anime({
      nameEn: 'Frieren',
      episodes: 40,
      watchedEps: 32,
      seasonProgress: [manualPart],
    });
    expect(applyVerifiedEpisodeAudits([withSeasons])[0]).toEqual(withSeasons);
  });

  it('does not pretend an unknown title has a verified total', () => {
    const unknown = anime({ nameEn: 'Imaginary Show', episodes: 0 });
    expect(getVerifiedEpisodeAudit(unknown)).toBeNull();
    expect(applyVerifiedEpisodeAudits([unknown])[0].episodes).toBe(0);
  });
});
