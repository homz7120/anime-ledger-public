import { describe, expect, it } from 'vitest';
import { normalizeEpisodeMinutes } from '../src/services/jikanApi';

describe('episode runtime normalization', () => {
  it('accepts numeric duration metadata', () => {
    expect(normalizeEpisodeMinutes(24)).toBe(24);
    expect(normalizeEpisodeMinutes(0)).toBeNull();
    expect(normalizeEpisodeMinutes(800)).toBe(300);
  });

  it('parses common Jikan duration strings', () => {
    expect(normalizeEpisodeMinutes('24 min per ep')).toBe(24);
    expect(normalizeEpisodeMinutes('1 hr 45 min')).toBe(105);
    expect(normalizeEpisodeMinutes('23 minutes')).toBe(23);
  });

  it('handles null, unsupported formats, and strings without a duration', () => {
    expect(normalizeEpisodeMinutes(null)).toBeNull();
    expect(normalizeEpisodeMinutes('Unknown')).toBeNull();
    expect(normalizeEpisodeMinutes('')).toBeNull();
  });
});
