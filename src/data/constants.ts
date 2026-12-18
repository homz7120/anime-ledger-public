import { AnimeCategory, AnimeStatus, CategoryMeta, StatusMeta } from '../types';

export const CATEGORY_COLORS: Record<AnimeCategory, CategoryMeta> = {
  action: { hex: '#ffa94d', label: 'أكشن', icon: '⚔' },
  adventure: { hex: '#38bdf8', label: 'مغامرات', icon: '🧭' },
  comedy: { hex: '#facc15', label: 'كوميديا', icon: '😄' },
  drama: { hex: '#f472b6', label: 'دراما', icon: '🎭' },
  fantasy: { hex: '#c084fc', label: 'فانتازيا', icon: '✨' },
  horror: { hex: '#ef4444', label: 'رعب', icon: '👻' },
  mecha: { hex: '#94a3b8', label: 'ميكا', icon: '🤖' },
  music: { hex: '#fb7185', label: 'موسيقى', icon: '🎵' },
  mystery: { hex: '#818cf8', label: 'غموض', icon: '🔎' },
  psychological: { hex: '#64b5f6', label: 'نفسي', icon: '⧗' },
  romance: { hex: '#ff8787', label: 'رومانسي', icon: '♡' },
  scifi: { hex: '#22d3ee', label: 'خيال علمي', icon: '🚀' },
  slice_of_life: { hex: '#4ade80', label: 'شريحة من الحياة', icon: '☕' },
  sports: { hex: '#fb923c', label: 'رياضي', icon: '⚽' },
  supernatural: { hex: '#a855f7', label: 'خارق للطبيعة', icon: '🌀' },
  thriller: { hex: '#f43f5e', label: 'إثارة وتشويق', icon: '🔥' },
  classic: { hex: '#7c5ce8', label: 'كلاسيكيات', icon: '★' },
  heavy: { hex: '#ff6b6b', label: 'عمالقة', icon: '⚡' },
  watchlater: { hex: '#ff9f43', label: 'المشاهدة لاحقاً', icon: '⏳' },
  misc: { hex: '#4db8a8', label: 'متفرقات', icon: '◆' },
  secret: { hex: '#595959', label: 'طي الكتمان', icon: '🔒' },
};

export function getCategoryMeta(cat: string): CategoryMeta {
  return (
    (CATEGORY_COLORS as Record<string, CategoryMeta>)[cat] || {
      hex: '#94a3b8',
      label: cat,
      icon: '◆',
    }
  );
}

/** تحويل تصنيفات AniList/MAL الإنجليزية إلى أقرب تصنيف أنمي حقيقي */
export function inferGenreCategory(genres?: string[] | null): AnimeCategory {
  if (!Array.isArray(genres) || genres.length === 0) return 'action';
  const normalized = genres.map(g => String(g || '').toLowerCase().trim());

  const rules: Array<[RegExp, AnimeCategory]> = [
    [/sports/, 'sports'],
    [/psychological/, 'psychological'],
    [/horror/, 'horror'],
    [/thriller|suspense/, 'thriller'],
    [/mystery/, 'mystery'],
    [/mecha/, 'mecha'],
    [/music/, 'music'],
    [/sci-?fi|science fiction/, 'scifi'],
    [/romance/, 'romance'],
    [/slice of life/, 'slice_of_life'],
    [/supernatural/, 'supernatural'],
    [/fantasy|mahou shoujo/, 'fantasy'],
    [/comedy/, 'comedy'],
    [/adventure/, 'adventure'],
    [/drama/, 'drama'],
    [/action/, 'action'],
  ];

  // نعطي أولوية للتصنيفات المميزة أولاً، ثم نطابق حسب الترتيب
  for (const [pattern, category] of rules) {
    if (normalized.some(g => pattern.test(g))) return category;
  }
  return 'action';
}

export const STATUSES: Record<AnimeStatus, StatusMeta> = {
  done: { label: '✓ مكتمل', color: '#00e5a0', dot: '●' },
  watching: { label: '► يتابع', color: '#ffd700', dot: '◉' },
  paused: { label: '⏸ متوقف', color: '#ff6b6b', dot: '◌' },
  partial: { label: '◐ جزئي', color: '#a78bfa', dot: '◑' },
  upcoming: { label: '○ قادماً', color: '#60a5fa', dot: '○' },
  watchlater: { label: '⏳ لاحقاً', color: '#ff9f43', dot: '⏳' },
};

export const PEAK_ITEMS: string[] = [];
