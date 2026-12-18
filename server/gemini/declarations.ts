/** تعريفات الدوال (Function Calling) التي يستطيع Gemini طلبها من الواجهة */
import { FunctionDeclaration, Type } from '@google/genai';

export const addAnimeDeclaration: FunctionDeclaration = {
  name: 'add_anime',
  description: 'إضافة أنمي جديد إلى قائمة المستخدم عند طلب المستخدم إضافة عمل معين.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      rawTitle: {
        type: Type.STRING,
        description: 'اسم الأنمي المطلوب إضافته بالعربية أو الإنجليزية',
      },
      status: {
        type: Type.STRING,
        description: 'حالة المتابعة: watching (يتابع حالياً), done (مكتمل), watchlater (المشاهدة لاحقاً)',
      },
      category: {
        type: Type.STRING,
        description: 'تصنيف الأنمي الأنسب: action, romance, heavy, classic, psychological, watchlater, misc, secret',
      },
    },
    required: ['rawTitle'],
  },
};

export const addMultipleAnimeDeclaration: FunctionDeclaration = {
  name: 'add_multiple_anime',
  description: 'إضافة عدة أعمال أنمي معاً دفعة واحدة إلى قائمة المستخدم، مع تحليل وتحديد تصنيف كل أنمي وتفاصيله ووضعه في المشاهدة لاحقاً (watchlater) أو الحالة المطلوبة.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      items: {
        type: Type.ARRAY,
        description: 'قائمة الأنميات المطلوب إضافتها دفعة واحدة',
        items: {
          type: Type.OBJECT,
          properties: {
            rawTitle: {
              type: Type.STRING,
              description: 'اسم الأنمي بالعربية أو الإنجليزية أو اليابانية الروماجي',
            },
            status: {
              type: Type.STRING,
              description: 'حالة المتابعة (مثل: watchlater للمشاهدة لاحقاً أو watching أو done)',
            },
            category: {
              type: Type.STRING,
              description: 'التصنيف الأنسب للأنمي بناءً على نوعه: action, romance, heavy, classic, psychological, watchlater, misc, secret',
            },
          },
          required: ['rawTitle'],
        },
      },
    },
    required: ['items'],
  },
};

export const updateProgressDeclaration: FunctionDeclaration = {
  name: 'update_progress',
  description: 'تحديث عدد الحلقات المشاهدة أو تغيير حالة أنمي موجود في قائمة المستخدم.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      titleQuery: {
        type: Type.STRING,
        description: 'اسم الأنمي المراد تحديثه من القائمة الحالية',
      },
      episodeNum: {
        type: Type.NUMBER,
        description: 'رقم الحلقة الجديدة التي وصل إليها المستخدم',
      },
      newStatus: {
        type: Type.STRING,
        description: 'الحالة الجديدة إن وجدت: watching, done, watchlater',
      },
    },
    required: ['titleQuery'],
  },
};

export const moveCategoryDeclaration: FunctionDeclaration = {
  name: 'move_category',
  description: 'نقل أو تصنيف أنمي موجود أو جديد إلى القائمة/التصنيف المناسب (مثل: action, romance, heavy, classic, psychological, watchlater, misc, secret).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      titleQuery: {
        type: Type.STRING,
        description: 'اسم الأنمي المراد تصنيفه أو نقله',
      },
      targetCategory: {
        type: Type.STRING,
        description: 'اسم القائمة أو التصنيف المستهدف: action (أكشن), romance (رومانسي), heavy (عمالقة/دراما), classic (كلاسيكيات), psychological (غموض/نفسي/رعب), watchlater (المشاهدة لاحقاً), misc (متنوع), secret (طي الكتمان)',
      },
    },
    required: ['titleQuery', 'targetCategory'],
  },
};

export const exportDataDeclaration: FunctionDeclaration = {
  name: 'export_data',
  description: 'تصدير وتحميل السجل الشامل كملف HTML مستقل يعمل بدون إنترنت (Offline).',
  parameters: {
    type: Type.OBJECT,
    properties: {
      reason: {
        type: Type.STRING,
        description: 'سبب أو تفاصيل طلب التصدير',
      },
    },
  },
};

export const deleteAnimeDeclaration: FunctionDeclaration = {
  name: 'delete_anime',
  description: 'حذف وإزالة أنمي معين من قائمة المشاهدة لاحقاً أو من أي تصنيف في السجل.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      titleQuery: {
        type: Type.STRING,
        description: 'اسم الأنمي المراد حذفه من القائمة (بالعربية أو الإنجليزية)',
      },
    },
    required: ['titleQuery'],
  },
};

export const ALL_DECLARATIONS: FunctionDeclaration[] = [
  addAnimeDeclaration,
  addMultipleAnimeDeclaration,
  updateProgressDeclaration,
  moveCategoryDeclaration,
  deleteAnimeDeclaration,
  exportDataDeclaration,
];
