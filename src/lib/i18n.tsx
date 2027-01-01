import React, { createContext, useContext, useEffect, useMemo } from 'react';
import type { AnimeStatus } from '../types';
import { getCategoryMeta } from './categories';

export type Language = 'ar' | 'en';
export type Direction = 'rtl' | 'ltr';

export const LANGUAGE_STORAGE_KEY = 'anime_dashboard_language_v1';

const AR_MESSAGES = {
  // Brand & App Title
  'app.title': 'Anime Dashboard - السجل الشامل للأنمي',
  'app.brand': 'السجل الشامل',
  'app.version': 'V15',
  'app.loadingSession': 'جارٍ التحقق من الجلسة...',
  'app.heroTitle': 'السجل الشامل للأنميات',
  'app.heroSubtitle': 'مُحدّث بمواسم وأفلام 2026',
  'app.globalCompletion': 'نسبة الإكمال العامة',
  'app.scrollToTop': 'العودة للأعلى',
  'app.footerSummary': 'السجل الشامل V15 — {done}/{total} مكتمل ({percent}%) • مدعوم بـ Jikan و AniList و Kitsu والمساعد الذكي •',
  'app.footerShortcutHint': 'للبحث السريع',
  'app.switchLangLabel': 'تبديل اللغة إلى الإنجليزية',
  'app.settings': 'الإعدادات',
  'app.openSettings': 'فتح مركز الإعدادات',

  // Navigation
  'nav.sections': 'أقسام السجل',
  'nav.quickNav': 'التنقل السريع',
  'nav.anime': 'الأنمي',
  'nav.manga': 'المانجا',
  'nav.authors': 'أخبار الكتّاب',
  'nav.authorsShort': 'الكتّاب',
  'nav.stremio': 'Stremio',
  'nav.add': 'إضافة',
  'nav.addAnime': 'إضافة أنمي',
  'nav.addAnimeFull': 'إضافة أنمي جديد',
  'nav.addManga': 'إضافة مانجا',
  'nav.addMangaFull': 'إضافة مانجا جديدة',
  'nav.exportOffline': 'تحميل السجل (Offline)',
  'nav.exportOfflineTitle': 'تحميل كود وقاعدة بيانات السجل كملف HTML أوفلاين',
  'nav.resetData': 'استعادة السجل الأولي',
  'nav.resetConfirm': 'هل أنت متأكد من استعادة البيانات الأولية الأساسية؟',
  'nav.stremioSync': 'مزامنة Stremio',

  // KPI & Statuses
  'kpi.total': 'الإجمالي',
  'kpi.done': 'مكتمل',
  'kpi.watching': 'يتابع',
  'kpi.paused': 'متوقف',
  'kpi.later': 'لاحقاً',
  'kpi.upcoming': 'قادماً',

  // Controls & Filters
  'controls.searchPlaceholder': 'بحث بالعربية أو الإنجليزية (Enter للعالمي)...',
  'controls.searchAria': 'بحث في الأنميات',
  'controls.clearSearch': 'مسح البحث',
  'controls.filters': 'الفلاتر',
  'controls.quickWatch': 'ماذا أشاهد؟',
  'controls.quickWatchTitle': 'اقتراح عشوائي ذكي من قائمتك',
  'controls.stremioTitle': 'مزامنة الحلقات المعلّمة بصح ✓ من Stremio عبر لوحة المعاينة',
  'controls.recategorize': 'إعادة تصنيف',
  'controls.recategorizeTitle': 'إعادة تصنيف آمنة عبر AniList مع معاينة التغييرات قبل التطبيق',
  'controls.globalSearch': 'بحث عالمي',
  'controls.searching': 'جارٍ البحث',
  'controls.globalSearchTitle': 'ابحث عبر AniList أولاً، ثم MyAnimeList (Jikan)، ثم Kitsu',
  'controls.viewCards': 'عرض البطاقات',
  'controls.viewCompact': 'عرض مضغوط',
  'controls.sortAria': 'ترتيب الأنميات',
  'controls.sortDefault': 'الترتيب الافتراضي',
  'controls.sortRating': 'أعلى التقييمات ★',
  'controls.sortEpisodes': 'أكثر الحلقات 🎬',
  'controls.sortName': 'أبجدياً (الاسم)',
  'controls.categorySystem': 'نظام التصنيفات:',
  'controls.categoryExpanded': 'موسّع',
  'controls.categoryLegacy': 'كلاسيكي محدود',
  'controls.filterMode': 'وضع فلترة التصنيفات:',
  'controls.multiCategory': 'متعدد (كرانشي رول)',
  'controls.primaryOnly': 'الأساسي فقط',
  'controls.categories': 'التصنيفات:',
  'controls.status': 'الحالة:',
  'controls.all': 'الكل',
  'controls.allStatuses': 'جميع الحالات',
  'controls.moreCategories': '+ كل التصنيفات ({count})',
  'controls.fewerCategories': 'تصنيفات أقل',
  'controls.shown': 'المعروض:',
  'controls.showingOf': 'عرض {filtered} من أصل {total} عمل',
  'controls.filterActive': 'تصفية مفعّلة',
  'controls.resetFilters': 'مسح الفلاتر',
  'controls.clearFiltersAndSearch': 'مسح الفلاتر والبحث',
  'controls.worksCount': '{count} أعمال',

  // Empty states
  'empty.welcomeTitle': 'مرحباً بك في السجل الشخصي للأنمي!',
  'empty.welcomeDesc': 'سجلّك فارغ حالياً وجاهز للتجربة. أضف أول عمل أو استورد قائمتك من Stremio للبدء.',
  'empty.addFirstAnime': '+ إضافة أول أنمي',
  'empty.importStremio': '📺 استيراد من Stremio',
  'empty.searchTip': 'أو اكتب اسم أي أنمي في خانة البحث بالأعلى واضغط Enter للبحث المباشر عبر AniList.',
  'empty.noResultsTitle': 'لم يتم العثور على أنميات تطابق شروط البحث',
  'empty.noResultsDesc': 'جرب البحث عن كلمة أخرى، أو إضافة أنمي جديد، أو استبدال الفلاتر.',

  // Anime & Manga Cards
  'card.expand': 'عرض التفاصيل',
  'card.collapse': 'طي التفاصيل',
  'card.global': 'عالمي',
  'card.personal': 'شخصي',
  'card.source': 'بيانات:',
  'card.unknown': 'غير معروف',
  'card.episode': 'حلقة',
  'card.chapter': 'فصل',
  'card.released': 'صدر',
  'card.spoilerHidden': 'تم إخفاء النبذة لتفادي الحرق (انقر للإظهار)',
  'card.spoilerHideAgain': 'إخفاء النبذة مجدداً',
  'card.secretHidden': 'عنوان مخفي (طي الكتمان)',
  'card.pin': 'تثبيت',
  'card.unpin': 'إلغاء التثبيت',
  'card.pinTop': 'تثبيت في الأعلى',
  'card.incEp': 'زيادة حلقة',
  'card.decEp': 'إنقاص حلقة',
  'card.incCh': 'زيادة فصل',
  'card.decCh': 'إنقاص فصل',
  'card.delete': 'حذف',
  'card.confirmDelete': 'تأكيد الحذف',
  'card.cancel': 'إلغاء',
  'card.save': 'حفظ',
  'card.editRating': 'تعديل التقييم',
  'card.rate': 'تقييم',
  'card.synopsis': 'القصة',
  'card.noSynopsis': 'لا يتوفر وصف حالياً.',
  'card.genres': 'وسوم التصنيفات',
  'card.seasons': 'المواسم',
  'card.checkSeason': 'فحص المواسم',
  'card.watch': 'مشاهدة',
  'card.read': 'قراءة',
  'card.followAuthor': 'متابعة الكاتب',
  'card.followingAuthor': 'متابَع',
  'card.excluded': '(مستثنى)',
  'card.notAired': '(لم يُعرض بعد)',
  'card.stoppedAt': 'متوقف عند الحلقة',
  'card.statusChange': 'تغيير الحالة',
  'card.categoryChange': 'تغيير التصنيف',

  // Sections
  'peak.title': 'قائمة الذروة (Peak List)',
  'peak.subtitle': 'تُضاف تلقائياً الأعمال المشاهَدة التي يتجاوز تقييمها الشخصي 9.0 نجوم',
  'peak.count': '{count} تحفة أسطورية',
  'analytics.title': 'تحليلات المشاهدة والساعات',
  'analytics.copy': 'نسخ الملخص',
  'analytics.copied': 'تم النسخ',
  'manga.title': 'سجل المانجا',
  'manga.searchPlaceholder': 'بحث في المانجا بالعربية أو الإنجليزية (Enter للعالمي)...',
  'authors.title': 'أخبار الكتّاب والمؤلفين',
  'backup.title': 'النسخ الاحتياطي والمزامنة',

  // Smart Chat Widget
  'chat.title': 'مساعد السجل الذكي',
  'chat.subtitle': 'يدعم مزوّدي الذكاء المتعددين + المساعد المحلي',
  'chat.greeting': 'مرحباً بك! أنا مساعد السجل الذكي. يمكنك اختيار أي مزوّد ذكاء اصطناعي مع مفتاحك الشخصي من مركز الإعدادات، أو استخدام المحرك المحلي بدون مفتاح.\n\nأستطيع مساعدتك في:\n✨ تصنيف أي أنمي ونقله للقائمة الأنسب\n📦 إضافة عدة أعمال دفعة واحدة للمشاهدة لاحقاً\n📝 تحديث تقدم المشاهدة وحساب الإحصاءات وتصدير السجل أوفلاين\n📡 الإجابة عن مواسمك ومواعيد النزول',
  'chat.clear': 'مسح المحادثة',
  'chat.close': 'إغلاق المساعد الذكي',
  'chat.open': 'فتح المساعد الذكي',
  'chat.modeLocalBadge': 'المساعد المحلي — بلا مفتاح',
  'chat.modeAiBadge': '{provider} ({model}) — رجوع محلي عند التعطل',
  'chat.configureAi': 'إعداد المزوّد',
  'chat.hideSettings': 'إخفاء الإعدادات',
  'chat.aiSettings': 'إعدادات الذكاء',
  'chat.processing': 'جاري المعالجة والتنفيذ الذكي...',
  'chat.inputPlaceholder': 'اكتب أي سؤال أو أمر للمساعد الذكي...',
  'chat.send': 'إرسال',
  'chat.quick1': 'ما الجديد في مواسمي؟',
  'chat.quick2': 'صنف Death Note وانقله للقائمة المناسبة',
  'chat.quick3': 'تصدير وتحميل السجل أوفلاين',
  'chat.quick4': 'وصلت الحلقة 26 في ون بيس',
  'chat.serverKeyReady': 'مفتاح الخادم (GEMINI_API_KEY) مفعّل وجاهز تلقائياً.',
  'chat.noKeyNotice': 'لا يوجد مفتاح محفوظ لهذا المزوّد — سيتم استخدام المساعد المحلي تلقائياً.',
  'chat.runMode': 'طريقة التشغيل',
  'chat.runModeAi': 'مزوّد الذكاء ({provider})',
  'chat.runModeLocal': 'محلي — دون مفتاح أو طلبات خارجية',
  'chat.openFullSettings': 'إدارة المفاتيح والمزوّدين في الإعدادات',

  // Public Auth Gate
  'auth.title': 'السجل الشخصي للأنمي',
  'auth.subtitle': 'سجّل الدخول أو أنشئ حسابك الخاص في ثوانٍ ليتم حفظ قائمتك وتقدمك بشكل معزول تماماً — لا أحد غيرك يرى قائمتك.',
  'auth.privacyTitle': 'خصوصية كاملة:',
  'auth.privacyDesc': 'كل حساب يبدأ بقائمة فارغة خاصة به فقط، وتبقى مسجّلاً تلقائياً لمدة سنة كاملة.',
  'auth.supabaseActive': '● سحابة Supabase الدائمة متصلة ونشطة.',
  'auth.emailLabel': 'البريد الإلكتروني (Gmail أو أي بريد)',
  'auth.passwordLabel': 'كلمة المرور (6 أحرف على الأقل)',
  'auth.submit': 'دخول / إنشاء حساب جديد',
  'auth.submitting': 'جارٍ الدخول وتجهيز سجلك...',
  'auth.hint': 'أول مرة؟ اكتب بريدك وأي كلمة مرور وسيُنشأ حسابك تلقائياً. مسجّل من قبل؟ اكتب نفس البيانات لاسترجاع قائمتك فوراً.',

  // Settings Hub
  'settings.title': 'مركز الإعدادات والتخصيص',
  'settings.subtitle': 'تحكم في اللغة، المظهر، متغيرات التصميم، تجربة المكتبة، ومزوّدي الذكاء الاصطناعي',
  'settings.close': 'إغلاق الإعدادات',
  'settings.tabGeneral': 'عام واللغة',
  'settings.tabAppearance': 'المظهر والمتغيرات',
  'settings.tabExperience': 'التجربة والمكتبة',
  'settings.tabAi': 'الذكاء والمفاتيح',
  'settings.languageTitle': 'لغة الواجهة والاتجاه',
  'settings.languageDesc': 'تغيير اللغة يُطبّق فوراً ويحوّل اتجاه التخطيط بين RTL و LTR دون إعادة تحميل.',
  'settings.langArabic': 'العربية (RTL)',
  'settings.langArabicDesc': 'واجهة عربية كاملة من اليمين إلى اليسار',
  'settings.langEnglish': 'English (LTR)',
  'settings.langEnglishDesc': 'Full English interface, left-to-right layout',
  'settings.resetAllTitle': 'إعادة الضبط الافتراضية',
  'settings.resetAllDesc': 'يعيد اللغة، المظهر، متغيرات CSS، وتفضيلات العرض إلى الإعدادات الأصلية (دون حذف قائمة الأنمي أو المانجا).',
  'settings.resetAllBtn': 'استعادة الإعدادات الافتراضية',
  'settings.resetAllDone': 'تمت إعادة جميع الإعدادات إلى القيم الافتراضية.',
  'settings.resetAppearanceBtn': 'إعادة ضبط المظهر فقط',
  'settings.themePresets': 'قوالب المظهر',
  'settings.liveTokens': 'متغيرات التصميم المباشرة (CSS Tokens)',
  'settings.accentColor': 'اللون الأساسي (Accent)',
  'settings.bgColor': 'لون الخلفية (--app-bg)',
  'settings.surfaceColor': 'لون البطاقات والأسطح (--app-surface)',
  'settings.borderColor': 'لون الحدود (--app-border)',
  'settings.resetToken': 'تلقائي',
  'settings.contrast': 'التباين البصري',
  'settings.contrastNormal': 'عادي',
  'settings.contrastHigh': 'عالٍ',
  'settings.cardDensity': 'كثافة البطاقات',
  'settings.densityCompact': 'مضغوط',
  'settings.densityComfortable': 'مريح',
  'settings.densitySpacious': 'واسع',
  'settings.gridColumns': 'أعمدة الشبكة (سطح المكتب)',
  'settings.gridAuto': 'تلقائي',
  'settings.fontScale': 'حجم الخط وسهولة القراءة',
  'settings.fontSm': 'صغير (90%)',
  'settings.fontMd': 'قياسي (100%)',
  'settings.fontLg': 'كبير (110%)',
  'settings.reducedMotion': 'تقليل الحركة والانتقالات',
  'settings.reducedMotionDesc': 'يخفف الحركات والتأثيرات الانتقالية لراحة أكبر وأداء أسرع.',
  'settings.glassEffects': 'تأثيرات الزجاج والضبابية (Backdrop Blur)',
  'settings.glassEffectsDesc': 'يطبّق تأثيرات الشفافية على الشريط العلوي والنوافذ المنبثقة.',
  'settings.previewTitle': 'معاينة حية للبطاقة',
  'settings.previewWorkTitle': 'مثال عنوان العمل',
  'settings.previewWorkMeta': '24 / 24 • ★ 9.1/10',
  'settings.defaultsTitle': 'افتراضيات العرض والتصفية',
  'settings.displayTogglesTitle': 'خيارات البطاقات والخصوصية',
  'settings.showGlobalRatings': 'إظهار التقييم العالمي',
  'settings.showPersonalRatings': 'إظهار التقييم الشخصي',
  'settings.showGenrePills': 'إظهار وسوم التصنيفات داخل البطاقة',
  'settings.hideSpoilers': 'إخفاء نبذ الأعمال غير المشاهَدة (مكافحة الحرق)',
  'settings.blurSecretTitles': 'طمس عناوين «طي الكتمان» حتى تمرير المؤشر',
  'settings.showAnalyticsSection': 'إظهار لوحة التحليلات والإحصاءات',
  'settings.showPeakSection': 'إظهار قسم قائمة الذروة (Peak List)',
  'settings.confirmBeforeDelete': 'طلب تأكيد مزدوج قبل حذف أي عمل',

  // Settings AI Tab
  'ai.engineMode': 'محرك المساعد الذكي',
  'ai.engineExternal': 'مزوّد ذكاء اصطناعي خارجي (BYOK)',
  'ai.engineLocal': 'المحرك المحلي (بدون مفتاح)',
  'ai.provider': 'مزوّد الخدمة',
  'ai.model': 'اسم النموذج (Model)',
  'ai.modelPlaceholder': 'اكتب أو اختر معرّف النموذج',
  'ai.baseUrl': 'رابط Endpoint (OpenAI-Compatible Base URL)',
  'ai.baseUrlPlaceholder': 'https://api.example.com/v1',
  'ai.baseUrlInvalid': 'يُسمح فقط بروابط https:// العامة بدون بيانات اعتماد أو عناوين داخلية/محلية محظورة.',
  'ai.apiKey': 'مفتاح API الشخصي',
  'ai.apiKeySaved': 'المفتاح المحفوظ:',
  'ai.apiKeyNone': 'لا يوجد مفتاح محفوظ لهذا المزوّد.',
  'ai.apiKeyShow': 'إظهار المفتاح',
  'ai.apiKeyHide': 'إخفاء المفتاح',
  'ai.saveKey': 'حفظ المفتاح',
  'ai.keySavedToast': 'تم حفظ مفتاح {provider} محلياً في المتصفح.',
  'ai.clearKey': 'حذف المفتاح',
  'ai.clearAllKeys': 'مسح جميع المفاتيح',
  'ai.keyClearedToast': 'تم حذف مفتاح {provider}.',
  'ai.allKeysClearedToast': 'تم مسح جميع مفاتيح API من هذا المتصفح.',
  'ai.testConnection': 'اختبار الاتصال',
  'ai.testing': 'جارٍ الاختبار...',
  'ai.testSuccess': 'الاتصال ناجح مع {provider} ({model}) خلال {ms}ms.',
  'ai.testFailed': 'فشل الاتصال: {error}',
  'ai.privacyNote': 'أمان BYOK: تُحفظ مفاتيحك محلياً في متصفحك فقط وتُمرَّر مع كل طلب عبر ترويسة x-ai-api-key إلى الخادم الوسيط. لا تُسجَّل ولا تُخزَّن أي مفاتيح API على الخادم أو في النسخ الاحتياطية.',
  'ai.serverEnvActive': 'مفتاح الخادم GEMINI_API_KEY مفعّل — يمكنك استخدام Gemini مباشرة أو إدخال مفتاحك الشخصي لتجاوزه.',
  'ai.customRequiredHint': 'أدخل رابط Base URL واسم النموذج قبل اختبار الاتصال أو المحادثة.',

  // Common modals
  'common.close': 'إغلاق',
  'common.apply': 'تطبيق',
  'common.reset': 'إعادة ضبط',
  'common.enabled': 'مفعّل',
  'common.disabled': 'متوقف',
} as const;

export type TranslationKey = keyof typeof AR_MESSAGES;

const EN_MESSAGES: Record<TranslationKey, string> = {
  // Brand & App Title
  'app.title': 'Anime Dashboard - Full Media Ledger',
  'app.brand': 'Media Ledger',
  'app.version': 'V15',
  'app.loadingSession': 'Verifying session...',
  'app.heroTitle': 'Anime & Media Ledger',
  'app.heroSubtitle': 'Updated for 2026 seasons & films',
  'app.globalCompletion': 'Overall Completion',
  'app.scrollToTop': 'Back to top',
  'app.footerSummary': 'Media Ledger V15 — {done}/{total} completed ({percent}%) • Powered by Jikan, AniList, Kitsu & AI Assistant •',
  'app.footerShortcutHint': 'quick search',
  'app.switchLangLabel': 'Switch language to Arabic',
  'app.settings': 'Settings',
  'app.openSettings': 'Open Settings Hub',

  // Navigation
  'nav.sections': 'Ledger Sections',
  'nav.quickNav': 'Quick Navigation',
  'nav.anime': 'Anime',
  'nav.manga': 'Manga',
  'nav.authors': 'Author News',
  'nav.authorsShort': 'Authors',
  'nav.stremio': 'Stremio',
  'nav.add': 'Add',
  'nav.addAnime': 'Add Anime',
  'nav.addAnimeFull': 'Add New Anime',
  'nav.addManga': 'Add Manga',
  'nav.addMangaFull': 'Add New Manga',
  'nav.exportOffline': 'Export Offline HTML',
  'nav.exportOfflineTitle': 'Download ledger snapshot as a standalone offline HTML file',
  'nav.resetData': 'Restore initial ledger',
  'nav.resetConfirm': 'Are you sure you want to restore the initial baseline data?',
  'nav.stremioSync': 'Sync Stremio',

  // KPI & Statuses
  'kpi.total': 'Total',
  'kpi.done': 'Completed',
  'kpi.watching': 'Watching',
  'kpi.paused': 'Paused',
  'kpi.later': 'Plan to Watch',
  'kpi.upcoming': 'Upcoming',

  // Controls & Filters
  'controls.searchPlaceholder': 'Search Arabic or English (Enter for global search)...',
  'controls.searchAria': 'Search anime library',
  'controls.clearSearch': 'Clear search',
  'controls.filters': 'Filters',
  'controls.quickWatch': 'What to watch?',
  'controls.quickWatchTitle': 'Smart random pick from your list',
  'controls.stremioTitle': 'Sync watched/opened episodes from Stremio via preview canvas',
  'controls.recategorize': 'Recategorize',
  'controls.recategorizeTitle': 'Safely recategorize via AniList with preview before applying',
  'controls.globalSearch': 'Global Search',
  'controls.searching': 'Searching',
  'controls.globalSearchTitle': 'Search AniList first, then MyAnimeList (Jikan), then Kitsu',
  'controls.viewCards': 'Card View',
  'controls.viewCompact': 'Compact List',
  'controls.sortAria': 'Sort anime list',
  'controls.sortDefault': 'Default Order',
  'controls.sortRating': 'Highest Rated ★',
  'controls.sortEpisodes': 'Most Episodes 🎬',
  'controls.sortName': 'Alphabetical (Title)',
  'controls.categorySystem': 'Category System:',
  'controls.categoryExpanded': 'Expanded',
  'controls.categoryLegacy': 'Classic Limited',
  'controls.filterMode': 'Filter Mode:',
  'controls.multiCategory': 'Multi-Genre',
  'controls.primaryOnly': 'Primary Only',
  'controls.categories': 'Categories:',
  'controls.status': 'Status:',
  'controls.all': 'All',
  'controls.allStatuses': 'All Statuses',
  'controls.moreCategories': '+ All categories ({count})',
  'controls.fewerCategories': 'Fewer categories',
  'controls.shown': 'Shown:',
  'controls.showingOf': 'Showing {filtered} of {total} titles',
  'controls.filterActive': 'Filters active',
  'controls.resetFilters': 'Reset Filters',
  'controls.clearFiltersAndSearch': 'Clear filters & search',
  'controls.worksCount': '{count} titles',

  // Empty states
  'empty.welcomeTitle': 'Welcome to your personal Anime Ledger!',
  'empty.welcomeDesc': 'Your library is empty and ready. Add your first title or import from Stremio to get started.',
  'empty.addFirstAnime': '+ Add First Anime',
  'empty.importStremio': '📺 Import from Stremio',
  'empty.searchTip': 'Or type any anime title in the search bar above and press Enter to search AniList.',
  'empty.noResultsTitle': 'No anime match your current filters',
  'empty.noResultsDesc': 'Try a different search term, add a new title, or reset your filters.',

  // Anime & Manga Cards
  'card.expand': 'Expand details',
  'card.collapse': 'Collapse details',
  'card.global': 'Global',
  'card.personal': 'Personal',
  'card.source': 'Source:',
  'card.unknown': 'Unknown',
  'card.episode': 'eps',
  'card.chapter': 'ch',
  'card.released': 'Released',
  'card.spoilerHidden': 'Synopsis hidden to avoid spoilers (click to reveal)',
  'card.spoilerHideAgain': 'Hide synopsis again',
  'card.secretHidden': 'Hidden title (Private)',
  'card.pin': 'Pin',
  'card.unpin': 'Unpin',
  'card.pinTop': 'Pin to top',
  'card.incEp': 'Increase episode',
  'card.decEp': 'Decrease episode',
  'card.incCh': 'Increase chapter',
  'card.decCh': 'Decrease chapter',
  'card.delete': 'Delete',
  'card.confirmDelete': 'Confirm Delete',
  'card.cancel': 'Cancel',
  'card.save': 'Save',
  'card.editRating': 'Edit rating',
  'card.rate': 'Rate',
  'card.synopsis': 'Synopsis',
  'card.noSynopsis': 'No synopsis available yet.',
  'card.genres': 'Genre tags',
  'card.seasons': 'Seasons',
  'card.checkSeason': 'Check seasons',
  'card.watch': 'Watch',
  'card.read': 'Read',
  'card.followAuthor': 'Follow author',
  'card.followingAuthor': 'Following',
  'card.excluded': '(excluded)',
  'card.notAired': '(not aired)',
  'card.stoppedAt': 'Stopped at ep',
  'card.statusChange': 'Change status',
  'card.categoryChange': 'Change category',

  // Sections
  'peak.title': 'Peak List',
  'peak.subtitle': 'Watched titles rated above 9.0/10 appear here automatically',
  'peak.count': '{count} masterpieces',
  'analytics.title': 'Watch Analytics & Time',
  'analytics.copy': 'Copy Summary',
  'analytics.copied': 'Copied',
  'manga.title': 'Manga Ledger',
  'manga.searchPlaceholder': 'Search manga in Arabic or English (Enter for global search)...',
  'authors.title': 'Author & Creator News',
  'backup.title': 'Backup & Cloud Sync',

  // Smart Chat Widget
  'chat.title': 'Smart Ledger Assistant',
  'chat.subtitle': 'Multi-provider AI + Local offline engine',
  'chat.greeting': 'Welcome! I am your Smart Ledger Assistant. Configure any AI provider with your own API key in Settings, or use the offline local engine with no key.\n\nI can help you:\n✨ Categorize titles and move them cleanly\n📦 Batch-add multiple anime to Plan to Watch\n📝 Update episode progress, stats & offline HTML exports\n📡 Check airing and upcoming seasons',
  'chat.clear': 'Clear chat',
  'chat.close': 'Close assistant',
  'chat.open': 'Open assistant',
  'chat.modeLocalBadge': 'Local engine — no key needed',
  'chat.modeAiBadge': '{provider} ({model}) — local fallback enabled',
  'chat.configureAi': 'Configure AI',
  'chat.hideSettings': 'Hide settings',
  'chat.aiSettings': 'AI Settings',
  'chat.processing': 'Processing request...',
  'chat.inputPlaceholder': 'Ask a question or enter a command...',
  'chat.send': 'Send',
  'chat.quick1': 'What is new with my seasons?',
  'chat.quick2': 'Categorize Death Note',
  'chat.quick3': 'Export offline HTML backup',
  'chat.quick4': 'Reached episode 26 in One Piece',
  'chat.serverKeyReady': 'Server GEMINI_API_KEY is configured and ready.',
  'chat.noKeyNotice': 'No key saved for this provider — falling back to local engine.',
  'chat.runMode': 'Engine mode',
  'chat.runModeAi': 'AI Provider ({provider})',
  'chat.runModeLocal': 'Local — no key or external calls',
  'chat.openFullSettings': 'Manage providers & API keys in Settings',

  // Public Auth Gate
  'auth.title': 'Personal Anime Ledger',
  'auth.subtitle': 'Sign in or create your private account in seconds — your library and progress stay completely isolated.',
  'auth.privacyTitle': 'Full privacy:',
  'auth.privacyDesc': 'Every account starts with its own empty library and stays signed in for up to one year.',
  'auth.supabaseActive': '● Supabase cloud persistence is connected.',
  'auth.emailLabel': 'Email (Gmail or any email)',
  'auth.passwordLabel': 'Password (min 6 characters)',
  'auth.submit': 'Sign In / Create Account',
  'auth.submitting': 'Signing in and preparing your ledger...',
  'auth.hint': 'New here? Enter your email and any password to auto-create your account. Returning? Use the same credentials to restore your library.',

  // Settings Hub
  'settings.title': 'Settings & Customization Hub',
  'settings.subtitle': 'Control language, theme tokens, layout density, library UX, and AI providers',
  'settings.close': 'Close settings',
  'settings.tabGeneral': 'General & Language',
  'settings.tabAppearance': 'Appearance & Tokens',
  'settings.tabExperience': 'Experience & Library',
  'settings.tabAi': 'AI & BYOK Keys',
  'settings.languageTitle': 'Interface Language & Direction',
  'settings.languageDesc': 'Switching updates text and flips layout between RTL and LTR instantly without reloading.',
  'settings.langArabic': 'العربية (RTL)',
  'settings.langArabicDesc': 'Full Arabic interface, right-to-left layout',
  'settings.langEnglish': 'English (LTR)',
  'settings.langEnglishDesc': 'Full English interface, left-to-right layout',
  'settings.resetAllTitle': 'Reset to Defaults',
  'settings.resetAllDesc': 'Restores language, theme, CSS tokens, and display preferences to defaults without deleting your anime or manga.',
  'settings.resetAllBtn': 'Reset All to Defaults',
  'settings.resetAllDone': 'All settings have been reset to defaults.',
  'settings.resetAppearanceBtn': 'Reset appearance only',
  'settings.themePresets': 'Theme Presets',
  'settings.liveTokens': 'Live Design Tokens (CSS Variables)',
  'settings.accentColor': 'Accent Color',
  'settings.bgColor': 'Background (--app-bg)',
  'settings.surfaceColor': 'Surface / Cards (--app-surface)',
  'settings.borderColor': 'Borders (--app-border)',
  'settings.resetToken': 'Auto',
  'settings.contrast': 'Contrast',
  'settings.contrastNormal': 'Normal',
  'settings.contrastHigh': 'High',
  'settings.cardDensity': 'Card Density',
  'settings.densityCompact': 'Compact',
  'settings.densityComfortable': 'Comfortable',
  'settings.densitySpacious': 'Spacious',
  'settings.gridColumns': 'Grid Columns (Desktop)',
  'settings.gridAuto': 'Auto',
  'settings.fontScale': 'Typography Scale',
  'settings.fontSm': 'Small (90%)',
  'settings.fontMd': 'Standard (100%)',
  'settings.fontLg': 'Large (110%)',
  'settings.reducedMotion': 'Reduced Motion',
  'settings.reducedMotionDesc': 'Minimizes animations and transitions for comfort and speed.',
  'settings.glassEffects': 'Glass / Backdrop Blur Effects',
  'settings.glassEffectsDesc': 'Enables translucent blur surfaces on headers and modals.',
  'settings.previewTitle': 'Live Card Preview',
  'settings.previewWorkTitle': 'Sample Anime Title',
  'settings.previewWorkMeta': '24 / 24 • ★ 9.1/10',
  'settings.defaultsTitle': 'Default View & Filtering',
  'settings.displayTogglesTitle': 'Card Display & Privacy',
  'settings.showGlobalRatings': 'Show global ratings',
  'settings.showPersonalRatings': 'Show personal ratings',
  'settings.showGenrePills': 'Show genre pills on cards',
  'settings.hideSpoilers': 'Hide unwatched synopses (spoiler guard)',
  'settings.blurSecretTitles': 'Blur private/secret titles until hover',
  'settings.showAnalyticsSection': 'Show Analytics summary section',
  'settings.showPeakSection': 'Show Peak List section',
  'settings.confirmBeforeDelete': 'Require confirmation before deleting items',

  // Settings AI Tab
  'ai.engineMode': 'Assistant Engine',
  'ai.engineExternal': 'External AI Provider (BYOK)',
  'ai.engineLocal': 'Local Offline Engine (No Key)',
  'ai.provider': 'Provider',
  'ai.model': 'Model Name',
  'ai.modelPlaceholder': 'Type or select a model ID',
  'ai.baseUrl': 'Endpoint Base URL (OpenAI-Compatible)',
  'ai.baseUrlPlaceholder': 'https://api.example.com/v1',
  'ai.baseUrlInvalid': 'Only public https:// endpoints are allowed (no credentials, localhost, or private/internal hosts).',
  'ai.apiKey': 'Personal API Key',
  'ai.apiKeySaved': 'Saved key:',
  'ai.apiKeyNone': 'No key saved for this provider.',
  'ai.apiKeyShow': 'Show key',
  'ai.apiKeyHide': 'Hide key',
  'ai.saveKey': 'Save Key',
  'ai.keySavedToast': 'Saved {provider} key locally in browser.',
  'ai.clearKey': 'Delete Key',
  'ai.clearAllKeys': 'Clear All Keys',
  'ai.keyClearedToast': 'Deleted {provider} key.',
  'ai.allKeysClearedToast': 'Cleared all API keys from this browser.',
  'ai.testConnection': 'Test Connection',
  'ai.testing': 'Testing...',
  'ai.testSuccess': 'Connected to {provider} ({model}) in {ms}ms.',
  'ai.testFailed': 'Connection failed: {error}',
  'ai.privacyNote': 'BYOK Privacy: Keys stay in your browser localStorage and are sent per request via the x-ai-api-key header. Keys are never logged or stored on the server or in backups.',
  'ai.serverEnvActive': 'Server GEMINI_API_KEY is active — use Gemini right away or enter your own key to override it.',
  'ai.customRequiredHint': 'Enter a valid Base URL and Model Name before testing or chatting.',

  // Common modals
  'common.close': 'Close',
  'common.apply': 'Apply',
  'common.reset': 'Reset',
  'common.enabled': 'On',
  'common.disabled': 'Off',
};

const MESSAGES: Record<Language, Record<TranslationKey, string>> = {
  ar: AR_MESSAGES,
  en: EN_MESSAGES,
};

const STATUS_LABELS: Record<Language, Record<AnimeStatus, string>> = {
  ar: {
    done: 'مكتمل',
    watching: 'يتابع حالياً',
    paused: 'متوقف',
    partial: 'مشاهدة جزئية',
    upcoming: 'قادم',
    watchlater: 'المشاهدة لاحقاً',
  },
  en: {
    done: 'Completed',
    watching: 'Watching',
    paused: 'Paused',
    partial: 'Partially Watched',
    upcoming: 'Upcoming',
    watchlater: 'Plan to Watch',
  },
};

const CATEGORY_LABELS_EN: Record<string, string> = {
  classic: 'Classics',
  heavy: 'Masterpieces / Heavy',
  action: 'Action',
  romance: 'Romance',
  psychological: 'Psychological',
  drama: 'Drama',
  comedy: 'Comedy',
  fantasy: 'Fantasy',
  'sci-fi': 'Sci-Fi',
  scifi: 'Sci-Fi',
  mystery: 'Mystery',
  thriller: 'Thriller',
  horror: 'Horror',
  sports: 'Sports',
  'slice-of-life': 'Slice of Life',
  slice_of_life: 'Slice of Life',
  adventure: 'Adventure',
  supernatural: 'Supernatural',
  mecha: 'Mecha',
  music: 'Music',
  'mahou-shoujo': 'Mahou Shoujo',
  watchlater: 'Plan to Watch',
  misc: 'Misc',
  secret: 'Private / Secret',
  historical: 'Historical',
  military: 'Military',
  school: 'School',
  cyberpunk: 'Cyberpunk',
  isekai: 'Isekai',
  detective: 'Detective',
  crime: 'Crime',
  'martial-arts': 'Martial Arts',
  samurai: 'Samurai',
  space: 'Space',
  vampire: 'Vampire',
  parody: 'Parody',
  gourmet: 'Gourmet',
  seinen: 'Seinen',
  shounen: 'Shounen',
  shoujo: 'Shoujo',
  josei: 'Josei',
  'avant-garde': 'Avant-Garde',
};

export function getDirection(lang: Language): Direction {
  return lang === 'en' ? 'ltr' : 'rtl';
}

export function getLocale(lang: Language): string {
  return lang === 'en' ? 'en-US' : 'ar-SA';
}

export function formatNumber(value: number, lang: Language): string {
  const num = Number.isFinite(value) ? value : 0;
  return num.toLocaleString(lang === 'en' ? 'en-US' : 'ar-EG');
}

export function translate(
  lang: Language,
  key: TranslationKey,
  vars?: Record<string, string | number>
): string {
  const template = MESSAGES[lang]?.[key] ?? AR_MESSAGES[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    vars[name] !== undefined ? String(vars[name]) : `{${name}}`
  );
}

export function getLocalizedStatusLabel(status: AnimeStatus, lang: Language): string {
  return STATUS_LABELS[lang]?.[status] ?? STATUS_LABELS.ar[status] ?? status;
}

export function getLocalizedCategoryLabel(slug: string, lang: Language): string {
  const normalized = String(slug || '').trim().toLowerCase();
  if (lang === 'en') {
    if (CATEGORY_LABELS_EN[normalized]) return CATEGORY_LABELS_EN[normalized];
    const hyphen = normalized.replace(/_/g, '-');
    if (CATEGORY_LABELS_EN[hyphen]) return CATEGORY_LABELS_EN[hyphen];
    return normalized
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ') || 'Misc';
  }
  return getCategoryMeta(slug).label;
}

export function applyDocumentLanguage(lang: Language): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.lang = lang;
  root.dir = getDirection(lang);
  document.title = translate(lang, 'app.title');
}

export interface I18nContextValue {
  lang: Language;
  dir: Direction;
  locale: string;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
  statusLabel: (status: AnimeStatus) => string;
  categoryLabel: (slug: string) => string;
  fmtNum: (value: number) => string;
}

const defaultI18nContext: I18nContextValue = {
  lang: 'ar',
  dir: 'rtl',
  locale: 'ar-SA',
  setLanguage: () => {},
  toggleLanguage: () => {},
  t: (key, vars) => translate('ar', key, vars),
  statusLabel: status => getLocalizedStatusLabel(status, 'ar'),
  categoryLabel: slug => getLocalizedCategoryLabel(slug, 'ar'),
  fmtNum: value => formatNumber(value, 'ar'),
};

const I18nContext = createContext<I18nContextValue>(defaultI18nContext);

export interface I18nProviderProps {
  language: Language;
  onLanguageChange: (lang: Language) => void;
  children: React.ReactNode;
}

export const I18nProvider: React.FC<I18nProviderProps> = ({
  language,
  onLanguageChange,
  children,
}) => {
  useEffect(() => {
    applyDocumentLanguage(language);
  }, [language]);

  const value = useMemo<I18nContextValue>(
    () => ({
      lang: language,
      dir: getDirection(language),
      locale: getLocale(language),
      setLanguage: onLanguageChange,
      toggleLanguage: () => onLanguageChange(language === 'ar' ? 'en' : 'ar'),
      t: (key, vars) => translate(language, key, vars),
      statusLabel: status => getLocalizedStatusLabel(status, language),
      categoryLabel: slug => getLocalizedCategoryLabel(slug, language),
      fmtNum: num => formatNumber(num, language),
    }),
    [language, onLanguageChange]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
