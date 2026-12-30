/**
 * سياسة المزامنة الآمنة بين الأجهزة (منطق نقي قابل للاختبار بدون React أو شبكة).
 * القاعدة الذهبية: جهاز جديد أو تسجيل دخول لحساب مختلف لا يكتب أبداً فوق بيانات السحابة.
 */

export type HydrationDecision = 'use-server' | 'push-local' | 'noop';

export interface HydrationParams {
  authUserId: string | null;
  lastSyncedUserId: string | null;
  serverHasRecord: boolean;
  serverUpdatedAt: string | null;
  localUpdatedAt: string | null;
  localHasContent: boolean;
  localDirty: boolean;
}

export function decideHydrationAction(params: HydrationParams): HydrationDecision {
  const {
    authUserId,
    lastSyncedUserId,
    serverHasRecord,
    serverUpdatedAt,
    localUpdatedAt,
    localHasContent,
    localDirty,
  } = params;

  const serverTime = serverUpdatedAt ? Date.parse(serverUpdatedAt) || 0 : 0;
  const localTime = localUpdatedAt ? Date.parse(localUpdatedAt) || 0 : 0;
  const switchedToAuthedUser = Boolean(authUserId) && lastSyncedUserId !== authUserId;

  if (serverHasRecord) {
    // عند الدخول من جهاز جديد أو التبديل إلى حساب آخر: السحابة تفوز دائماً
    if (switchedToAuthedUser) return 'use-server';

    if (!localDirty) {
      if (!localTime || serverTime > localTime) return 'use-server';
      return 'noop';
    }

    // يوجد تعديل محلي غير مرفوع على نفس الجهاز/الحساب
    if (serverTime > localTime) return 'use-server';
    if (localTime > serverTime) return 'push-local';
    return 'noop';
  }

  // لا يوجد سجل بعد على الخادم لهذا الحساب (حساب جديد فارغ)
  return localHasContent || localDirty ? 'push-local' : 'noop';
}
