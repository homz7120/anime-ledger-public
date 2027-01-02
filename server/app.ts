/** إعداد خادم Express: واجهات API + Vite (تطوير) أو الملفات الثابتة (إنتاج) */
import express from 'express';
import path from 'path';
import { chatHandler, testConnectionHandler } from './routes/chat';
import { rateLimit } from './rateLimit';
import { readLedgerStore, writeLedgerStore } from './ledgerStore';
import { readMangaStore, searchMangaList, writeMangaStore } from './mangaStore';
import { readUserStateStore, writeUserStateStore } from './userStateStore';
import {
  addFollowedAuthor,
  fetchAuthorNewsForUser,
  removeFollowedAuthorWithMeta,
  searchAniListStaff,
  syncFollowedAuthorsBulk,
} from './authorNews';
import { searchAnimeList } from './jikan';
import { extractStremioWatchedItems, fetchStremioWatchedLibrary, loginStremio, resolveStremioNewAnime } from './stremio';
import {
  clearSessionCookie,
  createSessionToken,
  getGoogleClientId,
  getSessionUser,
  isPublicEdition,
  setSessionCookie,
  verifyGoogleIdToken,
} from './auth';
import { getSupabaseConfig, loginOrRegisterCloudAccount } from './cloudAccounts';

export async function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Security headers for all responses, including /api/health.
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });
  const mangaLedgerLimiter = rateLimit({ windowMs: 60_000, max: 120 });
  const userStateLimiter = rateLimit({ windowMs: 60_000, max: 120 });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.get('/api/auth/config', (_req, res) => {
    const googleClientId = getGoogleClientId();
    res.json({
      googleClientId,
      enabled: Boolean(googleClientId),
      emailCloudEnabled: true,
      supabaseEnabled: Boolean(getSupabaseConfig()),
      serverGeminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      publicEdition: isPublicEdition(),
    });
  });

  app.get('/api/auth/me', (req, res) => {
    res.json({ user: getSessionUser(req) });
  });

  app.post('/api/auth/email', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : undefined;
      const mode = req.body?.mode ?? 'auto';
      if (!['login', 'register', 'auto'].includes(mode)) {
        res.status(400).json({ error: 'وضع تسجيل الحساب غير صالح.' });
        return;
      }
      const { user, created } = await loginOrRegisterCloudAccount(email, password, name, mode);
      const token = createSessionToken(user);
      setSessionCookie(res, token);
      res.json({ user, created });
    } catch (err: any) {
      res.status(err?.status || 401).json({ error: err?.message || 'تعذر تسجيل الدخول.' });
    }
  });

  app.post('/api/auth/google', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
    try {
      const clientId = getGoogleClientId();
      if (!clientId) {
        res.status(503).json({
          error: 'تسجيل الدخول بحساب Google غير مفعّل بعد على الخادم. أضف GOOGLE_CLIENT_ID في متغيرات البيئة.',
        });
        return;
      }
      const credential = typeof req.body?.credential === 'string' ? req.body.credential.trim() : '';
      if (!credential) {
        res.status(400).json({ error: 'رمز تسجيل الدخول من Google مفقود.' });
        return;
      }
      const user = await verifyGoogleIdToken(credential, clientId);
      const token = createSessionToken(user);
      setSessionCookie(res, token);
      res.json({ user });
    } catch (err: any) {
      res.status(401).json({ error: err?.message || 'تعذر التحقق من حساب Google.' });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/anime/search', rateLimit({ windowMs: 60_000, max: 60 }), async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        res.json({ results: [] });
        return;
      }
      const results = await searchAnimeList(q);
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/stremio/login', rateLimit({ windowMs: 60_000, max: 15 }), async (req, res) => {
    try {
      const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!email || !password) {
        res.status(400).json({ error: 'يرجى إدخال البريد الإلكتروني وكلمة المرور لحساب Stremio.' });
        return;
      }
      const session = await loginStremio(email, password);
      res.json(session);
    } catch (err: any) {
      const status = err?.stremioCode === 1 || err?.stremioCode === 101 ? 401 : 400;
      res.status(status).json({ error: err?.message || 'تعذر تسجيل الدخول إلى Stremio.' });
    }
  });

  app.post('/api/stremio/library', rateLimit({ windowMs: 60_000, max: 30 }), async (req, res) => {
    try {
      if (Array.isArray(req.body?.rawLibrary)) {
        const items = extractStremioWatchedItems(req.body.rawLibrary);
        res.json({ items, syncedAt: new Date().toISOString() });
        return;
      }
      const authKey = typeof req.body?.authKey === 'string' ? req.body.authKey.trim() : '';
      if (!authKey || authKey.length < 10) {
        res.status(400).json({ error: 'مفتاح جلسة Stremio (authKey) غير صالح.' });
        return;
      }
      const items = await fetchStremioWatchedLibrary(authKey);
      res.json({ items, syncedAt: new Date().toISOString() });
    } catch (err: any) {
      const isAuth = err?.stremioCode === 1 || err?.stremioCode === 101 || /auth|session|login/i.test(err?.message || '');
      res.status(isAuth ? 401 : 502).json({
        error: isAuth
          ? 'انتهت جلسة Stremio أو مفتاح الجلسة غير صالح. يرجى تسجيل الدخول مجدداً.'
          : (err?.message || 'تعذر جلب مكتبة Stremio حالياً.'),
      });
    }
  });

  app.post('/api/stremio/resolve-anime', rateLimit({ windowMs: 60_000, max: 20 }), async (req, res) => {
    try {
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const animeItems = await resolveStremioNewAnime(items);
      res.json({ animeItems });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || 'تعذر التحقق من الأنميات عبر AniList.' });
    }
  });

  app.get('/api/ledger', rateLimit({ windowMs: 60_000, max: 120 }), async (req, res, next) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول للوصول إلى سجلك الخاص.', animeList: null, updatedAt: null });
        return;
      }
      const stored = await readLedgerStore(user?.sub ?? null);
      if (!stored) {
        res.json({ animeList: null, updatedAt: null });
        return;
      }
      res.json(stored);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/ledger', rateLimit({ windowMs: 60_000, max: 120 }), async (req, res, next) => {
    try {
      const { animeList, updatedAt } = req.body ?? {};
      if (!Array.isArray(animeList)) {
        res.status(400).json({ error: 'animeList must be an array' });
        return;
      }
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول لحفظ سجلك الخاص.' });
        return;
      }
      const saved = await writeLedgerStore(
        animeList,
        typeof updatedAt === 'string' && updatedAt ? updatedAt : new Date().toISOString(),
        user?.sub ?? null
      );
      res.json({ ok: true, updatedAt: saved.updatedAt, count: saved.animeList.length });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/manga/search', rateLimit({ windowMs: 60_000, max: 60 }), async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        res.json({ results: [] });
        return;
      }
      const results = await searchMangaList(q);
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/manga-ledger', mangaLedgerLimiter, async (req, res, next) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول للوصول إلى سجل المانجا الخاص بك.', mangaList: null, updatedAt: null });
        return;
      }
      const stored = await readMangaStore(user?.sub ?? null);
      if (!stored) {
        res.json({ mangaList: null, updatedAt: null });
        return;
      }
      res.json(stored);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/manga-ledger', mangaLedgerLimiter, async (req, res, next) => {
    try {
      const { mangaList, updatedAt } = req.body ?? {};
      if (!Array.isArray(mangaList)) {
        res.status(400).json({ error: 'mangaList must be an array' });
        return;
      }
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول لحفظ سجل المانجا الخاص بك.' });
        return;
      }
      const saved = await writeMangaStore(
        mangaList,
        typeof updatedAt === 'string' && updatedAt ? updatedAt : new Date().toISOString(),
        user?.sub ?? null
      );
      res.json({ ok: true, updatedAt: saved.updatedAt, count: saved.mangaList.length });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/user-state', userStateLimiter, async (req, res, next) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول للوصول إلى إعداداتك المتزامنة.', state: null, updatedAt: null });
        return;
      }
      const stored = await readUserStateStore(user?.sub ?? null);
      if (!stored) {
        res.json({ state: null, updatedAt: null });
        return;
      }
      res.json(stored);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/user-state', userStateLimiter, async (req, res, next) => {
    try {
      const { state, updatedAt } = req.body ?? {};
      if (!state || typeof state !== 'object' || Array.isArray(state)) {
        res.status(400).json({ error: 'state must be an object' });
        return;
      }
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول لحفظ إعداداتك المتزامنة.' });
        return;
      }
      const saved = await writeUserStateStore(
        state,
        typeof updatedAt === 'string' && updatedAt ? updatedAt : new Date().toISOString(),
        user?.sub ?? null
      );
      res.json({ ok: true, state: saved.state, updatedAt: saved.updatedAt });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/author-news/staff-search', rateLimit({ windowMs: 60_000, max: 40 }), async (req, res, next) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      if (!q) {
        res.json({ results: [] });
        return;
      }
      const results = await searchAniListStaff(q);
      res.json({ results });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/author-news', rateLimit({ windowMs: 60_000, max: 30 }), async (req, res, next) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يجب تسجيل الدخول للوصول إلى أخبار الكتّاب المتابَعين.', authors: [], items: [] });
        return;
      }
      const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
      const payload = await fetchAuthorNewsForUser(user?.sub ?? null, { forceRefresh });
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/author-news', rateLimit({ windowMs: 60_000, max: 30 }), async (req, res) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يرجى تسجيل الدخول لحفظ قائمة الكتّاب.' });
        return;
      }
      if (Array.isArray(req.body?.authors)) {
        const synced = await syncFollowedAuthorsBulk(req.body.authors, user?.sub ?? null, {
          replace: req.body?.replace === true,
          updatedAt: typeof req.body?.updatedAt === 'string' ? req.body.updatedAt : undefined,
        });
        res.json({ authors: synced.authors, authorsUpdatedAt: synced.authorsUpdatedAt });
        return;
      }
      const result = await addFollowedAuthor(
        {
          name_en: typeof req.body?.name_en === 'string' ? req.body.name_en : '',
          name_jp: typeof req.body?.name_jp === 'string' ? req.body.name_jp : null,
          anilist_staff_id: req.body?.anilist_staff_id ?? null,
          linked_manga_titles: Array.isArray(req.body?.linked_manga_titles) ? req.body.linked_manga_titles : undefined,
        },
        user?.sub ?? null
      );
      res.json(result);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 400;
      res.status(status).json({ error: err?.message || 'تعذر حفظ الكاتب.' });
    }
  });

  app.delete('/api/author-news/:id', rateLimit({ windowMs: 60_000, max: 30 }), async (req, res, next) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يرجى تسجيل الدخول لتعديل قائمة الكتّاب.' });
        return;
      }
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      if (!id) {
        res.status(400).json({ error: 'معرّف الكاتب مفقود.' });
        return;
      }
      const { authors, authorsUpdatedAt } = await removeFollowedAuthorWithMeta(id, user?.sub ?? null);
      res.json({ ok: true, authors, authorsUpdatedAt });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/author-news', rateLimit({ windowMs: 60_000, max: 30 }), async (req, res, next) => {
    try {
      const user = getSessionUser(req);
      if (isPublicEdition() && !user) {
        res.status(401).json({ error: 'يرجى تسجيل الدخول لتعديل قائمة الكتّاب.' });
        return;
      }
      const id =
        (typeof req.query.id === 'string' ? req.query.id.trim() : '') ||
        (typeof req.body?.id === 'string' ? req.body.id.trim() : '');
      if (!id) {
        res.status(400).json({ error: 'معرّف الكاتب مفقود.' });
        return;
      }
      const { authors, authorsUpdatedAt } = await removeFollowedAuthorWithMeta(id, user?.sub ?? null);
      res.json({ ok: true, authors, authorsUpdatedAt });
    } catch (err) {
      next(err);
    }
  });

  // 40 messages/minute for AI chat + 20/minute for provider connection tests
  app.post('/api/ai/chat', rateLimit({ windowMs: 60_000, max: 40 }), chatHandler);
  app.post('/api/ai/test', rateLimit({ windowMs: 60_000, max: 20 }), testConnectionHandler);
  app.post('/api/gemini/chat', rateLimit({ windowMs: 60_000, max: 40 }), chatHandler);

  // أي مسار API غير معروف يرجع JSON وليس HTML
  app.all('/api/*', (req, res) => {
    res.status(404).json({ error: `API route ${req.method} ${req.path} not found` });
  });

  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      console.error('API Error Middleware caught:', err);
      res.status(err.status || 500).json({ error: err.message || 'حدث خطأ غير متوقع في الخادم' });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  return app;
}
