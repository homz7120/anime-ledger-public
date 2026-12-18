import { useCallback, useEffect, useState } from 'react';

export interface GoogleAuthUser {
  sub: string;
  email: string;
  name: string;
  picture: string | null;
}

export interface GoogleAuthState {
  user: GoogleAuthUser | null;
  googleClientId: string | null;
  enabled: boolean;
  publicEdition: boolean;
  loading: boolean;
  error: string | null;
  signInWithCredential: (credential: string) => Promise<GoogleAuthUser | null>;
  logout: () => Promise<void>;
}

export function useGoogleAuth(onToast?: (msg: string) => void): GoogleAuthState {
  const [user, setUser] = useState<GoogleAuthUser | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [publicEdition, setPublicEdition] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [cfgRes, meRes] = await Promise.all([
          fetch('/api/auth/config').catch(() => null),
          fetch('/api/auth/me').catch(() => null),
        ]);
        if (!active) return;
        if (cfgRes?.ok) {
          const cfg = await cfgRes.json();
          setGoogleClientId(cfg?.googleClientId || null);
          setPublicEdition(Boolean(cfg?.publicEdition));
        }
        if (meRes?.ok) {
          const me = await meRes.json();
          setUser(me?.user || null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const signInWithCredential = useCallback(
    async (credential: string): Promise<GoogleAuthUser | null> => {
      setError(null);
      try {
        const res = await fetch('/api/auth/google', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.user) {
          const msg = data?.error || 'تعذر تسجيل الدخول بحساب Google.';
          setError(msg);
          onToast?.(msg);
          return null;
        }
        setUser(data.user);
        onToast?.(`✅ مرحباً ${data.user.name} — تم ربط حساب Google ومزامنة سجلك!`);
        return data.user;
      } catch {
        const msg = 'تعذر الاتصال بالخادم لتسجيل الدخول بحساب Google.';
        setError(msg);
        onToast?.(msg);
        return null;
      }
    },
    [onToast]
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    onToast?.('تم تسجيل الخروج من حساب Google. بياناتك ما زالت محفوظة محلياً على جهازك.');
  }, [onToast]);

  return {
    user,
    googleClientId,
    enabled: Boolean(googleClientId),
    publicEdition,
    loading,
    error,
    signInWithCredential,
    logout,
  };
}
