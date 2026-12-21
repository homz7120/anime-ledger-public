import React, { useState } from 'react';
import { Cloud, Loader2, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import type { GoogleAuthState } from '../hooks/useGoogleAuth';

interface PublicAuthGateProps {
  auth: GoogleAuthState;
}

export const PublicAuthGate: React.FC<PublicAuthGateProps> = ({ auth }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password || submitting) return;
    setSubmitting(true);
    try {
      await auth.signInWithEmail(email.trim(), password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 dir-rtl">
      <div className="w-full max-w-md rounded-2xl border border-purple-500/30 bg-gradient-to-b from-slate-900/95 to-slate-950 p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="text-center space-y-2">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-purple-500/40 bg-purple-950/60 text-purple-300">
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-100">السجل الشخصي للأنمي</h1>
          <p className="text-xs text-slate-400 leading-relaxed">
            سجّل الدخول أو أنشئ حسابك الخاص في ثوانٍ ليتم حفظ قائمتك وتقدمك بشكل معزول تماماً — لا أحد غيرك يرى قائمتك.
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 text-[11px] text-emerald-200 leading-relaxed flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
          <div>
            <strong>خصوصية كاملة:</strong> كل حساب يبدأ بقائمة فارغة خاصة به فقط، وتبقى مسجّلاً تلقائياً لمدة سنة كاملة.
            {auth.supabaseEnabled && (
              <span className="block mt-1 text-[10px] text-emerald-300">● سحابة Supabase الدائمة متصلة ونشطة.</span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs text-slate-300">
              <Mail className="h-3.5 w-3.5 text-sky-400" /> البريد الإلكتروني (Gmail أو أي بريد)
            </label>
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="yourname@gmail.com"
              required
              autoFocus
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs text-slate-300">
              <Lock className="h-3.5 w-3.5 text-sky-400" /> كلمة المرور (6 أحرف على الأقل)
            </label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={6}
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-purple-500 focus:outline-none"
            />
          </div>

          {auth.error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {auth.error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-purple-600 px-4 py-3 text-sm font-bold text-white hover:bg-purple-500 disabled:opacity-50 cursor-pointer shadow-lg shadow-purple-950/40 transition-all"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}
            <span>{submitting ? 'جارٍ الدخول وتجهيز سجلك...' : 'دخول / إنشاء حساب جديد'}</span>
          </button>

          <p className="text-center text-[11px] text-slate-500 leading-relaxed">
            أول مرة؟ اكتب بريدك وأي كلمة مرور وسيُنشأ حسابك تلقائياً. مسجّل من قبل؟ اكتب نفس البيانات لاسترجاع قائمتك فوراً.
          </p>
        </form>
      </div>
    </div>
  );
};
