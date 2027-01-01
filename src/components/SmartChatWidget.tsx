import React, { useState, useRef, useEffect } from 'react';
import { ChatMessage, AnimeItem, AnimeStatus } from '../types';
import { askAI, type ChatHistoryItem } from '../services/aiService';
import { processSmartQuery } from '../services/smartAssistant';
type SmartNewAnimePayload = Omit<AnimeItem, 'id'>;
import { inferCategoryFromGenres, normalizeAnimeGenres } from '../lib/categories';
import { AI_PROVIDER_PRESETS, type AIUserConfig, getEffectiveModel } from '../lib/aiConfig';
import { useI18n } from '../lib/i18n';
import { Bot, Send, X, MessageSquare, Sparkles, Loader2, Settings2, ShieldCheck, Trash2 } from 'lucide-react';
import { useModalBehavior } from '../hooks/useModalBehavior';
import type { SettingsTabId } from './SettingsModal';

interface SmartChatWidgetProps {
  animeList: AnimeItem[];
  authUserId?: string | null;
  serverGeminiConfigured?: boolean;
  aiConfig?: AIUserConfig;
  activeApiKey?: string;
  onUpdateAI?: (patch: Partial<AIUserConfig>) => void;
  onOpenSettings?: (tab?: SettingsTabId) => void;
  onAddAnime: (anime: SmartNewAnimePayload) => Promise<AnimeItem>;
  onAddMultipleAnime?: (animeItems: SmartNewAnimePayload[]) => Promise<AnimeItem[]>;
  onUpdateProgress: (
    titleQuery: string,
    episodeNum?: number | null,
    newStatus?: AnimeStatus | null
  ) => AnimeItem | null;
  onUpdateCategory?: (
    titleQuery: string,
    targetCategory: string
  ) => Promise<AnimeItem | null> | AnimeItem | null;
  onDeleteAnimeByName?: (titleQuery: string) => AnimeItem | null;
  aiProvider?: 'local' | 'gemini';
  onAiProviderChange?: (provider: 'local' | 'gemini') => void;
}

export const SmartChatWidget: React.FC<SmartChatWidgetProps> = ({
  animeList,
  serverGeminiConfigured = false,
  aiConfig,
  activeApiKey = '',
  onUpdateAI,
  onOpenSettings,
  onAddAnime,
  onAddMultipleAnime,
  onUpdateProgress,
  onUpdateCategory,
  onDeleteAnimeByName,
  aiProvider: legacyAiProvider,
  onAiProviderChange,
}) => {
  const { t, lang, locale } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  useModalBehavior(isOpen, () => setIsOpen(false));
  const [inputQuery, setInputQuery] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [showAiSettings, setShowAiSettings] = useState(false);

  const effectiveMode = aiConfig ? aiConfig.mode : legacyAiProvider === 'local' ? 'local' : 'ai';
  const activeProviderId = aiConfig?.provider || 'gemini';
  const activePreset = AI_PROVIDER_PRESETS[activeProviderId];
  const activeModel = aiConfig ? getEffectiveModel(aiConfig) : activePreset.defaultModel;

  const setEngineMode = (nextMode: 'ai' | 'local') => {
    onUpdateAI?.({ mode: nextMode });
    onAiProviderChange?.(nextMode === 'local' ? 'local' : 'gemini');
  };

  const makeGreeting = (): ChatMessage => ({
    id: '1',
    sender: 'bot',
    text: t('chat.greeting'),
    timestamp: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => [makeGreeting()]);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const lastDiscussedTitleRef = useRef<string | undefined>(undefined);

  // Keep greeting message localized when language switches and chat has only greeting
  useEffect(() => {
    setMessages(prev =>
      prev.length === 1 && prev[0]?.id === '1'
        ? [{ ...prev[0], text: t('chat.greeting') }]
        : prev
    );
  }, [lang, t]);

  const handleClearConversation = () => {
    setMessages([makeGreeting()]);
    lastDiscussedTitleRef.current = undefined;
  };

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, isThinking]);

  const runLocalFallback = async (q: string) => {
    const localResult = await processSmartQuery(q, {
      animeData: animeList,
      lastDiscussedTitle: lastDiscussedTitleRef.current,
      addAnime: onAddAnime,
      addMultipleAnime: onAddMultipleAnime,
      updateAnimeProgress: onUpdateProgress,
      updateCategory: onUpdateCategory,
      deleteAnime: onDeleteAnimeByName,
      exportData: async () => {
        const { exportOfflineHTML } = await import('../utils/exportHtml');
        exportOfflineHTML(animeList);
      },
    });
    const titleMatch = localResult.text.match(/(?:🔎|📌)\s*\*\*([^*]+)\*\*/);
    if (titleMatch?.[1]) lastDiscussedTitleRef.current = titleMatch[1].trim();
    return localResult;
  };

  const handleSendMessage = async (customQuery?: string) => {
    const q = (customQuery || inputQuery).trim();
    if (!q || isThinking) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'user',
      text: q,
      timestamp: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
    };

    const history: ChatHistoryItem[] = messages
      .filter(m => m.id !== '1')
      .slice(-20)
      .map(m => ({
        role: m.sender === 'user' ? 'user' : 'model',
        parts: [{ text: m.text }],
      }));

    setMessages(prev => [...prev, userMsg]);
    setInputQuery('');
    setIsThinking(true);

    try {
      if (effectiveMode === 'local') {
        const localResult = await runLocalFallback(q);
        setMessages(prev => [
          ...prev,
          {
            id: (Date.now() + 1).toString(),
            sender: 'bot',
            text: localResult.text,
            timestamp: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
          },
        ]);
        return;
      }

      const response = await askAI(q, animeList, history, {
        aiConfig,
        provider: activeProviderId,
        model: activeModel,
        baseUrl: activeProviderId === 'custom' ? aiConfig?.customBaseUrl : undefined,
        apiKey: activeApiKey,
        language: lang,
      });

      let finalBotText = response.text;

      if (response.action) {
        if (response.action.type === 'add_multiple_anime') {
          const rawItems: any[] = response.action.payload?.items || [];
          const convertedItems: SmartNewAnimePayload[] = rawItems.map(item => {
            const safeEps = Number(item.fetchedData?.episodes) > 0 ? Number(item.fetchedData.episodes) : 0;
            const resolvedCategory =
              item.category ||
              inferCategoryFromGenres(item.fetchedData?.genres, {
                title: `${item.rawTitle} ${item.fetchedData?.nameEn || ''}`,
                synopsis: item.fetchedData?.synopsis,
                year: item.fetchedData?.year,
                tags: item.fetchedData?.tags ?? null,
                fallback: 'misc',
              });
            const cleanGenres = normalizeAnimeGenres(item.fetchedData?.genres);
            return {
              name: item.rawTitle,
              nameEn: item.fetchedData?.nameEn || item.rawTitle,
              status: item.status || 'watchlater',
              category: resolvedCategory,
              ...(cleanGenres.length > 0 ? { genres: cleanGenres } : {}),
              rating: null,
              globalRating: item.fetchedData?.rating ?? null,
              episodes: safeEps,
              mediaFormat: item.fetchedData?.format ?? null,
              episodeMinutes: item.fetchedData?.episodeMinutes ?? null,
              watchedEps: item.status === 'done' && safeEps > 0 ? safeEps : 0,
              synopsis: item.fetchedData?.synopsis || 'Added automatically via AI assistant.',
              episodeStopped: null,
              imageUrl: item.fetchedData?.imageUrl || null,
              malId: item.fetchedData?.malId || null,
              anilistId: item.fetchedData?.anilistId ?? null,
              metadataSource: item.fetchedData?.source ?? null,
            };
          });
          if (onAddMultipleAnime) {
            await onAddMultipleAnime(convertedItems);
          } else {
            for (const it of convertedItems) {
              await onAddAnime(it);
            }
          }
        } else if (response.action.type === 'add_anime') {
          const { rawTitle, status, category, fetchedData } = response.action.payload;
          const safeEps = Number(fetchedData?.episodes) > 0 ? Number(fetchedData.episodes) : 0;
          const resolvedCategory =
            category ||
            inferCategoryFromGenres(fetchedData?.genres, {
              title: `${rawTitle} ${fetchedData?.nameEn || ''}`,
              synopsis: fetchedData?.synopsis,
              year: fetchedData?.year,
              tags: fetchedData?.tags ?? null,
              fallback: 'misc',
            });
          const cleanGenres = normalizeAnimeGenres(fetchedData?.genres);
          await onAddAnime({
            name: rawTitle,
            nameEn: fetchedData?.nameEn || rawTitle,
            status: status || 'watchlater',
            category: resolvedCategory,
            ...(cleanGenres.length > 0 ? { genres: cleanGenres } : {}),
            rating: null,
            globalRating: fetchedData?.rating ?? null,
            episodes: safeEps,
            mediaFormat: fetchedData?.format ?? null,
            episodeMinutes: fetchedData?.episodeMinutes ?? null,
            watchedEps: status === 'done' && safeEps > 0 ? safeEps : 0,
            synopsis: fetchedData?.synopsis || 'Added via AI assistant.',
            episodeStopped: null,
            imageUrl: fetchedData?.imageUrl || null,
            malId: fetchedData?.malId || null,
            anilistId: fetchedData?.anilistId ?? null,
            metadataSource: fetchedData?.source ?? null,
          });
        } else if (response.action.type === 'update_progress') {
          const { titleQuery, episodeNum, newStatus } = response.action.payload;
          onUpdateProgress(titleQuery, episodeNum, newStatus);
        } else if (response.action.type === 'move_category') {
          const { titleQuery, targetCategory } = response.action.payload;
          if (onUpdateCategory) await onUpdateCategory(titleQuery, targetCategory);
        } else if (response.action.type === 'delete_anime') {
          const { titleQuery } = response.action.payload;
          if (onDeleteAnimeByName) onDeleteAnimeByName(titleQuery);
        } else if (response.action.type === 'export_data') {
          const { exportOfflineHTML } = await import('../utils/exportHtml');
          exportOfflineHTML(animeList);
        }
      }

      if (!response.action && response.fallback === true) {
        const localResult = await runLocalFallback(q);
        finalBotText = response.errorReason
          ? `⚠️ ${response.errorReason}\n\n${localResult.text}`
          : localResult.text;
      }

      setMessages(prev => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          text: finalBotText,
          timestamp: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      const localResult = await runLocalFallback(q);
      setMessages(prev => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          sender: 'bot',
          text: localResult.text,
          timestamp: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const quickPrompts = [t('chat.quick1'), t('chat.quick2'), t('chat.quick3'), t('chat.quick4')];
  const hasUsableKey =
    Boolean(activeApiKey.trim()) || (activeProviderId === 'gemini' && serverGeminiConfigured);

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:justify-end sm:pointer-events-none bg-black/60 sm:bg-transparent backdrop-blur-xs sm:backdrop-blur-none"
          onClick={() => setIsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('chat.title')}
            className="w-full h-[85dvh] rounded-t-2xl sm:pointer-events-auto sm:mb-[8rem] md:mb-[7rem] sm:me-3 md:me-5 sm:w-[400px] sm:h-[520px] sm:max-h-[calc(100dvh-8.5rem)] sm:rounded-2xl bg-slate-950/95 border border-purple-500/40 shadow-2xl backdrop-blur-xl flex flex-col overflow-hidden safe-pb animate-sheetUp sm:animate-fadeIn"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="shrink-0 bg-slate-900/90 border-b border-purple-900/30 px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-full bg-purple-600/30 border border-purple-400/40 flex items-center justify-center text-purple-300 shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-purple-300 flex items-center gap-1 truncate">
                    <span className="truncate">{t('chat.title')}</span>
                    <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" />
                  </div>
                  <div className="text-[10px] text-slate-400 truncate" dir="ltr">
                    {effectiveMode === 'local'
                      ? t('chat.modeLocalBadge')
                      : `${activePreset.label} • ${activeModel || 'default'}`}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={handleClearConversation}
                  title={t('chat.clear')}
                  aria-label={t('chat.clear')}
                  className="touch-btn inline-flex items-center justify-center text-slate-400 hover:text-rose-300 p-1.5 rounded-lg hover:bg-slate-800 transition-all cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label={t('chat.close')}
                  className="touch-btn inline-flex items-center justify-center text-slate-400 hover:text-slate-200 p-1.5 rounded-lg hover:bg-slate-800 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Provider Status & Quick Settings */}
            <div className="shrink-0 border-b border-slate-800 bg-slate-950/70 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[10px] text-slate-300 min-w-0">
                  <ShieldCheck
                    className={`h-3.5 w-3.5 shrink-0 ${
                      effectiveMode === 'local' ? 'text-emerald-400' : hasUsableKey ? 'text-cyan-300' : 'text-amber-300'
                    }`}
                  />
                  <span className="truncate">
                    {effectiveMode === 'local'
                      ? t('chat.modeLocalBadge')
                      : t('chat.modeAiBadge', { provider: activePreset.label, model: activeModel || 'default' })}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAiSettings(v => !v)}
                  className="touch-chip inline-flex items-center gap-1 rounded-md border border-slate-700 px-2 py-1 text-[10px] text-slate-300 hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <Settings2 className="h-3 w-3" />
                  <span>{showAiSettings ? t('chat.hideSettings') : t('chat.aiSettings')}</span>
                </button>
              </div>
              {showAiSettings && (
                <div className="mt-2 space-y-2 rounded-lg border border-purple-900/40 bg-slate-900/80 p-2.5">
                  <label className="block text-[10px] text-slate-400">{t('chat.runMode')}</label>
                  <select
                    value={effectiveMode}
                    onChange={e => setEngineMode(e.target.value === 'local' ? 'local' : 'ai')}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-base sm:text-xs text-slate-100"
                  >
                    <option value="ai">{t('chat.runModeAi', { provider: activePreset.label })}</option>
                    <option value="local">{t('chat.runModeLocal')}</option>
                  </select>
                  {effectiveMode === 'ai' && !hasUsableKey && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-2.5 py-1.5 text-[10px] text-amber-200">
                      {t('chat.noKeyNotice')}
                    </div>
                  )}
                  {effectiveMode === 'ai' && activeProviderId === 'gemini' && serverGeminiConfigured && !activeApiKey && (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-1.5 text-[10px] text-emerald-300">
                      {t('chat.serverKeyReady')}
                    </div>
                  )}
                  {onOpenSettings && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAiSettings(false);
                        setIsOpen(false);
                        onOpenSettings('ai');
                      }}
                      className="touch-btn w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-cyan-600 cursor-pointer"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                      <span>{t('chat.openFullSettings')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Messages Body */}
            <div ref={chatContainerRef} className="flex-1 min-h-0 p-3.5 overflow-y-auto overscroll-contain space-y-3 text-xs">
              {messages.map(msg => {
                const isBot = msg.sender === 'bot';
                return (
                  <div key={msg.id} className={`flex flex-col ${isBot ? 'items-start' : 'items-end'}`}>
                    <div
                      dir="auto"
                      className={`max-w-[85%] px-3.5 py-2.5 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                        isBot
                          ? 'bg-purple-950/40 border border-purple-500/30 text-slate-200 rounded-es-xs'
                          : 'bg-emerald-600/20 border border-emerald-500/30 text-white rounded-ee-xs'
                      }`}
                    >
                      {msg.text.split('**').map((part, idx) =>
                        idx % 2 === 1 ? <strong key={idx} className="text-emerald-300 font-bold">{part}</strong> : part
                      )}
                    </div>
                    <span className="text-[10px] text-slate-500 mt-1 px-1 font-mono tabular-nums" dir="ltr">
                      {msg.timestamp}
                    </span>
                  </div>
                );
              })}

              {isThinking && (
                <div className="flex items-center gap-2 text-purple-300 bg-purple-950/30 border border-purple-900/30 px-3 py-2 rounded-xl text-xs w-fit">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
                  <span>{t('chat.processing')}</span>
                </div>
              )}
            </div>

            {/* Quick Action Chips */}
            <div className="shrink-0 px-3 py-1.5 bg-slate-900/60 border-t border-purple-900/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x">
              {quickPrompts.map((prompt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSendMessage(prompt)}
                  disabled={isThinking}
                  className="touch-chip snap-start shrink-0 px-2.5 py-1 bg-purple-950/60 hover:bg-purple-800/40 border border-purple-500/20 text-purple-300 text-[10px] rounded-lg whitespace-nowrap transition-all cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Input Box */}
            <div className="shrink-0 p-2.5 bg-slate-900/80 border-t border-purple-900/20 flex gap-2">
              <input
                type="text"
                dir="auto"
                value={inputQuery}
                onChange={e => setInputQuery(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') handleSendMessage();
                }}
                placeholder={t('chat.inputPlaceholder')}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-base sm:text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
              <button
                type="button"
                onClick={() => handleSendMessage()}
                disabled={!inputQuery.trim() || isThinking}
                aria-label={t('chat.send')}
                className="touch-btn bg-purple-600 hover:bg-purple-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={isOpen ? t('chat.close') : t('chat.open')}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] end-3 md:bottom-14 md:end-5 z-40 w-12 h-12 rounded-full bg-gradient-to-tr from-purple-600 to-emerald-400 text-white flex items-center justify-center shadow-lg shadow-purple-600/40 hover:scale-105 active:scale-95 transition-all cursor-pointer"
      >
        <MessageSquare className="w-5 h-5" />
        <span className="absolute -top-1 -start-1 w-3.5 h-3.5 bg-emerald-400 rounded-full border-2 border-slate-950 animate-pulse" />
      </button>
    </>
  );
};
