import type { AniListNode } from '../src/lib/seasons';
import type { AnimeItem } from '../src/types';

let nextId = 1000;
export function node(partial: Omit<Partial<AniListNode>, 'title'> & { title?: string | AniListNode['title'] }): AniListNode {
  const t = partial.title;
  return {
    id: partial.id ?? nextId++,
    title: typeof t === 'string' ? { english: t, romaji: t } : t ?? { english: 'X', romaji: 'X' },
    format: partial.format ?? 'TV',
    status: partial.status ?? 'FINISHED',
    startDate: partial.startDate ?? { year: 2020, month: 1, day: 1 },
    episodes: partial.episodes ?? 12,
    nextAiringEpisode: partial.nextAiringEpisode ?? null,
    siteUrl: partial.siteUrl ?? null,
    popularity: partial.popularity ?? 1000,
    synonyms: partial.synonyms ?? [],
    relations: 'relations' in partial ? partial.relations : { edges: [] },
  };
}

export const sequel = (n: AniListNode) => ({ relationType: 'SEQUEL', node: n });
export const rel = (type: string, n: AniListNode) => ({ relationType: type, node: n });

export function anime(partial: Partial<AnimeItem>): AnimeItem {
  return {
    id: partial.id ?? 1,
    name: partial.name ?? 'اسم',
    nameEn: partial.nameEn ?? 'Name',
    status: partial.status ?? 'watching',
    category: partial.category ?? 'action',
    rating: partial.rating ?? null,
    episodes: partial.episodes ?? 12,
    watchedEps: partial.watchedEps ?? 0,
    synopsis: partial.synopsis ?? '',
    ...partial,
  };
}

/** localStorage بسيط في الذاكرة لبيئة Node */
export function installMemoryStorage() {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
  return store;
}
