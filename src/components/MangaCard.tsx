import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  Globe,
  Minus,
  Pin,
  PlusCircle,
  Star,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AnimeStatus, MangaAuthorInfo, MangaItem } from '../types';
import { STATUSES } from '../data/constants';
import { getStatusCssVar } from '../lib/appSettings';
import { useI18n } from '../lib/i18n';

interface MangaCardProps {
  manga: MangaItem;
  onUpdateChapter: (id: number, chapter: number) => void;
  onUpdateStatus: (id: number, status: AnimeStatus) => void;
  onUpdateRating: (id: number, rating: number | null) => void;
  onDeleteManga: (id: number) => void;
  onFollowAuthor?: (author: MangaAuthorInfo, mangaTitle: string) => void;
  isAuthorFollowed?: (author: MangaAuthorInfo) => boolean;
  isPinned?: boolean;
  onTogglePin?: (id: number) => void;
  showGlobalRatings?: boolean;
  showPersonalRatings?: boolean;
  hideSpoilers?: boolean;
  confirmBeforeDelete?: boolean;
}

const MangaCardComponent: React.FC<MangaCardProps> = ({
  manga,
  onUpdateChapter,
  onUpdateStatus,
  onUpdateRating,
  onDeleteManga,
  onFollowAuthor,
  isAuthorFollowed,
  isPinned = false,
  onTogglePin,
  showGlobalRatings = true,
  showPersonalRatings = true,
  hideSpoilers = false,
  confirmBeforeDelete = true,
}) => {
  const { t, statusLabel, fmtNum } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [editingRating, setEditingRating] = useState(false);
  const [ratingDraft, setRatingDraft] = useState('');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [spoilerRevealed, setSpoilerRevealed] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const statusMeta = STATUSES[manga.status] || STATUSES.watchlater;
  const statusColor = getStatusCssVar(manga.status);
  const isUnread = manga.status === 'watchlater' || manga.status === 'upcoming';
  const shouldHideSynopsis = hideSpoilers && isUnread && !spoilerRevealed;
  const read = Math.max(0, manga.readChapters || 0);
  const total = Math.max(0, Number(manga.chapters) || 0);
  const progressPercent = total > 0 ? Math.min(100, Math.round((read / total) * 100)) : 0;

  const [chapterDraft, setChapterDraft] = useState<string>(() => String(read));
  useEffect(() => {
    setChapterDraft(String(read));
  }, [read]);

  useEffect(() => {
    setImgFailed(false);
  }, [manga.imageUrl]);

  const commitChapterDraft = () => {
    const trimmed = chapterDraft.trim();
    if (!trimmed) {
      setChapterDraft(String(read));
      return;
    }
    const val = parseInt(trimmed, 10);
    if (!Number.isFinite(val)) {
      setChapterDraft(String(read));
      return;
    }
    const clamped = Math.max(0, total > 0 ? Math.min(total, val) : val);
    setChapterDraft(String(clamped));
    if (clamped !== read) {
      onUpdateChapter(manga.id, clamped);
    }
  };

  const globalScore = manga.globalRating != null ? manga.globalRating : null;
  const personalScore = manga.rating != null ? `${manga.rating}/10` : null;
  const queryText = encodeURIComponent(manga.nameEn || manga.name);

  const handleSaveRating = () => {
    const trimmed = ratingDraft.trim();
    if (!trimmed) {
      onUpdateRating(manga.id, null);
      setEditingRating(false);
      return;
    }
    const val = parseFloat(trimmed);
    if (!Number.isFinite(val)) return;
    const normalized = Math.round(Math.min(10, Math.max(0, val)) * 10) / 10;
    onUpdateRating(manga.id, normalized);
    setEditingRating(false);
  };

  return (
    <div
      onClick={() => setExpanded(prev => !prev)}
      className="app-card card-cv flex flex-col justify-between border rounded-xl p-3.5 sm:p-4 transition-colors duration-200 cursor-pointer shadow-sm group relative"
    >
      <div className="flex items-start gap-3">
        {manga.imageUrl && !imgFailed ? (
          <img
            src={manga.imageUrl}
            alt={manga.name}
            width={56}
            height={80}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-14 h-20 object-cover rounded-lg border border-[var(--app-border)] shadow-sm shrink-0 bg-[var(--app-bg)]"
          />
        ) : (
          <div
            className="flex w-14 h-20 items-center justify-center rounded-lg border app-inset shrink-0 text-lg"
            style={{ color: statusColor }}
          >
            {statusMeta.dot}
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h3 dir="auto" className="text-xs sm:text-sm font-semibold text-[var(--app-text)] leading-snug line-clamp-2 min-w-0">
              {manga.name}
            </h3>
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                setExpanded(prev => !prev);
              }}
              aria-label={expanded ? t('card.collapse') : t('card.expand')}
              aria-expanded={expanded}
              className="shrink-0 rounded-lg p-1 text-[var(--app-text-muted)] hover:bg-[var(--app-surface-elevated)] hover:text-[var(--app-text)] cursor-pointer"
            >
              {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap mt-1">
            {showGlobalRatings && globalScore != null && (
              <span
                className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold border px-1.5 py-0.5 rounded tabular-nums"
                style={{
                  backgroundColor: 'var(--app-warning-soft)',
                  borderColor: 'var(--app-warning-border)',
                  color: 'var(--app-warning-text)',
                }}
                title={t('card.global')}
                dir="ltr"
              >
                <Globe className="w-2.5 h-2.5" />
                <span>★ {globalScore.toFixed(1)}/10</span>
                <span className="text-[9px] opacity-80 font-sans hidden sm:inline">({t('card.global')})</span>
              </span>
            )}

            {manga.metadataSource && (
              <span
                className="inline-flex items-center gap-1 text-[9px] font-medium border px-1.5 py-0.5 rounded"
                style={{
                  backgroundColor: 'var(--app-info-soft)',
                  borderColor: 'var(--app-info-border)',
                  color: 'var(--app-info-text)',
                }}
              >
                {t('card.source')} {manga.metadataSource}
              </span>
            )}

            {showPersonalRatings && personalScore && (
              <span
                className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-semibold border px-1.5 py-0.5 rounded tabular-nums"
                style={{
                  backgroundColor: 'var(--app-success-soft)',
                  borderColor: 'var(--app-success-border)',
                  color: 'var(--app-success-text)',
                }}
                title={t('card.personal')}
                dir="ltr"
              >
                <Star className="w-2.5 h-2.5 fill-current" />
                <span>{personalScore}</span>
                <span className="text-[9px] opacity-80 font-sans hidden sm:inline">({t('card.personal')})</span>
              </span>
            )}
          </div>

          <div className="text-[11px] text-[var(--app-text-muted)] font-mono truncate mt-1 tabular-nums" dir="auto">
            {manga.nameEn} • <span dir="ltr">({fmtNum(read)} / {total > 0 ? fmtNum(total) : t('card.unknown')} {t('card.chapter')})</span>
            {manga.volumes ? ` • ${fmtNum(manga.volumes)} ${t('card.volShort')}` : ''}
          </div>

          {manga.authors && manga.authors.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--app-text-muted)]">
              <span>✍️</span>
              {manga.authors.map((author, idx) => {
                const followed = isAuthorFollowed ? isAuthorFollowed(author) : false;
                return (
                  <span
                    key={`${author.nameEn}-${idx}`}
                    className="inline-flex items-center gap-1.5 rounded-md border app-inset px-2 py-0.5 text-[var(--app-text)]"
                  >
                    <span dir="auto">{author.nameEn}</span>
                    {author.nameJp && (
                      <span dir="auto" className="text-[9px] text-[var(--app-text-muted)]">({author.nameJp})</span>
                    )}
                    {onFollowAuthor && (
                      <button
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onFollowAuthor(author, manga.nameEn || manga.name);
                        }}
                        disabled={followed}
                        title={followed ? t('card.followingAuthor') : t('card.followAuthor')}
                        className={`inline-flex items-center gap-0.5 rounded px-2 py-1 min-h-[28px] sm:min-h-[22px] text-[10px] font-semibold border transition cursor-pointer ${
                          followed ? 'cursor-default' : 'app-accent-soft-btn'
                        }`}
                        style={
                          followed
                            ? {
                                backgroundColor: 'var(--app-success-soft)',
                                borderColor: 'var(--app-success-border)',
                                color: 'var(--app-success-text)',
                              }
                            : undefined
                        }
                      >
                        {followed ? <Check className="h-2.5 w-2.5" /> : <UserPlus className="h-2.5 w-2.5" />}
                        <span>{followed ? t('card.followingBtn') : t('card.followBtn')}</span>
                      </button>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          <div className="w-full h-1.5 rounded-full overflow-hidden mt-2.5 bg-[var(--app-bg)]">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%`, backgroundColor: statusColor }}
            />
          </div>
        </div>
      </div>

      {/* Dedicated Bottom Quick-Action Strip */}
      <div className="mt-3 pt-2.5 border-t border-[var(--app-border)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="text-[10px] sm:text-xs rounded-md px-2 py-1 font-mono whitespace-nowrap"
            style={{
              backgroundColor: `color-mix(in srgb, ${statusColor} 16%, transparent)`,
              color: statusColor,
              border: `1px solid color-mix(in srgb, ${statusColor} 38%, transparent)`,
            }}
          >
            {statusLabel(manga.status)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onTogglePin && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onTogglePin(manga.id);
              }}
              title={isPinned ? t('card.unpin') : t('card.pinTop')}
              aria-label={isPinned ? t('card.unpin') : t('card.pin')}
              className={`touch-btn inline-flex items-center justify-center rounded-lg border px-2 py-1.5 transition cursor-pointer ${
                isPinned ? '' : 'app-inset text-[var(--app-text-muted)] hover:text-[var(--app-text)]'
              }`}
              style={
                isPinned
                  ? {
                      backgroundColor: 'var(--app-warning-soft)',
                      borderColor: 'var(--app-warning-border)',
                      color: 'var(--app-warning-text)',
                    }
                  : undefined
              }
            >
              <Pin className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`} />
            </button>
          )}
          {read > 0 && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onUpdateChapter(manga.id, Math.max(0, read - 1));
              }}
              title={t('card.decCh')}
              aria-label={t('card.decCh')}
              className="touch-btn app-secondary-btn inline-flex items-center justify-center gap-0.5 rounded-lg border px-2.5 py-1.5 text-xs font-mono cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
          )}
          {(manga.status !== 'done' || total <= 0 || read < total) && (
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                onUpdateChapter(manga.id, read + 1);
              }}
              title={t('card.incCh')}
              aria-label={t('card.incCh')}
              className="touch-btn app-accent-soft-btn inline-flex items-center justify-center gap-1 border px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all active:scale-95 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>+1</span>
            </button>
          )}
        </div>
      </div>

      {expanded && (
        <div
          onClick={e => e.stopPropagation()}
          className="mt-3.5 pt-3.5 border-t border-[var(--app-border)] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 app-inset p-2.5 rounded-lg border">
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--app-text-muted)]">{t('card.statusChange')}:</span>
              <select
                value={manga.status}
                onChange={e => onUpdateStatus(manga.id, e.target.value as AnimeStatus)}
                className="app-input border text-base sm:text-xs rounded-md px-2 py-1 cursor-pointer"
              >
                {Object.keys(STATUSES).map(stKey => (
                  <option key={stKey} value={stKey}>
                    {statusLabel(stKey as AnimeStatus)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-[var(--app-text-muted)]">{t('card.chapter')}:</span>
              <input
                type="number"
                min={0}
                max={total > 0 ? total : undefined}
                value={chapterDraft}
                onChange={e => setChapterDraft(e.target.value)}
                onBlur={commitChapterDraft}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitChapterDraft();
                    (e.currentTarget as HTMLInputElement).blur();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setChapterDraft(String(read));
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
                className="w-16 app-input border text-base sm:text-xs font-mono rounded-md px-2 py-1 text-center"
              />
              <span className="text-xs text-[var(--app-text-muted)] font-mono" dir="ltr">
                / {total > 0 ? fmtNum(total) : t('card.unknown')}
              </span>
            </div>
          </div>

          {manga.chapterStopped && (
            <div
              dir="auto"
              className="text-xs italic border p-2 rounded-lg"
              style={{
                backgroundColor: 'var(--app-danger-soft)',
                borderColor: 'var(--app-danger-border)',
                color: 'var(--app-danger-text)',
              }}
            >
              📌 {manga.chapterStopped}
            </div>
          )}

          {manga.synopsis && (
            shouldHideSynopsis ? (
              <button
                type="button"
                onClick={() => setSpoilerRevealed(true)}
                className="w-full text-start text-xs border p-2.5 rounded-lg cursor-pointer"
                style={{
                  backgroundColor: 'var(--app-warning-soft)',
                  borderColor: 'var(--app-warning-border)',
                  color: 'var(--app-warning-text)',
                }}
              >
                👁 {t('card.spoilerHidden')}
              </button>
            ) : (
              <div className="space-y-1">
                <div dir="auto" className="text-xs text-[var(--app-text)] leading-relaxed app-inset p-2.5 rounded-lg border italic">
                  &quot;{manga.synopsis}&quot;
                </div>
                {hideSpoilers && isUnread && spoilerRevealed && (
                  <button
                    type="button"
                    onClick={() => setSpoilerRevealed(false)}
                    className="text-[10px] hover:underline cursor-pointer"
                    style={{ color: 'var(--app-warning-text)' }}
                  >
                    {t('card.spoilerHideAgain')}
                  </button>
                )}
              </div>
            )
          )}

          <div className="rounded-lg border app-inset p-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-[var(--app-text)]">{t('card.read')}</div>
            <div className="flex flex-wrap gap-1.5">
              {manga.anilistId && (
                <a
                  href={`https://anilist.co/manga/${manga.anilistId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px]"
                  style={{
                    backgroundColor: 'var(--app-info-soft)',
                    borderColor: 'var(--app-info-border)',
                    color: 'var(--app-info-text)',
                  }}
                >
                  AniList <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {manga.malId && (
                <a
                  href={`https://myanimelist.net/manga/${manga.malId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px]"
                  style={{
                    backgroundColor: 'var(--app-info-soft)',
                    borderColor: 'var(--app-info-border)',
                    color: 'var(--app-info-text)',
                  }}
                >
                  MyAnimeList <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <a
                href={`https://mangaplus.shueisha.co.jp/search_result?keyword=${queryText}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px]"
                style={{
                  backgroundColor: 'var(--app-warning-soft)',
                  borderColor: 'var(--app-warning-border)',
                  color: 'var(--app-warning-text)',
                }}
              >
                MANGA Plus <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--app-text-muted)]">
              <Star className="w-3.5 h-3.5" style={{ color: 'var(--app-warning-text)' }} />
              <span>{t('card.personal')}:</span>
              {editingRating ? (
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="10"
                    value={ratingDraft}
                    placeholder="0 - 10"
                    onChange={e => setRatingDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveRating();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setEditingRating(false);
                      }
                    }}
                    autoFocus
                    className="w-16 app-input border text-base sm:text-xs font-mono rounded px-1.5 py-0.5 text-center"
                    style={{ borderColor: 'var(--app-warning-border)', color: 'var(--app-warning-text)' }}
                  />
                  <button
                    type="button"
                    onClick={handleSaveRating}
                    className="app-success-btn inline-flex items-center gap-0.5 rounded px-2.5 py-1.5 min-h-[34px] sm:min-h-0 text-[10px] font-bold cursor-pointer"
                  >
                    <Check className="w-3 h-3" />
                    <span>{t('card.save')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingRating(false)}
                    className="app-secondary-btn inline-flex items-center justify-center rounded border p-1.5 min-h-[34px] min-w-[34px] sm:min-h-0 sm:min-w-0 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                  {manga.rating != null && (
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateRating(manga.id, null);
                        setEditingRating(false);
                      }}
                      className="rounded border px-2.5 py-1.5 min-h-[34px] sm:min-h-0 text-[10px] cursor-pointer"
                      style={{
                        backgroundColor: 'var(--app-danger-soft)',
                        borderColor: 'var(--app-danger-border)',
                        color: 'var(--app-danger-text)',
                      }}
                    >
                      {t('card.delete')}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRatingDraft(manga.rating != null ? String(manga.rating) : '');
                      setEditingRating(true);
                    }}
                    dir="ltr"
                    className="font-mono font-bold hover:underline cursor-pointer flex items-center gap-1 min-h-[34px] sm:min-h-0"
                    style={{ color: 'var(--app-warning-text)' }}
                  >
                    {manga.rating != null ? `★ ${manga.rating}/10` : t('card.rate')}
                    <Edit3 className="w-3 h-3 text-[var(--app-text-muted)]" />
                  </button>
                </div>
              )}
            </div>

            {confirmBeforeDelete && isConfirmingDelete ? (
              <div
                className="flex items-center gap-1.5 border px-2 py-1 rounded text-xs"
                style={{
                  backgroundColor: 'var(--app-danger-soft)',
                  borderColor: 'var(--app-danger-border)',
                }}
              >
                <span className="text-[11px]" style={{ color: 'var(--app-danger-text)' }}>{t('card.confirmDelete')}?</span>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteManga(manga.id);
                    setIsConfirmingDelete(false);
                  }}
                  className="text-white px-2.5 py-1.5 min-h-[34px] sm:min-h-0 rounded text-[10px] font-bold cursor-pointer"
                  style={{ backgroundColor: 'var(--app-danger)' }}
                >
                  {t('card.delete')}
                </button>
                <button
                  type="button"
                  onClick={() => setIsConfirmingDelete(false)}
                  className="app-secondary-btn border px-2.5 py-1.5 min-h-[34px] sm:min-h-0 rounded text-[10px] cursor-pointer"
                >
                  {t('card.cancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (confirmBeforeDelete) {
                    setIsConfirmingDelete(true);
                  } else {
                    onDeleteManga(manga.id);
                  }
                }}
                className="text-[var(--app-text-muted)] hover:text-[var(--app-danger-text)] text-xs flex items-center gap-1 cursor-pointer px-2 py-1.5 min-h-[34px] sm:min-h-0 rounded"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('card.delete')}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const MangaCard = React.memo(MangaCardComponent);
