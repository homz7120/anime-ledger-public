/**
 * نقطة تشغيل الخادم. المنطق الفعلي في مجلد server/:
 *   server/app.ts              إعداد Express
 *   server/routes/chat.ts      المساعد الذكي (Gemini + Function Calling)
 *   server/gemini/*            التعريفات، التعليمات، والعميل
 *   server/jikan.ts            بيانات MyAnimeList
 */
import 'dotenv/config';
import { createApp } from './server/app';

const PORT = Number(process.env.PORT) || 3000;

createApp().then(app => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on http://0.0.0.0:${PORT}`);
  });
});
