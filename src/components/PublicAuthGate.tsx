import React, { useState } from 'react';
import { Cloud, Languages, Loader2, Lock, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import type { GoogleAuthState } from '../hooks/useGoogleAuth';
import { useI18n } from '../lib/i18n';

interface PublicAuthGateProps {
  auth: GoogleAuthState;
}

export const PublicAuthGate: React.FC<PublicAuthGateProps> = ({ auth }) => {
  const { t, toggleLanguage } = useI18n();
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
    <div className="app-shell min-h-screen flex items-center justify-center p-4 relative">
      <button
        type="button"
        onClick={toggleLanguage}
        aria-label={t('app.switchLangLabel')}
        title={t('app.switchLangLabel')}
        className="app-secondary-btn fixed top-4 end-4 z-10 inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer backdrop-blur-md transition"
      >
        <Languages className="h-4 w-4" style={{ color: 'var(--app-accent-text)' }} />
        <span>{t('app.langSwitchBadge')}</span>
      </button>

      <div className="app-panel w-full max-w-md rounded-2xl border p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="text-center space-y-2">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border"
            style={{
              backgroundColor: 'var(--app-accent-soft)',
              borderColor: 'var(--app-accent-border)',
              color: 'var(--app-accent-text)',
            }}
          >
            <Sparkles className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-[var(--app-text)]">{t('auth.title')}</h1>
          <p className="text-xs text-[var(--app-text-muted)] leading-relaxed">{t('auth.subtitle')}</p>
        </div>

        <div
          className="rounded-xl border p-3 text-[11px] leading-relaxed flex items-start gap-2"
          style={{
            backgroundColor: 'var(--app-success-soft)',
            borderColor: 'var(--app-success-border)',
            color: 'var(--app-success-text)',
          }}
        >
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            <strong>{t('auth.privacyTitle')}</strong> {t('auth.privacyDesc')}
            {auth.supabaseEnabled && (
              <span className="block mt-1 text-[10px] opacity-90">{t('auth.supabaseActive')}</span>
            )}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs text-[var(--app-text)]">
              <Mail className="h-3.5 w-3.5" style={{ color: 'var(--app-info-text)' }} /> {t('auth.emailLabel')}
            </label>
            <input
              type="email"
              dir="ltr"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="yourname@gmail.com"
              required
              autoFocus
              className="app-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1.5 text-xs text-[var(--app-text)]">
              <Lock className="h-3.5 w-3.5" style={{ color: 'var(--app-info-text)' }} /> {t('auth.passwordLabel')}
            </label>
            <input
              type="password"
              dir="ltr"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              minLength={6}
              required
              className="app-input w-full rounded-xl border px-3.5 py-2.5 text-sm"
            />
          </div>

          {auth.error && (
            <div
              className="rounded-xl border p-3 text-xs"
              style={{
                backgroundColor: 'var(--app-danger-soft)',
                borderColor: 'var(--app-danger-border)',
                color: 'var(--app-danger-text)',
              }}
              dir="auto"
            >
              {auth.error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="app-accent-btn w-full inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold disabled:opacity-50 cursor-pointer shadow-md transition-all"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Cloud className="h-4 w-4" />}
            <span>{submitting ? t('auth.submitting') : t('auth.submit')}</span>
          </button>

          <p className="text-center text-[11px] text-[var(--app-text-muted)] leading-relaxed">{t('auth.hint')}</p>
        </form>
      </div>
    </div>
  );
};
