import zlib from 'zlib';
import { describe, expect, it } from 'vitest';
import {
  extractStremioWatchedItems,
  isStrictAniListTitleMatch,
  parseStremioWatchedBitfield,
} from '../server/stremio';
import { buildStremioDiffFingerprint, buildStremioSyncDiff } from '../src/services/stremioSync';
import type { AnimeItem } from '../src/types';

function makeWatchedString(videoId: string, totalSlots: number, watchedIndices: number[]): string {
  const bytes = Buffer.alloc(Math.ceil(totalSlots / 8), 0);
  for (const idx of watchedIndices) {
    bytes[Math.floor(idx / 8)] |= 1 << (idx % 8);
  }
  const compressed = zlib.deflateSync(bytes).toString('base64');
  return `${videoId}:${totalSlots}:${compressed}`;
}

const sampleAnime = (overrides: Partial<AnimeItem>): AnimeItem => ({
  id: 1,
  name: 'هجوم العمالقة',
  nameEn: 'Attack on Titan',
  status: 'watching',
  category: 'heavy',
  rating: 9.5,
  globalRating: 8.5,
  episodes: 25,
  watchedEps: 5,
  synopsis: '',
  ...overrides,
});

describe('Stremio watched parser and monotonic sync diff', () => {
  it('decodes Stremio watched bitfield and counts only checkmark-marked episodes', () => {
    const watchedStr = makeWatchedString('tt2560140:1:7', 25, [0, 1, 2, 3, 4, 5, 6]);
    const parsed = parseStremioWatchedBitfield(watchedStr);
    expect(parsed.watchedCount).toBe(7);
    expect(parsed.lastVideoId).toBe('tt2560140:1:7');
  });

  it('ignores removed items and partially-played items without checkmarks', () => {
    const raw = [
      {
        _id: 'tt111',
        name: 'Attack on Titan',
        type: 'series',
        removed: false,
        state: {
          watched: makeWatchedString('tt111:1:8', 25, [0, 1, 2, 3, 4, 5, 6, 7]),
          timeOffset: 0,
        },
      },
      {
        _id: 'tt222',
        name: 'Unmarked Partial Play',
        type: 'series',
        removed: false,
        state: {
          watched: '',
          timeOffset: 420,
          flaggedWatched: 0,
        },
      },
      {
        _id: 'tt333',
        name: 'Removed Show',
        type: 'series',
        removed: true,
        state: {
          watched: makeWatchedString('tt333:1:3', 12, [0, 1, 2]),
        },
      },
      {
        _id: 'tt444',
        name: 'Your Name.',
        type: 'movie',
        removed: false,
        state: {
          flaggedWatched: 1,
          timesWatched: 1,
        },
      },
    ];

    const items = extractStremioWatchedItems(raw);
    expect(items).toHaveLength(4);
    expect(items.find((i) => i.name === 'Attack on Titan')).toMatchObject({ watchedCount: 8 });
    expect(items.find((i) => i.name === 'Removed Show')).toMatchObject({ watchedCount: 3 });
    expect(items.find((i) => i.name === 'Your Name.')).toMatchObject({ watchedCount: 1 });
  });

  it('proposes updates only when Stremio watched count strictly exceeds ledger progress and never downgrades or touches secrets', () => {
    const ledger: AnimeItem[] = [
      sampleAnime({ id: 1, nameEn: 'Attack on Titan', episodes: 25, watchedEps: 5, status: 'watching' }),
      sampleAnime({ id: 2, name: 'ناروتو', nameEn: 'Naruto', episodes: 220, watchedEps: 100, status: 'watching' }),
      sampleAnime({ id: 3, name: 'اسمك', nameEn: 'Your Name.', episodes: 1, watchedEps: 0, status: 'watchlater' }),
      sampleAnime({ id: 4, name: 'طي الكتمان [1]', nameEn: 'Secret 1', category: 'secret', episodes: 12, watchedEps: 0 }),
    ];

    const stremioItems = [
      { id: 'tt2560140', name: 'Attack on Titan', type: 'series', poster: null, watchedCount: 9, lastWatched: null, lastVideoId: null },
      { id: 'tt0409591', name: 'Naruto', type: 'series', poster: null, watchedCount: 12, lastWatched: null, lastVideoId: null },
      { id: 'tt5311514', name: 'Your Name.', type: 'movie', poster: null, watchedCount: 1, lastWatched: null, lastVideoId: null },
      { id: 'tt9999999', name: 'Secret 1', type: 'series', poster: null, watchedCount: 5, lastWatched: null, lastVideoId: null },
      { id: 'tt8888888', name: 'Unlisted Anime', type: 'series', poster: null, watchedCount: 3, lastWatched: null, lastVideoId: null },
    ];

    const diff = buildStremioSyncDiff(stremioItems, ledger);
    expect(diff.proposals).toHaveLength(2);
    expect(diff.proposals[0]).toMatchObject({
      animeId: 1,
      currentWatched: 5,
      proposedWatched: 9,
      deltaEpisodes: 4,
      proposedStatus: 'watching',
    });
    expect(diff.proposals[1]).toMatchObject({
      animeId: 3,
      currentWatched: 0,
      proposedWatched: 1,
      deltaEpisodes: 1,
      proposedStatus: 'done',
    });
    expect(diff.unchangedMatchedCount).toBe(1); // Naruto had 12 <= 100, untouched
    expect(diff.unmatchedWatched.map(i => i.name)).toContain('Unlisted Anime');
  });

  it('strictly verifies anime titles and rejects unrelated non-anime Western series/movies', () => {
    expect(isStrictAniListTitleMatch('Frieren: Beyond Journey\'s End', ['Frieren: Beyond Journey\'s End', 'Sousou no Frieren'])).toBe(true);
    expect(isStrictAniListTitleMatch('Solo Leveling (2024)', ['Solo Leveling', 'Ore dake Level Up na Ken'])).toBe(true);
    expect(isStrictAniListTitleMatch('Breaking Bad', ['Bad Boys', 'Break Blade'])).toBe(false);
    expect(isStrictAniListTitleMatch('Game of Thrones', ['Darwin\'s Game', 'No Game No Life'])).toBe(false);
  });

  it('produces a stable fingerprint for once-only Review Canvas dismissal', () => {
    const diff = buildStremioSyncDiff(
      [{ id: 'tt2560140', name: 'Attack on Titan', type: 'series', poster: null, watchedCount: 9, lastWatched: null, lastVideoId: null }],
      [sampleAnime({ id: 1, nameEn: 'Attack on Titan', episodes: 25, watchedEps: 5 })]
    );
    expect(buildStremioDiffFingerprint(diff)).toBe('u:1:9|');
  });

  it('emits no proposals on a re-scan after applying the prior proposal', () => {
    const items = [{
      id: 'tt2560140',
      name: 'Attack on Titan',
      type: 'series',
      poster: null,
      watchedCount: 9,
      lastWatched: null,
      lastVideoId: null,
    }];
    const ledger = [sampleAnime({ id: 1, episodes: 25, watchedEps: 5, status: 'watching' })];
    const firstDiff = buildStremioSyncDiff(items, ledger);
    expect(firstDiff.proposals).toHaveLength(1);

    const appliedLedger = ledger.map(anime => ({
      ...anime,
      watchedEps: firstDiff.proposals[0].proposedWatched,
      status: firstDiff.proposals[0].proposedStatus,
    }));
    const secondDiff = buildStremioSyncDiff(items, appliedLedger);

    expect(secondDiff.proposals).toEqual([]);
    expect(secondDiff.unchangedMatchedCount).toBe(1);
  });

  it('counts a matched anime only once when multiple unchanged Stremio records match it', () => {
    const unchanged: AnimeItem[] = [
      sampleAnime({ id: 1, nameEn: 'Attack on Titan', watchedEps: 20 }),
    ];
    const duplicateMatches = [
      { id: 'tt-a', name: 'Attack on Titan', type: 'series', poster: null, watchedCount: 10, lastWatched: null, lastVideoId: null },
      { id: 'tt-b', name: 'Attack on Titan', type: 'series', poster: null, watchedCount: 15, lastWatched: null, lastVideoId: null },
    ];

    const diff = buildStremioSyncDiff(duplicateMatches, unchanged);

    expect(diff.proposals).toEqual([]);
    expect(diff.unchangedMatchedCount).toBe(1);
  });

  it('counts opened episodes with video_id even when timeOffset is 0 and flaggedWatched is 0', () => {
    const raw = [
      {
        _id: 'tt555',
        name: 'Opened Only Anime',
        type: 'series',
        removed: false,
        state: {
          video_id: 'tt555:1:1',
          timeOffset: 0,
          flaggedWatched: 0,
          timesWatched: 0,
          watched: '',
        },
      },
      {
        _id: 'tt556',
        name: 'Opened Beyond Bitfield',
        type: 'series',
        removed: false,
        state: {
          video_id: 'tt556:1:6',
          timeOffset: 0,
          flaggedWatched: 0,
          watched: makeWatchedString('tt556:1:5', 25, [0, 1, 2, 3, 4]),
        },
      },
      {
        _id: 'tt557',
        name: 'Never Opened Library Item',
        type: 'series',
        removed: false,
        state: {
          video_id: '',
          timeOffset: 0,
          overallTimeWatched: 0,
          timesWatched: 0,
          flaggedWatched: 0,
          watched: '',
        },
      },
    ];

    const items = extractStremioWatchedItems(raw);
    expect(items).toHaveLength(2);
    expect(items.find(i => i.name === 'Opened Only Anime')).toMatchObject({
      watchedCount: 1,
      lastVideoId: 'tt555:1:1',
    });
    expect(items.find(i => i.name === 'Opened Beyond Bitfield')).toMatchObject({
      watchedCount: 6,
      lastVideoId: 'tt556:1:6',
    });
    expect(items.find(i => i.name === 'Never Opened Library Item')).toBeUndefined();
  });

  it('counts partially opened episodes with timeOffset: 5 or overallTimeWatched > 0', () => {
    const raw = [
      {
        _id: 'tt666',
        name: 'Five Seconds Played',
        type: 'series',
        removed: false,
        state: {
          watched: '',
          timeOffset: 5,
          flaggedWatched: 0,
          timesWatched: 0,
        },
      },
      {
        _id: 'tt667',
        name: 'Overall Time Watched Only',
        type: 'series',
        removed: false,
        state: {
          watched: '',
          timeOffset: 0,
          overallTimeWatched: 5,
          flaggedWatched: 0,
          timesWatched: 0,
        },
      },
    ];

    const items = extractStremioWatchedItems(raw);
    expect(items).toHaveLength(2);
    expect(items.find(i => i.name === 'Five Seconds Played')).toMatchObject({ watchedCount: 1 });
    expect(items.find(i => i.name === 'Overall Time Watched Only')).toMatchObject({ watchedCount: 1 });
  });
});
