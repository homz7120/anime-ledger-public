import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cloud, Loader2, LogOut, Mail, Lock, X } from 'lucide-react';
import { useModalBehavior } from '../hooks/useModalBehavior';
import type { GoogleAuthState } from '../hooks/useGoogleAuth';

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (opts: {
            client_id: string;
            callback: (resp: { credential?: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
          prompt: () => void;
        };
      };
    };
  }
}

let gsiScriptPromise: Promise<void> | null = null;
function loadGoogleGsiScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiScriptPromise) {
    gsiScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('GSI failed')), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('GSI failed'));
      document.head.appendChild(script);
    });
  }
  return gsiScriptPromise;
}

interface GoogleAccountButtonProps {
  auth: GoogleAuthState;
}

export const GoogleAccountButton: React.FC<GoogleAccountButtonProps> = ({ auth }) => {
  const [showModal, setShowModal] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');
  const [submitting, setSubmitting] = useState(false);
  const gsiBtnRef = useRef<HTMLDivElement>(null);
  useModalBehavior(showModal, () => setShowModal(false));

  useEffect(() => {
    if (!showModal || !auth.enabled || !auth.googleClientId || auth.user) return;
    let cancelled = false;
    loadGoogleGsiScript()
      .then(() => {
        if (cancelled || !gsiBtnRef.current || !window.google?.accounts?.id) return;
        window.google.accounts.id.initialize({
          client_id: auth.googleClientId!,
          callback: async resp => {
            if (resp.credential) {
              const signedIn = await auth.signInWithCredential(resp.credential);
              if (signedIn) setShowModal(false);
            }
          },
        });
        gsiBtnRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(gsiBtnRef.current, {
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'signin_with',
          locale: 'ar',
          width: 280,
        });
      })
      .catch(() => {
        // Ignore script load error
      });
    return () => {
      cancelled = true;
    };
  }, [showModal, auth.enabled, auth.googleClientId, auth.user, auth.signInWithCredential]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || submitting) return;
    setSubmitting(true);
    try {
      const signedIn = await auth.signInWithEmail(email.trim(), password, emailMode);
      if (signedIn) {
        setPassword('');
        setShowModal(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (auth.user) {
    return (
      <div className="flex items-center gap-1.5 sm:gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-2 sm:px-2.5 py-1.5 text-xs text-emerald-200 min-w-0">
        {auth.user.picture ? (
          <img
            src={auth.user.picture}
            alt={auth.user.name}
            referrerPolicy="no-referrer"
            className="h-5 w-5 rounded-full border border-emerald-400/50 shrink-0"
          />
        ) : (
          <Cloud className="h-4 w-4 text-emerald-400 shrink-0" />
        )}
        <span className="hidden lg:inline max-w-[140px] truncate font-medium" title={auth.user.email}>
          {auth.user.email || auth.user.name}
        </span>
        <button
          type="button"
          onClick={auth.logout}
          title="تسجيل الخروج من الحفظ السحابي"
          aria-label="تسجيل الخروج من الحفظ السحابي"
          className="rounded p-1 text-slate-400 hover:text-rose-300 cursor-pointer shrink-0"
        >
          <LogOut className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowModal(true)}
        title="الحفظ السحابي بحساب Gmail أو أي بريد إلكتروني"
        aria-label="الحفظ السحابي"
        className="touch-btn flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-950/40 px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium text-sky-200 transition-all hover:bg-sky-900/60 active:scale-95 cursor-pointer shrink-0"
      >
        <Cloud className="h-4 w-4 text-sky-300" />
        <span className="hidden xl:inline">الحفظ السحابي</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm dir-rtl"
          onClick={() => setShowModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="الحفظ السحابي"
            className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-t-2xl sm:rounded-2xl border border-sky-500/35 bg-slate-950 p-5 safe-pb shadow-2xl space-y-4 animate-sheetUp sm:animate-fadeIn"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Cloud className="h-4 w-4 text-sky-400" />
                <span>الحفظ السحابي (Cloud Save)</span>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="إغلاق"
                className="touch-btn inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 text-xs text-emerald-200 leading-relaxed flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              <div>
                <strong>حفظ بسيط بدون تعقيد:</strong> سجّل بحساب <strong>Gmail</strong> (أو أي بريد) وكلمة مرور، وسيُحفظ سجلّك تلقائياً ويُسترجع من أي جهاز.
                {auth.supabaseEnabled ? (
                  <span className="block mt-1 text-[10px] text-emerald-300">● سحابة Supabase الدائمة متصلة ونشطة.</span>
                ) : (
                  <span className="block mt-1 text-[10px] text-slate-400">● محفوظ دائماً على جهازك + خادم الموقع (يدعم سحابة Supabase المجانية عند ربطها).</span>
                )}
              </div>
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-400">
                  <Mail className="h-3.5 w-3.5" /> البريد الإلكتروني (Gmail أو أي بريد)
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 flex items-center gap-1 text-[11px] text-slate-400">
                  <Lock className="h-3.5 w-3.5" /> كلمة المرور (6 أحرف على الأقل)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={6}
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              {auth.error && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-200">
                  {auth.error}
                </div>
              )}

              <button
                type="button"
                onClick={() => setEmailMode(mode => mode === 'login' ? 'register' : 'login')}
                className="touch-btn w-full text-xs font-medium text-sky-300 hover:text-sky-200 cursor-pointer"
              >
                {emailMode === 'login' ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="touch-btn w-full inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50 cursor-pointer shadow-lg shadow-sky-950/40"
              >
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}
                <span>
                  {submitting
                    ? 'جارٍ الدخول والمزامنة...'
                    : emailMode === 'login' ? 'تسجيل الدخول' : 'إنشاء حساب جديد'}
                </span>
              </button>

              <p className="text-center text-[10px] text-slate-500">
                تبقى الجلسة مسجلة لمدة سنة كاملة، وبياناتك محفوظة في حسابك.
              </p>
            </form>

            {auth.enabled && (
              <div className="border-t border-slate-800 pt-3 space-y-2 text-center">
                <div className="text-[11px] text-slate-400">أو الدخول السريع عبر Google</div>
                <div className="flex justify-center">
                  <div ref={gsiBtnRef} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
