import { AnimeItem } from '../types';

export interface PreWatchMetadata {
  demographic: string;
  subGenres: string[];
  toneAndVibe: string;
  pacingAdvisory: string;
  predictedMatch: number; // e.g., 94 for 94%
  globalRating: number;   // e.g., 8.6
}

// Verified Global Database Scores (MyAnimeList / AniList / IMDb)
const VERIFIED_GLOBAL_SCORES: Record<string, number> = {
  'hokuto no ken': 7.9,
  'dragon ball z': 8.2,
  'noble fighter': 7.4,
  'thunder': 7.5,
  'earth hawks': 7.5,
  'naruto': 8.0,
  'bleach': 7.9,
  'one piece': 8.7,
  'hunter x hunter': 9.0,
  'captain tsubasa': 7.4,
  'slam dunk': 8.5,
  'detective conan': 8.2,
  'attack on titan': 9.1,
  'death note': 8.6,
  'fullmetal alchemist: brotherhood': 9.1,
  '86 eighty-six': 8.3,
  'violet evergarden': 8.7,
  'vivy': 8.4,
  'fate zero': 8.3,
  'chainsaw man': 8.4,
  'black clover': 7.9,
  'solo leveling': 8.3,
  'jujutsu kaisen': 8.6,
  'demon slayer': 8.5,
  'kaiju no. 8': 8.0,
  'sakamoto days': 8.1,
  "hell's paradise": 8.1,
  'ninja kamui': 7.6,
  'one punch man': 8.5,
  'mob psycho 100': 8.5,
  'horimiya': 8.2,
  'my teen romantic comedy snafu': 8.0,
  "shikimori's not just a cutie": 7.0,
  'alya sometimes hides her feelings': 7.8,
  'spy x family': 8.5,
  'you and i are polar opposites': 7.8,
  'sono bisque doll': 8.2,
  'kaguya-sama': 8.7,
  'bunny girl senpai': 8.2,
  '7th time loop': 7.7,
  'raeliana': 7.7,
  'tamon-kun ima goro dotchi': 7.4,
  'moonlit dusk': 7.5,
  "takopi's original sin": 8.2,
  'kusuriya no hitorigoto': 8.8,
  'monogatari series': 8.3,
  'boruto': 6.0,
  'frieren': 9.3,
  'classroom of the elite': 7.9,
  'hajime no ippo': 8.8,
  'cyberpunk edgerunners': 8.6,
  'ao no hako': 8.3,
  'vinland saga': 8.8,
  'daemons of the shadow realm': 7.8,
  'gachiakuta': 7.9,
  'chrono crusade': 7.6,
  'mf ghost': 7.5,
  'witch hat atelier': 8.5,
  'lord of mysteries': 8.7,
  'dan da dan': 8.4,
  'wind breaker': 7.9,
  'medaka kuroiwa is impervious to my charms': 7.4,
  'chihayafuru': 8.2,
  'i made friends with the second prettiest girl in my class': 7.6,
  "i'm getting married to a girl i hate in my class": 7.2,
  'days with my stepsister': 7.8,
  "watari-kun's is about to collapse": 7.3,
  'hokkaido gals are super adorable!': 7.3,
  'tying the knot with an amagami sister': 7.5,
  'kill la kill': 8.0,
  'after-school hanako-kun': 7.4,
  'engage kiss': 7.2,
  "my stepmom's daughter is my ex": 7.0,
  'the journey': 7.5,
  'tokyo revengers': 7.9,
  'the angel next door spoils me rotten': 7.9,
  'my hero academia': 8.0,
  'digimon beatbreak': 7.3,
  'dr. stone': 8.2,
  "jojo's bizarre adventure": 8.5,
  'tomodachi game': 7.7,
  'asteroid in love': 7.2,
  'my love story with yamada-kun at lv999': 7.9,
  'oshi no ko': 8.7,
  'osamake': 6.7,
  'our dating story': 7.1,
  'rent-a-girlfriend': 7.0,
  're:zero': 8.2,
  'a sign of affection': 8.1,
  'more than a married couple, but not lovers.': 7.6,
  'marriagetoxin': 7.8,
  'code geass': 8.7,
  'smoking behind the supermarket with you': 8.2,
  'kurayukaba & kuramerukagari': 7.3,
  'the reflection': 6.8,
  'time of eve': 8.0,
  "gals can't be kind to otaku!?": 7.5,
  'i want to end this love game': 7.8,
  'tsuredure children': 7.6,
  'yakuza fiancé': 7.5,
  'holmes of kyoto': 7.1,
  'ace attorney': 7.4,
  'agents of the four seasons': 7.8,
  'klutzy class monitor': 7.2,
  'josee, the tiger and the fish': 8.4,
  'go for it, nakamura-kun!!': 7.3,
  'tune in to the midnight heart': 7.7,
  'always a catch!': 7.2,
  'golden kamuy': 8.3,
  'goodbye, lara': 7.2,
  "the ogre's bride": 7.4,
  'mechanical marie': 7.5,
  'the foolish angel dances with the devil': 7.3,
  'saga of tanya the evil': 7.9,
  'black torch': 7.5,
  "you can't be in a rom-com with your childhood friends!": 7.4,
  'rich girl caretaker': 7.1,
  'trigun': 8.2,
  'the elusive samurai': 7.9,
  'kaiju girl caramelise': 7.6,
  'convenience store boy friends': 6.9,
  'science fell in love, so i tried to prove it': 7.5,
  'even a replica can fall in love': 7.7,
  'tomb raider king': 7.8,
  'you are ms. servant.': 7.2,
  'pseudo harem': 8.1,
  'makeine: too many losing heroines!': 8.2,
  'a galaxy next door': 7.3,
  'kamisama hajimemashita': 8.3,
  'karakuri circus': 7.7,
  'kimi ni todoke': 8.0,
  'monster': 8.9,
  'steins;gate': 9.1,
  'gintama': 9.0
};

// Helper to determine or estimate accurate metadata for un-watched / plan-to-watch anime
export function getAnimeMetadata(anime: AnimeItem): PreWatchMetadata {
  const nameEnLower = (anime.nameEn || '').toLowerCase().trim();
  const nameArLower = (anime.name || '').toLowerCase().trim();
  const category = anime.category || 'misc';

  // 1. Resolve Verified Global Score from database map
  let verifiedGlobal = anime.globalRating || null;
  if (!verifiedGlobal) {
    for (const [key, score] of Object.entries(VERIFIED_GLOBAL_SCORES)) {
      // حماية: الاسم الفارغ كان يطابق أول مفتاح دائماً
      if (
        (nameEnLower && (nameEnLower.includes(key) || (nameEnLower.length >= 4 && key.includes(nameEnLower)))) ||
        (nameArLower && nameArLower.includes(key))
      ) {
        verifiedGlobal = score;
        break;
      }
    }
  }

  if (!verifiedGlobal) {
    verifiedGlobal = (
      category === 'heavy' ? 8.4 :
      category === 'psychological' ? 8.2 :
      category === 'action' ? 8.0 :
      category === 'romance' ? 7.8 :
      category === 'classic' ? 8.2 : 7.6
    );
  }

  // Specific high-profile database overrides
  if (nameEnLower.includes('vinland') || nameArLower.includes('فينلاند')) {
    return {
      demographic: 'سينين (Seinen)',
      subGenres: ['تاريخي', 'ملاحم وحروب', 'دراما وفلسفة', 'مغامرات'],
      toneAndVibe: 'سوداوي، فلسفي، واقعي وملحمي',
      pacingAdvisory: 'رتم تصاعدي مدروس وبناء شخصيات عميق',
      predictedMatch: 97,
      globalRating: 8.8,
    };
  }

  if (nameEnLower.includes('cyberpunk') || nameEnLower.includes('edgerunners') || nameArLower.includes('سايبربانك')) {
    return {
      demographic: 'سينين (Seinen / Cyberpunk)',
      subGenres: ['سايبربانك', 'خيال علمي مظلم', 'أكشن دموي', 'مأساة'],
      toneAndVibe: 'سوداوي، فوضوي، حماسي وسريع الوتيرة',
      pacingAdvisory: 'رتم سريع جداً وخاطف للأنفاس (10 حلقات مكثفة)',
      predictedMatch: 95,
      globalRating: 8.6,
    };
  }

  if (nameEnLower.includes('hajime no ippo') || nameEnLower.includes('ippo') || nameArLower.includes('إيبو')) {
    return {
      demographic: 'شونين (Shonen)',
      subGenres: ['رياضة وملاكمة', 'كوميديا حركية', 'إصرار وكفاح'],
      toneAndVibe: 'حماسي ملحمي، ملهم، دافئ ومضحك',
      pacingAdvisory: 'رتم متوازن مع قتالات استراتيجية وتصاعد حماسي',
      predictedMatch: 94,
      globalRating: 8.8,
    };
  }

  if (nameEnLower.includes('wind breaker') || nameArLower.includes('ويند بريكر')) {
    return {
      demographic: 'شونين (Shonen)',
      subGenres: ['قتال شوارع', 'عصابات شريفة', 'مدرسي', 'أكشن'],
      toneAndVibe: 'حماسي ونابض بالطاقة، ولاء وصداقة',
      pacingAdvisory: 'رتم سريع مع معارك فردية وجماعية مستمرة',
      predictedMatch: 91,
      globalRating: 7.9,
    };
  }

  if (nameEnLower.includes('pseudo harem') || nameArLower.includes('حريم مصطنع')) {
    return {
      demographic: 'شونين (Shonen / Romance)',
      subGenres: ['كوميديا رومانسية', 'مسرح وتمثيل', 'مدرسي', 'شريحة من الحياة'],
      toneAndVibe: 'دافئ، لطيف، خفيف ومرح',
      pacingAdvisory: 'رتم خفيف وناعم مناسب للاسترخاء',
      predictedMatch: 88,
      globalRating: 8.1,
    };
  }

  if (nameEnLower.includes('makeine') || nameEnLower.includes('losing heroines') || nameArLower.includes('ماكيني')) {
    return {
      demographic: 'شونين (Light Novel / Romance)',
      subGenres: ['كوميديا رومانسية', 'شريحة من الحياة', 'نادي الأدب', 'إنتاج فائق'],
      toneAndVibe: 'منعش، ذكي، كوميدي ودافئ',
      pacingAdvisory: 'رتم مدروس وممتع مع حوارات فائقة الإتقان',
      predictedMatch: 92,
      globalRating: 8.2,
    };
  }

  if (nameEnLower.includes('galaxy next door') || nameArLower.includes('مجرة في الجوار')) {
    return {
      demographic: 'سينين (Seinen / Romance)',
      subGenres: ['رومانسي هادئ', 'مانجاكا وعائلة', 'خيال خفيف', 'شريحة من الحياة'],
      toneAndVibe: 'دافئ ومريح للأعصاب، خالي من الدراما المزعجة',
      pacingAdvisory: 'رتم هادئ وشفائي (Iyashikei)',
      predictedMatch: 86,
      globalRating: 7.3,
    };
  }

  if (nameEnLower.includes('kimi ni todoke') || nameArLower.includes('الوصول إليك') || nameArLower.includes('كيمي ني تودوكي')) {
    return {
      demographic: 'شوجو كلاسيكي (Shojo Masterpiece)',
      subGenres: ['رومانسية مدرسية', 'شريحة من الحياة', 'تطور شخصيات وبناء صداقات', 'نقاء وبراءة'],
      toneAndVibe: 'نقي، دافئ جداً، عاطفي ومؤثر',
      pacingAdvisory: 'رتم متأنٍ وجميل يركز على المشاعر والتواصل الإنساني الصادق',
      predictedMatch: 95,
      globalRating: 8.0,
    };
  }

  if (nameEnLower.includes('cuckoo') || nameEnLower.includes('kakkou') || nameArLower.includes('الوقواق')) {
    return {
      demographic: 'شونين (Weekly Shonen Magazine / Romance)',
      subGenres: ['كوميديا رومانسية (Rom-Com)', 'تبديل عند الولادة', 'خطوبة مدبرة', 'حياة مدرسية ممتعة'],
      toneAndVibe: 'مرح، ديناميكي، خفيف الظل وعفوي',
      pacingAdvisory: 'رتم سريع وحيوي مليء بالمواقف الطريفة وسوء الفهم الكوميدي',
      predictedMatch: 88,
      globalRating: 7.1,
    };
  }

  if (nameEnLower.includes('your name') || nameEnLower.includes('kimi no na wa') || nameArLower.includes('اسمك') || nameArLower.includes('يور نيم') || nameArLower.includes('يورنيم')) {
    return {
      demographic: 'تحفة سينمائية (Makoto Shinkai Masterpiece)',
      subGenres: ['رومانسية خارقة للطبيعة', 'دراما زمنية ومكانية', 'تبادل أجساد', 'إخراج وموسيقى أسطورية (RADWIMPS)'],
      toneAndVibe: 'مؤثر عاطفياً، ملحمي، ساحر بصرياً ومحرك للمشاعر',
      pacingAdvisory: 'فيلم سينمائي متكامل الإيقاع يشد الأنفاس حتى المشهد الأخير',
      predictedMatch: 98,
      globalRating: 8.8,
    };
  }

  if (nameEnLower.includes('jojo') || nameArLower.includes('جوجو')) {
    return {
      demographic: 'سينين (Ultra Jump)',
      subGenres: ['قوى خارقة (ستاند)', 'جريمة وعصابات', 'غموض ومغامرات غريبة'],
      toneAndVibe: 'غرائبي، حماسي وذكي، استراتيجي',
      pacingAdvisory: 'رتم مشوق مليء بالمفاجآت والتكتيكات العبقرية',
      predictedMatch: 96,
      globalRating: 8.5,
    };
  }

  if (nameEnLower.includes('code geass') || nameArLower.includes('كود غياس')) {
    return {
      demographic: 'سينين / شونين ناضج',
      subGenres: ['ميكا وحرب عسكرية', 'صراع عقول وسياسة', 'قوى خارقة', 'مأساة'],
      toneAndVibe: 'ملحمي، عبقري، حابس للأنفاس ومعقد',
      pacingAdvisory: 'رتم سريع جداً مليء بالمكائد والتحولات الدرامية الصادمة',
      predictedMatch: 98,
      globalRating: 8.7,
    };
  }

  if (nameEnLower.includes('lord of mysteries') || nameArLower.includes('لورد الغموض')) {
    return {
      demographic: 'سينين (Dark Fantasy)',
      subGenres: ['غموض فيكتوري', 'تنجيم ورعب كوني', 'صراع آلهة', 'جرعات سحرية'],
      toneAndVibe: 'سوداوي، معقد، غامض ومبهر',
      pacingAdvisory: 'رتم تصاعدي عميق وبناء عالم أسطوري استثنائي',
      predictedMatch: 96,
      globalRating: 8.7,
    };
  }

  if (nameEnLower.includes('witch hat') || nameArLower.includes('مرسم قبعة الساحرة')) {
    return {
      demographic: 'سينين (Seinen Fantasy)',
      subGenres: ['سحر أصيل', 'مغامرات خيالية', 'أسرار مظلمة', 'فن بصري مذهل'],
      toneAndVibe: 'ساحر، دافئ يخفي أسراراً مرعبة، فني',
      pacingAdvisory: 'رتم استكشافي مشوق مع حبكات سحرية متقنة',
      predictedMatch: 95,
      globalRating: 8.5,
    };
  }

  if (nameEnLower.includes('monster') || nameArLower.includes('مونستر')) {
    return {
      demographic: 'سينين (Seinen)',
      subGenres: ['إثارة نفسية', 'تحقيق وجريمة', 'دراما إنسانية وفلسفة الشر'],
      toneAndVibe: 'سوداوي، واقعي، معقد وبارد',
      pacingAdvisory: 'رتم بطيء تصاعدي فائق الإحكام والتشويق',
      predictedMatch: 98,
      globalRating: 8.9,
    };
  }

  if (nameEnLower.includes('steins;gate') || nameEnLower.includes('steins gate') || nameArLower.includes('شتاينز غيت')) {
    return {
      demographic: 'سينين (Seinen)',
      subGenres: ['سفر عبر الزمن', 'خيال علمي', 'إثارة نفسية ومؤامرات'],
      toneAndVibe: 'يبدأ خفيفاً ثم ينقلب إلى توتر وحرق أعصاب فائق التعقيد',
      pacingAdvisory: 'نصف أول استكشافي ونصف ثانٍ سريع ومحتبس الأنفاس',
      predictedMatch: 98,
      globalRating: 9.1,
    };
  }

  // Generic category defaults
  let demographic = 'شونين (Shonen)';
  let subGenres: string[] = ['مغامرات', 'أكشن'];
  let toneAndVibe = 'حماسي، مشوق';
  let pacingAdvisory = 'رتم متوازن وممتع';
  let predictedMatch = 90;

  if (category === 'heavy') {
    demographic = 'سينين / شونين ناضج';
    subGenres = ['دراما ملحمية', 'حروب وسياسة', 'صراع نفسي', 'أكشن استراتيجي'];
    toneAndVibe = 'سوداوي، ملحمي، معقد وفلسفي';
    pacingAdvisory = 'رتم تصاعدي مشحون بالتوتر والمفاجآت';
    predictedMatch = 96;
  } else if (category === 'psychological') {
    demographic = 'سينين (Seinen)';
    subGenres = ['غموض نفسي', 'صراع عقول', 'إثارة وتشويق', 'جريمة'];
    toneAndVibe = 'معقد، توتر نفسي، حرق أعصاب، بارد وذكي';
    pacingAdvisory = 'رتم يعتمد على الحوارات الاستراتيجية والتكتيك';
    predictedMatch = 94;
  } else if (category === 'romance') {
    demographic = 'شونين / شوجو / سينين';
    subGenres = ['كوميديا رومانسية', 'دراما عاطفية', 'شريحة من الحياة', 'تطور شخصيات'];
    toneAndVibe = 'دافئ، مشاعر عميقة، لطيف ومريح';
    pacingAdvisory = 'رتم ناعم يركز على بناء وتطور العلاقة';
    predictedMatch = 91;
  } else if (category === 'action') {
    demographic = 'شونين (Shonen)';
    subGenres = ['قتالات خارقة', 'سحر وفنون قتالية', 'مغامرات وبطولة'];
    toneAndVibe = 'حماسي ملحمي، طاقة عالية، إثارة مستمرة';
    pacingAdvisory = 'رتم سريع مليء بالمواجهات الحركية الفائقة';
    predictedMatch = 93;
  } else if (category === 'classic') {
    demographic = 'كلاسيكي عريق';
    subGenres = ['مغامرات أسطورية', 'نوستالجيا', 'تاريخي', 'قتال بطولي'];
    toneAndVibe = 'ملحمي، أصيل، حماسي ودافئ';
    pacingAdvisory = 'رتم ملحمي يمتد عبر أركات زمنية كبرى';
    predictedMatch = 92;
  }

  return {
    demographic,
    subGenres,
    toneAndVibe,
    pacingAdvisory,
    predictedMatch,
    globalRating: verifiedGlobal,
  };
}
