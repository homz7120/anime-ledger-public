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
  supabaseEnabled: boolean;
  serverGeminiConfigured: boolean;
  publicEdition: boolean;
  loading: boolean;
  error: string | null;
  signInWithEmail: (
    email: string,
    password: string,
    mode?: 'login' | 'register' | 'auto'
  ) => Promise<GoogleAuthUser | null>;
  signInWithCredential: (credential: string) => Promise<GoogleAuthUser | null>;
  logout: () => Promise<void>;
}

export function useGoogleAuth(onToast?: (msg: string) => void): GoogleAuthState {
  const [user, setUser] = useState<GoogleAuthUser | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [supabaseEnabled, setSupabaseEnabled] = useState(false);
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);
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
          setSupabaseEnabled(Boolean(cfg?.supabaseEnabled));
          setServerGeminiConfigured(Boolean(cfg?.serverGeminiConfigured));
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

  const signInWithEmail = useCallback(
    async (email: string, password: string, mode: 'login' | 'register' | 'auto' = 'auto'): Promise<GoogleAuthUser | null> => {
      setError(null);
      try {
        const res = await fetch('/api/auth/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), password, mode }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.user) {
          const msg = data?.error || 'تعذر تسجيل الدخول إلى الحفظ السحابي.';
          setError(msg);
          return null;
        }
        setUser(data.user);
        onToast?.(
          data.created
            ? `✅ تم إنشاء حسابك السحابي (${data.user.email}) وحفظ سجلك!`
            : `✅ مرحباً ${data.user.name} — تمت مزامنة سجلك السحابي!`
        );
        return data.user;
      } catch {
        const msg = 'تعذر الاتصال بالخادم لتسجيل الدخول.';
        setError(msg);
        return null;
      }
    },
    [onToast]
  );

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
    onToast?.('تم تسجيل الخروج. بياناتك ما زالت محفوظة محلياً على جهازك.');
  }, [onToast]);

  return {
    user,
    googleClientId,
    enabled: Boolean(googleClientId),
    supabaseEnabled,
    serverGeminiConfigured,
    publicEdition,
    loading,
    error,
    signInWithEmail,
    signInWithCredential,
    logout,
  };
}
