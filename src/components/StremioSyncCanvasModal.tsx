import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  KeyRound,
  Layers,
  Loader2,
  LogOut,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import { AnimeItem, CategorySystem } from '../types';
import { STATUSES } from '../data/constants';
import {
  buildStremioDiffFingerprint,
  buildStremioSyncDiff,
  fetchStremioWatched,
  filterIgnoredStremioDiff,
  resolveNewAnimeFromStremio,
  stremioLogin,
  StremioIgnoredStore,
  StremioNewAnimeProposal,
  StremioSyncDiff,
  StremioSyncProposal,
} from '../services/stremioSync';
import { useModalBehavior } from '../hooks/useModalBehavior';
import { useI18n } from '../lib/i18n';

export const STREMIO_AUTH_KEY_STORAGE = 'stremio_session_auth_key_v1';
export const STREMIO_EMAIL_STORAGE = 'stremio_session_email_v1';
export const STREMIO_DISMISSED_FP_STORAGE = 'stremio_dismissed_diff_fp_v1';

interface StremioSyncCanvasModalProps {
  isOpen: boolean;
  onClose: () => void;
  animeList: AnimeItem[];
  onApplyProposals: (
    updates: StremioSyncProposal[],
    newAnimes: StremioNewAnimeProposal[]
  ) => Promise<void> | void;
  initialDiff?: StremioSyncDiff | null;
  onDiffUpdated?: (diff: StremioSyncDiff | null) => void;
  stremioIgnored?: StremioIgnoredStore;
  onIgnoreProposals?: (
    updates: StremioSyncProposal[],
    newAnimes: StremioNewAnimeProposal[]
  ) => void;
  onClearIgnored?: () => void;
  onDismissFingerprint?: (fp: string | null) => void;
  categorySystem?: CategorySystem;
  contentFilterAllowlist?: number[];
  contentFilterBlocklist?: number[];
}

export const StremioSyncCanvasModal: React.FC<StremioSyncCanvasModalProps> = ({
  isOpen,
  onClose,
  animeList,
  onApplyProposals,
  initialDiff = null,
  onDiffUpdated,
  stremioIgnored,
  onIgnoreProposals,
  onClearIgnored,
  onDismissFingerprint,
  categorySystem = 'expanded' as CategorySystem,
  contentFilterAllowlist = [],
  contentFilterBlocklist = [],
}) => {
  const [authKey, setAuthKey] = useState<string>(() => {
    try {
      return localStorage.getItem(STREMIO_AUTH_KEY_STORAGE) || sessionStorage.getItem(STREMIO_AUTH_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [accountEmail, setAccountEmail] = useState<string>(() => {
    try {
      return localStorage.getItem(STREMIO_EMAIL_STORAGE) || sessionStorage.getItem(STREMIO_EMAIL_STORAGE) || '';
    } catch {
      return '';
    }
  });

  const [loginMode, setLoginMode] = useState<'credentials' | 'authKey'>('credentials');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [keyInput, setKeyInput] = useState('');

  const [loading, setLoading] = useState(false);
  const [resolvingAnime, setResolvingAnime] = useState(false);
  const [applying, setApplying] = useState(false);
  const { t, statusLabel, categoryLabel, fmtNum, fmtTime } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [diff, setDiff] = useState<StremioSyncDiff | null>(initialDiff);
  const [selectedUpdateIds, setSelectedUpdateIds] = useState<Set<number>>(new Set());
  const [selectedNewIds, setSelectedNewIds] = useState<Set<number>>(new Set());
  const [showIgnoredNonAnime, setShowIgnoredNonAnime] = useState(false);
  const scanningRef = useRef(false);

  const applyIgnoredFilter = (raw: StremioSyncDiff): StremioSyncDiff =>
    stremioIgnored ? filterIgnoredStremioDiff(raw, stremioIgnored) : raw;

  useEffect(() => {
    if (initialDiff && !scanningRef.current) {
      const nextDiff = stremioIgnored ? filterIgnoredStremioDiff(initialDiff, stremioIgnored) : initialDiff;
      setDiff(nextDiff);
      setSelectedUpdateIds(new Set(nextDiff.proposals.map(p => p.animeId)));
      setSelectedNewIds(new Set(nextDiff.newAnimeProposals.map(n => n.anilistId)));
    }
  }, [initialDiff, stremioIgnored]);

  const rememberDismissedDiff = (currentDiff: StremioSyncDiff | null) => {
    if (!currentDiff) return;
    try {
      const fp = buildStremioDiffFingerprint(currentDiff);
      if (fp && fp !== '|') {
        localStorage.setItem(STREMIO_DISMISSED_FP_STORAGE, fp);
        onDismissFingerprint?.(fp);
      }
    } catch {
      // ignore
    }
  };

  const handleDismiss = () => {
    rememberDismissedDiff(diff);
    onClose();
  };

  useModalBehavior(isOpen, handleDismiss);

  if (!isOpen) return null;

  const persistSession = (nextKey: string, nextEmail: string) => {
    setAuthKey(nextKey);
    setAccountEmail(nextEmail);
    try {
      if (nextKey) {
        localStorage.setItem(STREMIO_AUTH_KEY_STORAGE, nextKey);
        if (nextEmail) localStorage.setItem(STREMIO_EMAIL_STORAGE, nextEmail);
      } else {
        localStorage.removeItem(STREMIO_AUTH_KEY_STORAGE);
        localStorage.removeItem(STREMIO_EMAIL_STORAGE);
        localStorage.removeItem(STREMIO_DISMISSED_FP_STORAGE);
        sessionStorage.removeItem(STREMIO_AUTH_KEY_STORAGE);
        sessionStorage.removeItem(STREMIO_EMAIL_STORAGE);
        sessionStorage.removeItem(STREMIO_DISMISSED_FP_STORAGE);
      }
    } catch {
      // ignore storage errors
    }
  };

  const runSync = async (activeKey: string) => {
    scanningRef.current = true;
    setLoading(true);
    setResolvingAnime(false);
    setError(null);
    try {
      const { items, syncedAt } = await fetchStremioWatched(activeKey);
      const baseDiff = applyIgnoredFilter(buildStremioSyncDiff(items, animeList));
      setDiff(baseDiff);
      setSelectedUpdateIds(new Set(baseDiff.proposals.map(p => p.animeId)));
      setSelectedNewIds(new Set());
      setLastSyncedAt(syncedAt);
      onDiffUpdated?.(baseDiff);
      setLoading(false);

      if (baseDiff.unmatchedWatched.length > 0) {
        setResolvingAnime(true);
        const verifiedNewAnime = await resolveNewAnimeFromStremio(baseDiff.unmatchedWatched, animeList, {
          categorySystem,
          contentFilterOverrides: {
            allowlist: contentFilterAllowlist,
            blocklist: contentFilterBlocklist,
          },
        });
        const verifiedStremioIds = new Set(verifiedNewAnime.map(n => n.stremioId));
        const remainingNonAnime = baseDiff.unmatchedWatched.filter(u => !verifiedStremioIds.has(u.id));
        const enrichedDiff: StremioSyncDiff = applyIgnoredFilter({
          ...baseDiff,
          newAnimeProposals: verifiedNewAnime,
          unmatchedWatched: remainingNonAnime,
        });
        setDiff(enrichedDiff);
        setSelectedNewIds(new Set(enrichedDiff.newAnimeProposals.map(n => n.anilistId)));
        onDiffUpdated?.(enrichedDiff);
        setResolvingAnime(false);
      }
    } catch (err: any) {
      const errorMessage = err?.message || '';
      if (/\u0627\u0646\u062a\u0647\u062a \u062c\u0644\u0633\u0629|auth.?key.*invalid|invalid.*auth.?key|unauthori[sz]ed|session.*(?:expired|invalid)/i.test(errorMessage)) {
        persistSession('', '');
        setDiff(null);
        setSelectedUpdateIds(new Set());
        setSelectedNewIds(new Set());
        setError(t('stremio.sessionExpiredErr'));
      } else {
        setError(errorMessage || t('stremio.fetchError'));
      }
      setLoading(false);
      setResolvingAnime(false);
    } finally {
      scanningRef.current = false;
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (loginMode === 'authKey') {
      const cleanKey = keyInput.trim();
      if (cleanKey.length < 10) {
        setError(t('stremio.invalidKey'));
        return;
      }
      persistSession(cleanKey, t('stremio.keySessionName'));
      setKeyInput('');
      await runSync(cleanKey);
      return;
    }

    if (!emailInput.trim() || !passwordInput) {
      setError(t('stremio.missingCreds'));
      return;
    }

    setLoading(true);
    try {
      const session = await stremioLogin(emailInput.trim(), passwordInput);
      setPasswordInput('');
      persistSession(session.authKey, session.email);
      await runSync(session.authKey);
    } catch (err: any) {
      setError(err?.message || t('stremio.loginError'));
      setLoading(false);
    }
  };

  const handleLogout = () => {
    persistSession('', '');
    setDiff(null);
    setSelectedUpdateIds(new Set());
    setSelectedNewIds(new Set());
    setError(null);
    setLastSyncedAt(null);
    onDiffUpdated?.(null);
  };

  const toggleUpdateItem = (animeId: number) => {
    setSelectedUpdateIds(prev => {
      const next = new Set(prev);
      if (next.has(animeId)) next.delete(animeId);
      else next.add(animeId);
      return next;
    });
  };

  const toggleNewItem = (anilistId: number) => {
    setSelectedNewIds(prev => {
      const next = new Set(prev);
      if (next.has(anilistId)) next.delete(anilistId);
      else next.add(anilistId);
      return next;
    });
  };

  const proposals = diff?.proposals ?? [];
  const newAnimeProposals = diff?.newAnimeProposals ?? [];
  const totalProposalsCount = proposals.length + newAnimeProposals.length;
  const selectedUpdatesCount = proposals.filter(p => selectedUpdateIds.has(p.animeId)).length;
  const selectedNewCount = newAnimeProposals.filter(n => selectedNewIds.has(n.anilistId)).length;
  const totalSelectedCount = selectedUpdatesCount + selectedNewCount;

  const toggleAll = () => {
    if (!diff) return;
    if (totalSelectedCount === totalProposalsCount) {
      setSelectedUpdateIds(new Set());
      setSelectedNewIds(new Set());
    } else {
      setSelectedUpdateIds(new Set(proposals.map(p => p.animeId)));
      setSelectedNewIds(new Set(newAnimeProposals.map(n => n.anilistId)));
    }
  };

  const handleIgnoreSelected = () => {
    if (!diff || !onIgnoreProposals) return;
    const chosenUpdates = proposals.filter(p => selectedUpdateIds.has(p.animeId));
    const chosenNew = newAnimeProposals.filter(n => selectedNewIds.has(n.anilistId));
    if (chosenUpdates.length === 0 && chosenNew.length === 0) return;
    onIgnoreProposals(chosenUpdates, chosenNew);
    const remainingUpdates = proposals.filter(p => !selectedUpdateIds.has(p.animeId));
    const remainingNew = newAnimeProposals.filter(n => !selectedNewIds.has(n.anilistId));
    const updatedDiff: StremioSyncDiff = {
      ...diff,
      proposals: remainingUpdates,
      newAnimeProposals: remainingNew,
    };
    setDiff(updatedDiff);
    setSelectedUpdateIds(new Set(remainingUpdates.map(p => p.animeId)));
    setSelectedNewIds(new Set(remainingNew.map(n => n.anilistId)));
    onDiffUpdated?.(updatedDiff);
    rememberDismissedDiff(updatedDiff);
  };

  const ignoredCount = stremioIgnored
    ? stremioIgnored.newAnilistIds.length +
      stremioIgnored.newStremioIds.length +
      Object.keys(stremioIgnored.updatesByAnimeId).length
    : 0;

  const handleApply = async () => {
    if (!diff || applying) return;
    const chosenUpdates = proposals.filter(p => selectedUpdateIds.has(p.animeId));
    const chosenNew = newAnimeProposals.filter(n => selectedNewIds.has(n.anilistId));
    if (chosenUpdates.length === 0 && chosenNew.length === 0) return;

    setApplying(true);
    try {
      await onApplyProposals(chosenUpdates, chosenNew);
      const remainingUpdates = proposals.filter(p => !selectedUpdateIds.has(p.animeId));
      const remainingNew = newAnimeProposals.filter(n => !selectedNewIds.has(n.anilistId));
      const updatedDiff: StremioSyncDiff = {
        ...diff,
        proposals: remainingUpdates,
        newAnimeProposals: remainingNew,
        unchangedMatchedCount: diff.unchangedMatchedCount + chosenUpdates.length + chosenNew.length,
      };
      setDiff(updatedDiff);
      setSelectedUpdateIds(new Set(remainingUpdates.map(p => p.animeId)));
      setSelectedNewIds(new Set(remainingNew.map(n => n.anilistId)));
      onDiffUpdated?.(updatedDiff);
      rememberDismissedDiff(updatedDiff);
      if (remainingUpdates.length === 0 && remainingNew.length === 0) {
        onClose();
      }
    } finally {
      setApplying(false);
    }
  };

  const isConnected = Boolean(authKey);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
      onClick={handleDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.stremioSync')}
        className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-indigo-500/35 bg-slate-950 shadow-2xl animate-sheetUp sm:animate-fadeIn"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 bg-gradient-to-l from-indigo-950/60 via-slate-900 to-slate-950 px-4 sm:px-5 py-3.5 sm:py-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-500/40 bg-indigo-950/70 text-indigo-300">
              <Tv className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-100 flex flex-wrap items-center gap-2">
                <span>{t('stremio.title')}</span>
                {isConnected && (
                  <span className="rounded-full border border-emerald-500/40 bg-emerald-950/50 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    {t('stremio.sessionConnected')}
                  </span>
                )}
              </h2>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {t('stremio.subtitlePublic')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label={t('common.close')}
            className="touch-btn inline-flex items-center justify-center rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-4">
          {/* Safety Rule Banner */}
          <div className="flex items-start gap-2.5 rounded-xl border border-indigo-500/25 bg-indigo-950/25 p-3 text-[11px] text-indigo-200 leading-relaxed">
            <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-400 mt-0.5" />
            <div>
              {t('stremio.safetyRulePublic')}
            </div>
          </div>

          {/* Connection Section */}
          {!isConnected ? (
            <form onSubmit={handleLogin} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                <button
                  type="button"
                  onClick={() => setLoginMode('credentials')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    loginMode === 'credentials'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {t('stremio.tabAccount')}
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMode('authKey')}
                  className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    loginMode === 'authKey'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" /> {t('stremio.tabKey')}
                </button>
              </div>

              {loginMode === 'credentials' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">{t('stremio.emailLabel')}</label>
                    <input
                      type="email"
                      value={emailInput}
                      onChange={e => setEmailInput(e.target.value)}
                      placeholder="name@example.com"
                      required
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">{t('stremio.passwordLabel')}</label>
                    <input
                      type="password"
                      value={passwordInput}
                      onChange={e => setPasswordInput(e.target.value)}
                      placeholder="••••••••"
                      required
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[11px] text-slate-400">{t('stremio.tabKey')}</label>
                  <input
                    type="password"
                    value={keyInput}
                    onChange={e => setKeyInput(e.target.value)}
                    placeholder={t('stremio.keyPlaceholder')}
                    required
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-600 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-slate-500">
                  {t('stremio.sessionStorageNote')}
                </span>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                >
                  {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Tv className="h-3.5 w-3.5" />}
                  <span>{loading ? t('stremio.connecting') : t('stremio.loginAndScan')}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
              <div className="text-xs text-slate-300">
                <span className="text-[var(--app-text-muted)]">{t('stremio.linkedAccount')} </span>
                <strong className="text-slate-100">{accountEmail || t('stremio.defaultAccount')}</strong>
                {lastSyncedAt && (
                  <span className="ms-2 text-[10px] text-slate-500">
                    {t('stremio.lastScan', { time: fmtTime(lastSyncedAt) })}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => runSync(authKey)}
                  disabled={loading || resolvingAnime}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-950/60 px-3 py-1.5 text-xs font-semibold text-indigo-200 hover:bg-indigo-900/70 disabled:opacity-50 cursor-pointer"
                >
                  {loading || resolvingAnime ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>{resolvingAnime ? t('stremio.filtering') : t('stremio.scanNow')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/40 px-2.5 py-1.5 text-xs text-rose-300 hover:bg-rose-900/50 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('stremio.disconnect')}</span>
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {resolvingAnime && (
            <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-950/20 px-3.5 py-2.5 text-xs text-cyan-200">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-400 shrink-0" />
              <span>{t('stremio.resolvingHintPublic')}</span>
            </div>
          )}

          {/* Review Canvas */}
          {diff && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/50 p-4">
              {totalProposalsCount > 0 ? (
                <>
                  {/* Unified Question Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                        <Sparkles className="h-4 w-4" />
                        {t('stremio.confirmApplyTitle')}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {proposals.length > 0 ? t('stremio.updatesCount', { count: fmtNum(proposals.length) }) : ''}
                        {proposals.length > 0 && newAnimeProposals.length > 0 ? ' · ' : ''}
                        {newAnimeProposals.length > 0 ? t('stremio.newCountPublic', { count: fmtNum(newAnimeProposals.length) }) : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={toggleAll}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                    >
                      {totalSelectedCount === totalProposalsCount ? t('stremio.deselectAll') : t('stremio.selectAll')}
                    </button>
                  </div>

                  {/* Section 1: Episode Updates for Existing Anime */}
                  {proposals.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-300">
                        <Layers className="h-3.5 w-3.5" />
                        <span>{t('stremio.updatesSectionTitle', { count: fmtNum(proposals.length) })}</span>
                      </div>
                      <div className="space-y-2 max-h-56 overflow-y-auto pe-1">
                        {proposals.map(p => {
                          const checked = selectedUpdateIds.has(p.animeId);
                          const prevStatus = STATUSES[p.currentStatus]?.label || p.currentStatus;
                          const nextStatus = STATUSES[p.proposedStatus]?.label || p.proposedStatus;
                          return (
                            <label
                              key={p.animeId}
                              className={`flex items-center gap-3 rounded-xl border p-3 transition cursor-pointer ${
                                checked
                                  ? 'border-indigo-500/50 bg-indigo-950/25'
                                  : 'border-slate-800 bg-slate-950/50 opacity-65'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleUpdateItem(p.animeId)}
                                className="h-4 w-4 accent-indigo-500 cursor-pointer shrink-0"
                              />
                              {p.poster && (
                                <img
                                  src={p.poster}
                                  alt={p.animeName}
                                  referrerPolicy="no-referrer"
                                  className="h-14 w-10 rounded-md object-cover border border-slate-800 shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-bold text-slate-100">{p.animeName}</div>
                                <div className="truncate text-[10px] text-slate-400">
                                  {p.animeNameEn} · Stremio: <span className="text-indigo-300">{p.stremioName}</span>
                                </div>
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-slate-400">
                                    {t('stremio.currentLabel', { current: fmtNum(p.currentWatched), total: p.totalEpisodes > 0 ? fmtNum(p.totalEpisodes) : '?' })}
                                  </span>
                                  <span className="text-slate-500">←</span>
                                  <span className="rounded bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 font-mono font-bold text-emerald-300">
                                    {t('stremio.proposedLabel', { proposed: fmtNum(p.proposedWatched), total: p.totalEpisodes > 0 ? fmtNum(p.totalEpisodes) : '?', delta: fmtNum(p.deltaEpisodes) })}
                                  </span>
                                  {p.currentStatus !== p.proposedStatus && (
                                    <span className="rounded bg-purple-950/60 border border-purple-500/30 px-2 py-0.5 text-[10px] text-purple-200">
                                      {prevStatus} ← {nextStatus}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Section 2: New Verified Anime-Only Proposals */}
                  {newAnimeProposals.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                        <PlusCircle className="h-3.5 w-3.5" />
                        <span>{t('stremio.newSectionTitlePublic', { count: fmtNum(newAnimeProposals.length) })}</span>
                      </div>
                      <div className="space-y-2 max-h-60 overflow-y-auto pe-1">
                        {newAnimeProposals.map(item => {
                          const checked = selectedNewIds.has(item.anilistId);
                          const proposedStatusLabel = statusLabel(item.proposedStatus);
                          const catLabel = categoryLabel(item.proposedCategory);
                          return (
                            <label
                              key={item.anilistId}
                              className={`flex items-center gap-3 rounded-xl border p-3 transition cursor-pointer ${
                                checked
                                  ? 'border-emerald-500/50 bg-emerald-950/20'
                                  : 'border-slate-800 bg-slate-950/50 opacity-65'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleNewItem(item.anilistId)}
                                className="h-4 w-4 accent-emerald-500 cursor-pointer shrink-0"
                              />
                              {item.imageUrl && (
                                <img
                                  src={item.imageUrl}
                                  alt={item.nameEn}
                                  referrerPolicy="no-referrer"
                                  className="h-16 w-11 rounded-md object-cover border border-slate-800 shrink-0"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-xs font-bold text-slate-100">{item.nameEn}</span>
                                  <span className="rounded bg-cyan-950/70 border border-cyan-500/30 px-1.5 py-0.5 text-[9px] text-cyan-300">
                                    {t('stremio.verifiedBadge')}
                                  </span>
                                  {item.format && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-300">
                                      {item.format}
                                    </span>
                                  )}
                                </div>
                                {item.nameRomaji !== item.nameEn && (
                                  <div className="truncate text-[10px] text-slate-400">{item.nameRomaji}</div>
                                )}
                                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="rounded bg-emerald-950/60 border border-emerald-500/30 px-2 py-0.5 font-mono font-bold text-emerald-300">
                                    {t('stremio.epSummary', { watched: fmtNum(item.watchedEpisodes), total: item.totalEpisodes > 0 ? fmtNum(item.totalEpisodes) : '?' })}
                                  </span>
                                  <span className="rounded bg-purple-950/60 border border-purple-500/30 px-2 py-0.5 text-[10px] text-purple-200">
                                    {proposedStatusLabel}
                                  </span>
                                  <span className="rounded bg-slate-800/80 px-2 py-0.5 text-[10px] text-slate-300">
                                    {t('stremio.categoryLabel', { cat: catLabel })}
                                  </span>
                                  {item.rating !== null && (
                                    <span className="text-[10px] font-semibold text-amber-300">
                                      ★ {item.rating.toFixed(1)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : !resolvingAnime ? (
                <div className="flex items-center gap-2.5 py-4 text-xs text-emerald-300">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                  <div>
                    <div className="font-bold">{t('stremio.upToDateTitle')}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {t('stremio.upToDateDesc', { count: fmtNum(diff.unchangedMatchedCount) })}
                    </div>
                  </div>
                </div>
              ) : null}

              {diff.unmatchedWatched.length > 0 && !resolvingAnime && (
                <div className="border-t border-slate-800 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setShowIgnoredNonAnime(v => !v)}
                    className="text-[11px] text-slate-500 hover:text-slate-300 cursor-pointer"
                  >
                    {t('stremio.unmatchedTogglePublic', { toggle: showIgnoredNonAnime ? t('stremio.hideWord') : t('stremio.showWord'), count: fmtNum(diff.unmatchedWatched.length) })}
                  </button>
                  {showIgnoredNonAnime && (
                    <ul className="mt-2 max-h-32 overflow-y-auto space-y-1 text-[11px] text-slate-500">
                      {diff.unmatchedWatched.slice(0, 40).map(u => (
                        <li key={u.id} className="flex items-center justify-between rounded bg-slate-950/60 px-2.5 py-1">
                          <span className="truncate">{u.name}</span>
                          <span className="font-mono text-[10px] shrink-0 ms-2">✓ {u.watchedCount}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-900/80 px-4 sm:px-5 py-3.5 safe-pb">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDismiss}
              className="touch-btn rounded-xl border border-slate-700 bg-slate-950 px-3.5 sm:px-4 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
            >
              {totalProposalsCount > 0 ? t('stremio.closeDefer') : t('common.close')}
            </button>
            {onIgnoreProposals && totalSelectedCount > 0 && (
              <button
                type="button"
                onClick={handleIgnoreSelected}
                className="touch-btn rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-900/40 cursor-pointer"
              >
                {t('stremio.ignoreSelected', { count: fmtNum(totalSelectedCount) })}
              </button>
            )}
            {onClearIgnored && ignoredCount > 0 && (
              <button
                type="button"
                onClick={onClearIgnored}
                className="touch-btn rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                {t('stremio.unignoreAll', { count: fmtNum(ignoredCount) })}
              </button>
            )}
          </div>
          {totalProposalsCount > 0 && (
            <button
              type="button"
              onClick={handleApply}
              disabled={totalSelectedCount === 0 || applying}
              className="touch-btn inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer shadow-lg shadow-emerald-900/30"
            >
              {applying ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              <span>{t('stremio.applySelected', { count: fmtNum(totalSelectedCount) })}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
