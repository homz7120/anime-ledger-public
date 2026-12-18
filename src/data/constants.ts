import { AnimeCategory, AnimeStatus, CategoryMeta, StatusMeta } from '../types';

export const CATEGORY_COLORS: Record<AnimeCategory, CategoryMeta> = {
  classic: { hex: '#7c5ce8', label: 'كلاسيكيات', icon: '★' },
  heavy: { hex: '#ff6b6b', label: 'عمالقة', icon: '⚡' },
  action: { hex: '#ffa94d', label: 'أكشن', icon: '⚔' },
  romance: { hex: '#ff8787', label: 'رومانسي', icon: '♡' },
  psychological: { hex: '#64b5f6', label: 'نفسي', icon: '⧗' },
  watchlater: { hex: '#ff9f43', label: 'المشاهدة لاحقاً', icon: '⏳' },
  misc: { hex: '#4db8a8', label: 'متفرقات', icon: '◆' },
  secret: { hex: '#595959', label: 'طي الكتمان', icon: '🔒' },
};

export const STATUSES: Record<AnimeStatus, StatusMeta> = {
  done: { label: '✓ مكتمل', color: '#00e5a0', dot: '●' },
  watching: { label: '► يتابع', color: '#ffd700', dot: '◉' },
  paused: { label: '⏸ متوقف', color: '#ff6b6b', dot: '◌' },
  partial: { label: '◐ جزئي', color: '#a78bfa', dot: '◑' },
  upcoming: { label: '○ قادماً', color: '#60a5fa', dot: '○' },
  watchlater: { label: '⏳ لاحقاً', color: '#ff9f43', dot: '⏳' },
};

export const PEAK_ITEMS = [
  'Hunter x Hunter',
  'Attack on Titan'
];
