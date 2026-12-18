import { beforeEach, describe, expect, it } from 'vitest';
import { anime, installMemoryStorage } from './helpers';
import {
  applyOneTimeMigrations,
  forgetDeleted,
  isDeleted,
  loadDeletedTitles,
  loadSavedList,
  rememberDeleted,
  saveList,
} from '../src/lib/storage';

beforeEach(() => {
  installMemoryStorage();
});

describe('الترحيلات لمرة واحدة', () => {
  it('تُطبق مرة واحدة ثم تحترم تعديلات المستخدم', () => {
    const items = [
      anime({ id: 1, nameEn: 'Takamine-san' }),
      anime({ id: 2, nameEn: 'Kamisama Hajimemashita', status: 'watching', episodes: 25 }),
    ];
    const first = applyOneTimeMigrations(items);
    expect(first.map(a => a.nameEn)).toEqual(['Kamisama Hajimemashita']);
    expect(first[0].status).toBe('done');

    const edited = [{ ...first[0], status: 'watching' as const }];
    expect(applyOneTimeMigrations(edited)[0].status).toBe('watching');
  });
});

describe('سجل المحذوفات', () => {
  it('يتذكر المحذوف وينساه عند الإضافة من جديد', () => {
    const a = anime({ name: 'ناروتو', nameEn: 'Naruto' });
    rememberDeleted(a);
    expect(isDeleted(anime({ nameEn: 'naruto' }), loadDeletedTitles())).toBe(true);
    forgetDeleted(a);
    expect(isDeleted(a, loadDeletedTitles())).toBe(false);
  });
});

describe('الحفظ والتحميل', () => {
  it('يحفظ ويقرأ القائمة ويتجاهل البيانات التالفة', () => {
    saveList([anime({ id: 3 })]);
    expect(loadSavedList()?.[0].id).toBe(3);
    localStorage.setItem('anime_ledger_v12_2_data', '{bad json');
    expect(loadSavedList()).toBeNull();
  });
});
