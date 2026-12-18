import { AnimeSeason } from '../types';

export interface KnownSeasonDef {
  title: string;
  episodes: number;
  year?: number;
  airingStatus?: string;
  format?: string;
}

export interface KnownBreakdownEntry {
  matchKeys: string[];
  seasons: KnownSeasonDef[];
}

/**
 * قاعدة بيانات معتمدة لتوزيع مواسم وحلقات الأعمال المتعددة الأجزاء.
 * تضمن:
 * 1. وضع التسميات الرسمية الدقيقة لكل موسم بدلاً من الأرقام المجردة.
 * 2. تصحيح حلقات الموسم الأول (التي قد تكون مسجلة خطأ بمجموع كل المواسم).
 * 3. منع التكرار والازدواجية في المواسم.
 */
export const KNOWN_SEASON_BREAKDOWNS: KnownBreakdownEntry[] = [
  // 1. بليتش (Bleach) - الإجمالي 406
  {
    matchKeys: ['bleach', 'بليتش'],
    seasons: [
      { title: 'بليتش: السلسلة الأصلية (Classic Arc)', episodes: 366, year: 2004, airingStatus: 'FINISHED' },
      { title: 'بليتش: حرب الألف سنة الدموية (Thousand-Year Blood War)', episodes: 13, year: 2022, airingStatus: 'FINISHED' },
      { title: 'بليتش: حرب الألف سنة - الانفصال (The Separation)', episodes: 13, year: 2023, airingStatus: 'FINISHED' },
      { title: 'بليتش: حرب الألف سنة - الصراع (The Conflict)', episodes: 14, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 2. هجوم العمالقة (Attack on Titan) - الإجمالي 89
  {
    matchKeys: ['attack on titan', 'shingeki no kyojin', 'هجوم العمالقة'],
    seasons: [
      { title: 'هجوم العمالقة: بداية الصمود وسقوط شيغانشينا', episodes: 25, year: 2013, airingStatus: 'FINISHED' },
      { title: 'هجوم العمالقة: صراع العمالقة والهروب', episodes: 12, year: 2017, airingStatus: 'FINISHED' },
      { title: 'هجوم العمالقة: استعادة ماريا وحقيقة القبو', episodes: 22, year: 2018, airingStatus: 'FINISHED' },
      { title: 'هجوم العمالقة: الموسم الأخير (The Final Season)', episodes: 30, year: 2020, airingStatus: 'FINISHED' },
    ],
  },

  // 3. أكاديميتي للأبطال (My Hero Academia) - الإجمالي 159
  {
    matchKeys: ['my hero academia', 'boku no hero academia', 'أكاديميتي للأبطال'],
    seasons: [
      { title: 'أكاديميتي للأبطال: امتحان القبول ومهرجان اليو آي', episodes: 13, year: 2016, airingStatus: 'FINISHED' },
      { title: 'أكاديميتي للأبطال: التدريب الميداني ومعركة البطل ستين', episodes: 25, year: 2017, airingStatus: 'FINISHED' },
      { title: 'أكاديميتي للأبطال: معسكر التدريب وغارة كامينو', episodes: 25, year: 2018, airingStatus: 'FINISHED' },
      { title: 'أكاديميتي للأبطال: متدربو شيهوسايكاي والمهرجان الثقافي', episodes: 25, year: 2019, airingStatus: 'FINISHED' },
      { title: 'أكاديميتي للأبطال: التدريب المشترك وجبهة التحرير الخارقة', episodes: 25, year: 2021, airingStatus: 'FINISHED' },
      { title: 'أكاديميتي للأبطال: حرب التحرير الشاملة ومرحلة الظلام', episodes: 25, year: 2022, airingStatus: 'FINISHED' },
      { title: 'أكاديميتي للأبطال: المعركة الحاسمة للأبطال (المعركة النهائية)', episodes: 21, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 4. قاتل الشياطين (Demon Slayer) - الإجمالي 63
  {
    matchKeys: ['demon slayer', 'kimetsu no yaiba', 'قاتل الشياطين'],
    seasons: [
      { title: 'قاتل الشياطين: رحلة تانجيرو وفيلق صيد الشياطين', episodes: 26, year: 2019, airingStatus: 'FINISHED' },
      { title: 'قاتل الشياطين: قطار اللانهاية وحي الترفيه', episodes: 18, year: 2021, airingStatus: 'FINISHED' },
      { title: 'قاتل الشياطين: قرية صانعي السيوف', episodes: 11, year: 2023, airingStatus: 'FINISHED' },
      { title: 'قاتل الشياطين: تدريب الهاشيرا (Hashira Training Arc)', episodes: 8, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 5. جوجوتسو كايسن (Jujutsu Kaisen) - الإجمالي 71
  {
    matchKeys: ['jujutsu kaisen', 'جوجوتسو كايسن'],
    seasons: [
      { title: 'جوجوتسو كايسن: بداية الدخول لعالم اللعنات', episodes: 24, year: 2020, airingStatus: 'FINISHED' },
      { title: 'جوجوتسو كايسن: المخزون الخفي وحادثة شيبويا', episodes: 23, year: 2023, airingStatus: 'FINISHED' },
      { title: 'جوجوتسو كايسن: لعبة الإعدام (Culling Game)', episodes: 24, year: 2026, airingStatus: 'RELEASING' },
    ],
  },

  // 6. سولو ليفلينج (Solo Leveling) - الإجمالي 25
  {
    matchKeys: ['solo leveling', 'سولو ليفلينج'],
    seasons: [
      { title: 'سولو ليفلينج: الصحوة وصياد الرتبة E الأضعف', episodes: 12, year: 2024, airingStatus: 'FINISHED' },
      { title: 'سولو ليفلينج: النهوض من الظلال (Arise from the Shadow)', episodes: 13, year: 2025, airingStatus: 'FINISHED' },
    ],
  },

  // 7. ون بنش مان (One Punch Man) - الإجمالي 36
  {
    matchKeys: ['one punch man', 'ون بنش مان'],
    seasons: [
      { title: 'ون بنش مان: أسطورة سايتاما وسحق الأعداء بضربة', episodes: 12, year: 2015, airingStatus: 'FINISHED' },
      { title: 'ون بنش مان: ظهور صائد الأبطال غارو', episodes: 12, year: 2019, airingStatus: 'FINISHED' },
      { title: 'ون بنش مان: غارة جمعية الوحوش (Monster Association)', episodes: 12, year: 2025, airingStatus: 'NOT_YET_RELEASED' },
    ],
  },

  // 8. موب سايكو 100 (Mob Psycho 100) - الإجمالي 37
  {
    matchKeys: ['mob psycho 100', 'موب سايكو'],
    seasons: [
      { title: 'موب سايكو: استيقاظ الطاقة النفسية وسيد ريغن', episodes: 12, year: 2016, airingStatus: 'FINISHED' },
      { title: 'موب سايكو: منظمة المخلب وتحدي النضج', episodes: 13, year: 2019, airingStatus: 'FINISHED' },
      { title: 'موب سايكو: شجرة الإله والمعركة الوجدانية الختامية', episodes: 12, year: 2022, airingStatus: 'FINISHED' },
    ],
  },

  // 9. دكتور ستون (Dr. STONE) - الإجمالي 68
  {
    matchKeys: ['dr. stone', 'dr stone', 'دكتور ستون'],
    seasons: [
      { title: 'دكتور ستون: بداية المملكة العلمية', episodes: 24, year: 2019, airingStatus: 'FINISHED' },
      { title: 'دكتور ستون: حروب الحجر (Stone Wars)', episodes: 11, year: 2021, airingStatus: 'FINISHED' },
      { title: 'دكتور ستون: العالم الجديد (New World)', episodes: 22, year: 2023, airingStatus: 'FINISHED' },
      { title: 'دكتور ستون: المستقبل العلمي (Science Future)', episodes: 11, year: 2025, airingStatus: 'RELEASING' },
    ],
  },

  // 10. فينلاند ساجا (Vinland Saga) - الإجمالي 48
  {
    matchKeys: ['vinland saga', 'فينلاند ساجا'],
    seasons: [
      { title: 'فينلاند ساجا: ملحمة أسكيلاد ودوامة الانتقام', episodes: 24, year: 2019, airingStatus: 'FINISHED' },
      { title: 'فينلاند ساجا: مزرعة كيترل والولادة الجديدة للمحارب الحقيقي', episodes: 24, year: 2023, airingStatus: 'FINISHED' },
    ],
  },

  // 11. ري زيرو (Re:Zero) - الإجمالي 66
  {
    matchKeys: ['re:zero', 're zero', 'ري زيرو', 'ري:زيرو'],
    seasons: [
      { title: 'ري زيرو: العودة بالموت وسحر البداية في اللوغنيكا', episodes: 25, year: 2016, airingStatus: 'FINISHED' },
      { title: 'ري زيرو: الملاذ ومحاكمة إيكيدنا وساحرات الخطيئة', episodes: 25, year: 2020, airingStatus: 'FINISHED' },
      { title: 'ري زيرو: هجوم بريستيلا والانتقام المضاد', episodes: 16, year: 2024, airingStatus: 'RELEASING' },
    ],
  },

  // 12. فصل النخبة (Classroom of the Elite) - الإجمالي 38
  {
    matchKeys: ['classroom of the elite', 'youkoso jitsuryoku', 'فصل النخبة'],
    seasons: [
      { title: 'فصل النخبة: اختبار النجاة على الجزيرة المهجورة', episodes: 12, year: 2017, airingStatus: 'FINISHED' },
      { title: 'فصل النخبة: رحلة السفينة واللعبة التكتيكية لـ كويانوجي', episodes: 13, year: 2022, airingStatus: 'FINISHED' },
      { title: 'فصل النخبة: معركة الرتب ونهاية السنة الدراسية الأولى', episodes: 13, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 13. كاغويا-ساما (Kaguya-sama: Love Is War) - الإجمالي 37
  {
    matchKeys: ['kaguya-sama', 'kaguya sama', 'كاغويا-ساما', 'كاغويا ساما'],
    seasons: [
      { title: 'كاغويا-ساما: الحب حرب - صراع الكبرياء في مجلس الطلبة', episodes: 12, year: 2019, airingStatus: 'FINISHED' },
      { title: 'كاغويا-ساما: الحب حرب ؟ - الانتخابات واعتراف المطر', episodes: 12, year: 2020, airingStatus: 'FINISHED' },
      { title: 'كاغويا-ساما: الرومانسية الفائقة (Ultra Romantic)', episodes: 13, year: 2022, airingStatus: 'FINISHED' },
    ],
  },

  // 14. سباي إكس فاميلي (Spy x Family) - الإجمالي 37
  {
    matchKeys: ['spy x family', 'spyxfamily', 'سباي إكس فاميلي'],
    seasons: [
      { title: 'سباي إكس فاميلي: عملية ستريكس وتكوين العائلة المزيفة', episodes: 25, year: 2022, airingStatus: 'FINISHED' },
      { title: 'سباي إكس فاميلي: مهمة كروز المغامرة ومواجهة القتلة', episodes: 12, year: 2023, airingStatus: 'FINISHED' },
    ],
  },

  // 15. أوشي نو كو (Oshi no Ko) - الإجمالي 24
  {
    matchKeys: ['oshi no ko', 'أوشي نو كو'],
    seasons: [
      { title: 'أوشي نو كو: لغز الولادة ونجوم عالم الآيدول المظلم', episodes: 11, year: 2023, airingStatus: 'FINISHED' },
      { title: 'أوشي نو كو: مسرحية طوكيو بليد ومواجهة الممثلين الحقيقيين', episodes: 13, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 16. موشوكو تينسي (Mushoku Tensei) - الإجمالي 48
  {
    matchKeys: ['mushoku tensei', 'موشوكو تينسي'],
    seasons: [
      { title: 'موشوكو تينسي: تجسد العاطل ورحلة قارة الشياطين', episodes: 23, year: 2021, airingStatus: 'FINISHED' },
      { title: 'موشوكو تينسي: أكاديمية رانوا السحرية ومتاهة الموت', episodes: 25, year: 2023, airingStatus: 'FINISHED' },
    ],
  },

  // 17. دانماتشي (DanMachi) - الإجمالي 64
  {
    matchKeys: ['danmachi', 'is it wrong to try to pick up girls in a dungeon', 'دانماتشي'],
    seasons: [
      { title: 'دانماتشي: صبي المغامرة في المتاهة وعهد هيستيا', episodes: 13, year: 2015, airingStatus: 'FINISHED' },
      { title: 'دانماتشي: ألعاب الحرب وحرب عائلة أبولو', episodes: 12, year: 2019, airingStatus: 'FINISHED' },
      { title: 'دانماتشي: وحوش الإيكسوس والتعايش الإنساني', episodes: 12, year: 2020, airingStatus: 'FINISHED' },
      { title: 'دانماتشي: المتاهة العميقة واليأس (Deep Chapter)', episodes: 22, year: 2022, airingStatus: 'FINISHED' },
      { title: 'دانماتشي: إلهة الحصاد ومهرجان فريا (Goddess of the Harvest)', episodes: 15, year: 2024, airingStatus: 'RELEASING' },
    ],
  },

  // 18. أوفردلورد (Overlord) - الإجمالي 52
  {
    matchKeys: ['overlord', 'أوفردلورد'],
    seasons: [
      { title: 'أوفردلورد: الاستيقاظ في العالم الجديد والسيطرة على نازاريك', episodes: 13, year: 2015, airingStatus: 'FINISHED' },
      { title: 'أوفردلورد: رجال المملكة وصراع السحالي', episodes: 13, year: 2018, airingStatus: 'FINISHED' },
      { title: 'أوفردلورد: ممر الفاتح ومذبحة السهول', episodes: 13, year: 2018, airingStatus: 'FINISHED' },
      { title: 'أوفردلورد: إمبراطورية الظلام ومملكة السحر', episodes: 13, year: 2022, airingStatus: 'FINISHED' },
    ],
  },

  // 19. سلايم (That Time I Got Reincarnated as a Slime) - الإجمالي 72
  {
    matchKeys: ['that time i got reincarnated as a slime', 'tensei shitara slime', 'سلايم'],
    seasons: [
      { title: 'سلايم: تأسيس دولة تمبست وجمع الحلفاء', episodes: 24, year: 2018, airingStatus: 'FINISHED' },
      { title: 'سلايم: ولادة سيد الشياطين الحقيقي وقمة والبورغيس', episodes: 24, year: 2021, airingStatus: 'FINISHED' },
      { title: 'سلايم: مهرجان التأسيس ومعاهدة القديسين', episodes: 24, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 20. هايكيو (Haikyuu!!) - الإجمالي 85
  {
    matchKeys: ['haikyuu', 'haikyu', 'هايكيو'],
    seasons: [
      { title: 'هايكيو: انطلاق الغربان وإعادة التحليق في البطولة', episodes: 25, year: 2014, airingStatus: 'FINISHED' },
      { title: 'هايكيو: معسكر طوكيو ونهائيات المقاطعة الصعبة', episodes: 25, year: 2015, airingStatus: 'FINISHED' },
      { title: 'هايكيو: ثانوية كاراسونو ضد أكاديمية شيراتوريزاوا الخارقة', episodes: 10, year: 2016, airingStatus: 'FINISHED' },
      { title: 'هايكيو: نحو القمة والبطولة الوطنية (To the Top)', episodes: 25, year: 2020, airingStatus: 'FINISHED' },
    ],
  },

  // 21. كينغدوم (Kingdom) - الإجمالي 155
  {
    matchKeys: ['kingdom', 'كينغدوم'],
    seasons: [
      { title: 'كينغدوم: انطلاق شين وتوحيد عرش تشين', episodes: 38, year: 2012, airingStatus: 'FINISHED' },
      { title: 'كينغدوم: معركة سانيانغ وظهور القادة الكبار', episodes: 39, year: 2013, airingStatus: 'FINISHED' },
      { title: 'كينغدوم: تحالف الدول الست وغزو ممر كانكوكو العظيم', episodes: 26, year: 2020, airingStatus: 'FINISHED' },
      { title: 'كينغدوم: تمرد روي ومستقبل المملكة الموحدة', episodes: 26, year: 2022, airingStatus: 'FINISHED' },
      { title: 'كينغدوم: معركة تلال كوكويو ومعارك الغزو الدموي', episodes: 26, year: 2024, airingStatus: 'FINISHED' },
    ],
  },

  // 22. فاير فورس (Fire Force) - الإجمالي 48
  {
    matchKeys: ['fire force', 'enen no shouboutai', 'فاير فورس'],
    seasons: [
      { title: 'فاير فورس: سر الإنسانية المشتعلة وبداية الفرقة 8', episodes: 24, year: 2019, airingStatus: 'FINISHED' },
      { title: 'فاير فورس: معركة العالم السفلي وشبه الجزيرة الصينية', episodes: 24, year: 2020, airingStatus: 'FINISHED' },
    ],
  },

  // 23. فيت (Fate/Zero & Fate/stay night) - الإجمالي 50
  {
    matchKeys: ['fate/zero', 'fate zero', 'فيت/زيرو', 'فيت زيرو'],
    seasons: [
      { title: 'فيت/زيرو: الجزء الأول (اندلاع حرب الكأس المقدسة الرابعة)', episodes: 13, year: 2011, airingStatus: 'FINISHED' },
      { title: 'فيت/زيرو: الجزء الثاني (النهاية المحتومة ومأساة فوكويوكا)', episodes: 12, year: 2012, airingStatus: 'FINISHED' },
    ],
  },
  {
    matchKeys: ['fate/stay night: unlimited blade works', 'fate ubw', 'أنليميتد بليد وركس'],
    seasons: [
      { title: 'فيت/ستاي نايت: بلا حدود للشفرات (الشطر الأول)', episodes: 12, year: 2014, airingStatus: 'FINISHED' },
      { title: 'فيت/ستاي نايت: بلا حدود للشفرات (الشطر الثاني)', episodes: 13, year: 2015, airingStatus: 'FINISHED' },
    ],
  },

  // 24. 86 Eighty-Six - الإجمالي 23
  {
    matchKeys: ['86', 'eighty-six', 'eighty six'],
    seasons: [
      { title: '86: المنطقة المحظورة وفيلق السبيريد', episodes: 11, year: 2021, airingStatus: 'FINISHED' },
      { title: '86: فيلق غياد والمواجهة الكبرى مع المورفو', episodes: 12, year: 2021, airingStatus: 'FINISHED' },
    ],
  },

  // 25. بلو لوك (Blue Lock) - الإجمالي 38
  {
    matchKeys: ['blue lock', 'بلو لوك'],
    seasons: [
      { title: 'بلو لوك: مرحلة التصفية وصناعة المهاجم الأناني الأوحد', episodes: 24, year: 2022, airingStatus: 'FINISHED' },
      { title: 'بلو لوك: معركة منتخب اليابان للشباب U-20', episodes: 14, year: 2024, airingStatus: 'RELEASING' },
    ],
  },

  // 26. طوكيو ريفينجرز (Tokyo Revengers) - الإجمالي 50
  {
    matchKeys: ['tokyo revengers', 'طوكيو ريفينجرز'],
    seasons: [
      { title: 'طوكيو ريفينجرز: قفزة الزمن وإنقاذ هيناتا وعصابة تومان', episodes: 24, year: 2021, airingStatus: 'FINISHED' },
      { title: 'طوكيو ريفينجرز: صراع المواجهة المقدسة (Christmas Showdown)', episodes: 13, year: 2023, airingStatus: 'FINISHED' },
      { title: 'طوكيو ريفينجرز: حرب تينجيكو ومصير إيزانا (Tenjiku Arc)', episodes: 13, year: 2023, airingStatus: 'FINISHED' },
    ],
  },

  // 27. الخيميائي الفولاذي (Fullmetal Alchemist)
  {
    matchKeys: ['fullmetal alchemist: brotherhood', 'fmab', 'الخيميائي الفولاذي'],
    seasons: [
      { title: 'الخيميائي الفولاذي: فل ميتال ألكمست - الأخوة (السلسلة الكاملة)', episodes: 64, year: 2009, airingStatus: 'FINISHED' },
    ],
  },

  // 28. ديث نوت (Death Note)
  {
    matchKeys: ['death note', 'مذكرة الموت'],
    seasons: [
      { title: 'مذكرة الموت: صراع لايت وإل وحرب العدالة (السلسلة الكاملة)', episodes: 37, year: 2006, airingStatus: 'FINISHED' },
    ],
  },

  // 29. ستينز؛غيت (Steins;Gate) - الإجمالي 47
  {
    matchKeys: ['steins;gate', 'steins gate', 'ستينز غيت', 'ستينز؛غيت'],
    seasons: [
      { title: 'ستينز؛غيت: خط العالم ألفا ومعضلة آلة الزمن الأصلية', episodes: 24, year: 2011, airingStatus: 'FINISHED' },
      { title: 'ستينز؛غيت صفر: خط العالم بيتا ويأس أوكابي (Steins;Gate 0)', episodes: 23, year: 2018, airingStatus: 'FINISHED' },
    ],
  },

  // 30. كود غياس (Code Geass) - الإجمالي 50
  {
    matchKeys: ['code geass', 'كود غياس'],
    seasons: [
      { title: 'كود غياس: لولوش المتمرد وانطلاق فرسان السواد (R1)', episodes: 25, year: 2006, airingStatus: 'FINISHED' },
      { title: 'كود غياس: تمرد لولوش والقداس الأخير ريكويم (R2)', episodes: 25, year: 2008, airingStatus: 'FINISHED' },
    ],
  },

  // 31. هانتر إكس هانتر (Hunter x Hunter) - 148
  {
    matchKeys: ['hunter x hunter', 'hunterxhunter', 'القناص', 'هنتر'],
    seasons: [
      { title: 'القناص: امتحان الصيادين وبرج القوة ومدينة يوركشين', episodes: 58, year: 2011, airingStatus: 'FINISHED' },
      { title: 'القناص: جزيرة الطمع (Greed Island)', episodes: 17, year: 2012, airingStatus: 'FINISHED' },
      { title: 'القناص: ملحمة نمل الكيميرا وصراع الملك (Chimera Ant)', episodes: 61, year: 2013, airingStatus: 'FINISHED' },
      { title: 'القناص: انتخابات الرئيس الثالث عشر والوصية الختامية', episodes: 12, year: 2014, airingStatus: 'FINISHED' },
    ],
  },

  // 32. فريرين (Frieren: Beyond Journey's End)
  {
    matchKeys: ['frieren', 'sousou no frieren', 'فريرين'],
    seasons: [
      { title: 'فريرين: ما بعد نهاية الرحلة واختبار سحر الدرجة الأولى', episodes: 28, year: 2023, airingStatus: 'FINISHED' },
    ],
  },

  // 33. فرسان البروج (Bleach / D.Gray-man / Soul Eater / Inuyasha)
  {
    matchKeys: ['inuyasha', 'إينوياشا'],
    seasons: [
      { title: 'إينوياشا: السلسلة الأصلية وجمع شظايا الشيكون نو تاما', episodes: 167, year: 2000, airingStatus: 'FINISHED' },
      { title: 'إينوياشا: الفصل الختامي (The Final Act)', episodes: 26, year: 2009, airingStatus: 'FINISHED' },
    ],
  },

  // 34. غولدن كاموي (Golden Kamuy) - الإجمالي 49
  {
    matchKeys: ['golden kamuy', 'غولدن كاموي'],
    seasons: [
      { title: 'غولدن كاموي: البحث عن ذهب الأينو وسجناء أباشيري', episodes: 12, year: 2018, airingStatus: 'FINISHED' },
      { title: 'غولدن كاموي: معركة سجن أباشيري وسر الوشوم', episodes: 12, year: 2018, airingStatus: 'FINISHED' },
      { title: 'غولدن كاموي: رحلة كارفوتو والهروب المتجمد', episodes: 12, year: 2020, airingStatus: 'FINISHED' },
      { title: 'غولدن كاموي: الصراع النهائي في هوسين وباتوكو', episodes: 13, year: 2022, airingStatus: 'FINISHED' },
    ],
  },

  // 35. سلة كوروكو (Kuroko no Basket) - الإجمالي 75
  {
    matchKeys: ['kuroko no basket', 'kuroko', 'كوروكو نو باسكت', 'سلة كوروكو'],
    seasons: [
      { title: 'سلة كوروكو: انطلاق سيرين وتحدي جيل المعجزات', episodes: 25, year: 2012, airingStatus: 'FINISHED' },
      { title: 'سلة كوروكو: تصفيات كأس الشتاء ومواجهة تومين', episodes: 25, year: 2013, airingStatus: 'FINISHED' },
      { title: 'سلة كوروكو: نهائي كأس الشتاء والمواجهة ضد أكاشي وراكوزان', episodes: 25, year: 2015, airingStatus: 'FINISHED' },
    ],
  },

  // 36. فيري تيل (Fairy Tail)
  {
    matchKeys: ['fairy tail', 'فيري تيل'],
    seasons: [
      { title: 'فيري تيل: تأسيس النقابة وألعاب السحر الكبرى', episodes: 175, year: 2009, airingStatus: 'FINISHED' },
      { title: 'فيري تيل: أزمة التنانين وباب إكليبس وتارغاروس', episodes: 102, year: 2014, airingStatus: 'FINISHED' },
      { title: 'فيري تيل: الموسم الختامي وحرب إمبراطورية ألفاريز', episodes: 51, year: 2018, airingStatus: 'FINISHED' },
      { title: 'فيري تيل: مهمة الـ 100 عام (100 Years Quest)', episodes: 25, year: 2024, airingStatus: 'RELEASING' },
    ],
  },

  // 37. ساينس فيل (Science Fell in Love) - الإجمالي 24
  {
    matchKeys: ['science fell in love', 'rikei ga koi', 'العلم وقع في الحب'],
    seasons: [
      { title: 'العلم وقع في الحب: إثبات الحب بالتجارب والمعادلات', episodes: 12, year: 2020, airingStatus: 'FINISHED' },
      { title: 'العلم وقع في الحب: إثبات الحب 2 (r=1-sinθ)', episodes: 12, year: 2022, airingStatus: 'FINISHED' },
    ],
  },

  // 38. أزمة واتاري-كون (Watari-kun's Is about to Collapse) - الإجمالي 26
  {
    matchKeys: ["watari-kun's is about to collapse", 'watari-kun', 'أزمة واتاري-كون', 'واتاري كون'],
    seasons: [
      { title: 'أزمة واتاري-كون: عودة صديقة الطفولة وتداعي الهدوء', episodes: 13, year: 2025, airingStatus: 'FINISHED' },
      { title: 'أزمة واتاري-كون: انكشاف الأسرار وتشابك القلوب', episodes: 13, year: 2026, airingStatus: 'FINISHED' },
    ],
  },

  // 39. شانغريلا فرونتير (Shangri-La Frontier) - الإجمالي 50
  {
    matchKeys: ['shangri-la frontier', 'shangrila frontier', 'شانغريلا فرونتير'],
    seasons: [
      { title: 'شانغريلا فرونتير: صياد ألعاب القمامة يتحدى قمة الواقع الافتراضي', episodes: 25, year: 2023, airingStatus: 'FINISHED' },
      { title: 'شانغريلا فرونتير: صراع الوحوش الفريدة والموسم الثاني', episodes: 25, year: 2024, airingStatus: 'RELEASING' },
    ],
  },

  // 40. كايجو رقم 8 (Kaiju No. 8)
  {
    matchKeys: ['kaiju no. 8', 'kaiju no 8', 'كايجو رقم 8', 'كايجو'],
    seasons: [
      { title: 'كايجو رقم 8: فيلق الدفاع ضد الوحوش العملاقة', episodes: 12, year: 2024, airingStatus: 'FINISHED' },
      { title: 'كايجو رقم 8: صراع الوحوش المتطورة (الموسم الثاني)', episodes: 12, year: 2025, airingStatus: 'NOT_YET_RELEASED' },
    ],
  },

  // 41. ويند بريكر (Wind Breaker)
  {
    matchKeys: ['wind breaker', 'ويند بريكر'],
    seasons: [
      { title: 'ويند بريكر: حماة حي ماكوتشي وفورين هاي', episodes: 13, year: 2024, airingStatus: 'FINISHED' },
      { title: 'ويند بريكر: تحدي العصابات وتكاتف الأصدقاء (الموسم الثاني)', episodes: 13, year: 2025, airingStatus: 'NOT_YET_RELEASED' },
    ],
  },

  // 42. ديليشوس إن دانجون (Dungeon Meshi / Delicious in Dungeon)
  {
    matchKeys: ['delicious in dungeon', 'dungeon meshi', 'دانجون ميشي', 'ديليشوس إن دانجون'],
    seasons: [
      { title: 'ديليشوس إن دانجون: طهي وحوش المتاهة وإنقاذ فالين', episodes: 24, year: 2024, airingStatus: 'FINISHED' },
      { title: 'ديليشوس إن دانجون: أسرار المتاهة الكبرى (الموسم الثاني)', episodes: 24, year: 2026, airingStatus: 'NOT_YET_RELEASED' },
    ],
  },
];

function cleanKey(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * البحث عن توزيع المواسم المعتمد لعمل معين بالاسم العربي أو الإنجليزي
 */
export function findKnownSeasonBreakdown(item: {
  id?: number;
  name?: string;
  nameEn?: string;
}): KnownSeasonDef[] | null {
  const n1 = cleanKey(item.nameEn || '');
  const n2 = cleanKey(item.name || '');

  for (const entry of KNOWN_SEASON_BREAKDOWNS) {
    const matches = entry.matchKeys.some(k => {
      const ck = cleanKey(k);
      return (
        (n1 && (n1 === ck || (ck.length >= 3 && n1.includes(ck)) || (n1.length >= 3 && ck.includes(n1)))) ||
        (n2 && (n2 === ck || (ck.length >= 3 && n2.includes(ck)) || (n2.length >= 3 && ck.includes(n2))))
      );
    });
    if (matches) {
      return entry.seasons;
    }
  }

  return null;
}

/**
 * استنتاج رقم الموسم (1-based) من عنوان الموسم بمطابقته مع التعريفات المعتمدة
 */
export function findKnownSeasonNumberForTitle(
  title: string | null | undefined,
  knownDefs?: KnownSeasonDef[] | null
): number | null {
  if (!title) return null;
  const cleanT = cleanKey(title);
  if (!cleanT) return null;

  if (knownDefs && knownDefs.length > 0) {
    for (let idx = 0; idx < knownDefs.length; idx++) {
      const def = knownDefs[idx];
      const cleanDef = cleanKey(def.title);
      if (
        cleanT === cleanDef ||
        (cleanT.length >= 4 && cleanDef.includes(cleanT)) ||
        (cleanDef.length >= 4 && cleanT.includes(cleanDef))
      ) {
        return idx + 1;
      }
    }
  }

  // البحث العام عبر كافة قواعد البيانات عند عدم توفر تعريف محدد مسبقاً
  for (const entry of KNOWN_SEASON_BREAKDOWNS) {
    for (let idx = 0; idx < entry.seasons.length; idx++) {
      const def = entry.seasons[idx];
      const cleanDef = cleanKey(def.title);
      if (cleanT === cleanDef || (cleanT.length >= 8 && cleanDef.includes(cleanT))) {
        return idx + 1;
      }
    }
  }

  return null;
}

/**
 * تحويل التعريف المعتمد إلى كائنات AnimeSeason جاهزة مع توزيع المشاهدة بدقة
 */
export function buildKnownAnimeSeasons(
  item: { id: number; status: string; watchedEps?: number; episodes?: number },
  defs: KnownSeasonDef[]
): AnimeSeason[] {
  let remainingWatched =
    item.status === 'done'
      ? defs.reduce((acc, s) => acc + s.episodes, 0)
      : Math.max(0, item.watchedEps || 0);

  return defs.map((def, idx) => {
    const epCount = def.episodes;
    let sWatched = 0;
    if (item.status === 'done') {
      sWatched = epCount;
    } else if (remainingWatched > 0) {
      sWatched = Math.min(epCount, remainingWatched);
      remainingWatched -= sWatched;
    }

    return {
      id: `season_${item.id}_${idx + 1}`,
      title: def.title,
      episodes: epCount,
      watchedEps: sWatched,
      airingStatus: def.airingStatus || 'FINISHED',
      year: def.year || null,
      format: def.format || 'TV',
    };
  });
}
