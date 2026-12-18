import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cloud, LogIn, LogOut, ShieldCheck, X } from 'lucide-react';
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
  const gsiBtnRef = useRef<HTMLDivElement>(null);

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
        // Ignore script load error; user sees fallback message
      });
    return () => {
      cancelled = true;
    };
  }, [showModal, auth.enabled, auth.googleClientId, auth.user, auth.signInWithCredential]);

  if (auth.user) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/35 bg-emerald-950/35 px-2.5 py-1.5 text-xs text-emerald-200">
        {auth.user.picture ? (
          <img
            src={auth.user.picture}
            alt={auth.user.name}
            referrerPolicy="no-referrer"
            className="h-5 w-5 rounded-full border border-emerald-400/50"
          />
        ) : (
          <Cloud className="h-4 w-4 text-emerald-400" />
        )}
        <span className="hidden sm:inline max-w-[120px] truncate font-medium" title={auth.user.email}>
          {auth.user.name}
        </span>
        <button
          type="button"
          onClick={auth.logout}
          title="تسجيل الخروج من حساب Google"
          className="rounded p-0.5 text-slate-400 hover:text-rose-300 cursor-pointer"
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
        title="تسجيل الدخول بحساب Google لحفظ سجلك مرتبطاً بحسابك"
        className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-950/40 px-3 py-2 text-xs sm:text-sm font-medium text-sky-200 transition-all hover:bg-sky-900/60 active:scale-95 cursor-pointer"
      >
        <LogIn className="h-4 w-4 text-sky-300" />
        <span className="hidden sm:inline">حساب Google</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm dir-rtl"
          onClick={() => setShowModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-sky-500/35 bg-slate-950 p-5 shadow-2xl space-y-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                <Cloud className="h-4 w-4 text-sky-400" />
                <span>الحفظ بحساب Google</span>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-slate-800 bg-slate-900 p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 text-xs text-emerald-200 leading-relaxed flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              <div>
                <strong>حفظ دائم على جهازك:</strong> حتى بدون تسجيل الدخول، كل أنمي تضيفه يُحفظ <strong>بشكل دائم في ذاكرة جهازك (localStorage)</strong> وليس للجلسة فقط.
              </div>
            </div>

            {auth.enabled ? (
              <div className="space-y-3 text-center">
                <p className="text-xs text-slate-300 leading-relaxed">
                  سجّل الدخول بحساب Google لحفظ سجلك في ملف معزول خاص بحسابك واسترجاعه تلقائياً عند الدخول.
                </p>
                <div className="flex justify-center py-2">
                  <div ref={gsiBtnRef} />
                </div>
                {auth.error && (
                  <p className="text-xs text-rose-300">{auth.error}</p>
                )}
              </div>
            ) : (
              <div className="space-y-2.5 rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs text-amber-100 leading-relaxed">
                <div className="flex items-center gap-1.5 font-bold text-amber-300">
                  <ShieldCheck className="h-4 w-4" />
                  <span>لتفعيل زر تسجيل الدخول بحساب Google على Render:</span>
                </div>
                <ol className="list-decimal list-inside space-y-1 text-[11px] text-slate-300">
                  <li>افتح Google Cloud Console ← APIs &amp; Services ← Credentials ← Create OAuth Client ID (Web application).</li>
                  <li>أضف رابط موقعك على Render في <strong>Authorized JavaScript origins</strong>.</li>
                  <li>انسخ الـ Client ID وأضفه في متغيرات البيئة على Render باسم <code className="text-sky-300">GOOGLE_CLIENT_ID</code>.</li>
                </ol>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
};
