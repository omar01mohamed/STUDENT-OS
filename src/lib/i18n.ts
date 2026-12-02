import type {
  BlockType,
  ExamType,
  FocusMode,
  GoalStatus,
  GoalTimeframe,
  Language,
  PlanningStyle,
  RecurrenceType,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  TaskSubmissionStatus,
  TaskWorkType,
  TimetableSessionType,
} from '../types';

export const copy = {
  en: {
    appName: 'MY DAY AI',
    tagline: 'Intelligent Personal Daily Planner',
    demoWorkspaceName: 'Demo Workspace',
    loadingApp: 'Loading MY DAY AI...',
    loadingWorkspace: 'Loading workspace...',
    unableLoadWorkspace: 'Unable to load workspace.',
    retry: 'Retry',
    signInGoogle: 'Sign in with Google',
    continueDemo: 'Continue in Demo Workspace',
    signOut: 'Sign Out',
    loadSampleDay: 'Load Sample Day',
    navGroups: {
      dailyHub: 'Daily Hub',
      academics: 'Academics',
      productivity: 'Productivity',
    },
    nav: {
      today: 'Today',
      courses: 'Courses',
      timetable: 'Timetable',
      tasks: 'Tasks',
      schedule: 'Planner',
      calendar: 'Calendar',
      habits: 'Habits',
      focus: 'Focus',
      goals: 'Goals',
      analytics: 'Review & Stats',
      settings: 'Settings',
    },
    aiConsentTitle: 'AI Assistant Privacy & Consent',
    aiConsentDesc:
      'Allow MY DAY AI to send your task titles, goals, and schedule windows to Gemini to generate schedules and smart priorities.',
    grantConsent: 'Enable AI Assistant',
    aiQuickAddPlaceholder:
      'Describe a task naturally (e.g., "Draft Q1 roadmap tomorrow at 10:00 for 60m high priority")',
    aiParseAndAdd: 'AI Smart Add',
    aiPrioritize: 'AI Prioritize',
    aiPlanDay: 'AI Plan My Day',
    applySchedule: 'Apply Schedule',
    addCourse: 'Add Course',
    addTimetableEntry: 'Add Class',
    addTask: 'Add Task',
    addBlock: 'Add Timeblock',
    addHabit: 'Add Habit',
    addGoal: 'Add Goal',
    saveReview: 'Save Daily Review',
    saveSettings: 'Save Settings',
    exportData: 'Export Data (JSON)',
    importData: 'Import Backup (JSON)',
    deleteAccount: 'Delete Account',
    savingSettings: 'Saving...',
    importConfirmTitle: 'Confirm Backup Import',
    importConfirmDesc:
      'Choose whether to merge this backup into your current workspace or replace all existing local data.',
    importReplace: 'Replace Existing Data',
    importMerge: 'Merge Into Workspace',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    save: 'Save',
    saved: 'Saved',
    unitMinutesShort: 'm',
    perWeekShort: '/wk',
    discardDraft: 'Discard Draft',
    undo: 'Undo',
    today: 'Today',
    archive: 'Archive',
    restore: 'Restore',
    activeHabits: 'Active Habits',
    archivedHabits: 'Archived',
    scheduleToday: 'Schedule Today',
    aiSourceGemini: 'Gemini AI',
    aiSourceLocal: 'Local Heuristic (Free)',
  },
  ar: {
    appName: 'MY DAY AI',
    tagline: 'مخطط يومي شخصي ذكي',
    demoWorkspaceName: 'مساحة العرض التجريبية',
    loadingApp: 'جاري تحميل MY DAY AI...',
    loadingWorkspace: 'جاري تحميل مساحة العمل...',
    unableLoadWorkspace: 'تعذر تحميل مساحة العمل.',
    retry: 'إعادة المحاولة',
    signInGoogle: 'تسجيل الدخول عبر Google',
    continueDemo: 'المتابعة في مساحة العرض التجريبية',
    signOut: 'تسجيل الخروج',
    loadSampleDay: 'تحميل يوم تجريبي',
    navGroups: {
      dailyHub: 'المركز اليومي',
      academics: 'المسار الأكاديمي',
      productivity: 'الإنتاجية',
    },
    nav: {
      today: 'اليوم',
      courses: 'المقررات',
      timetable: 'الجدول الدراسي',
      tasks: 'المهام',
      schedule: 'المخطط',
      calendar: 'التقويم',
      habits: 'العادات',
      focus: 'التركيز',
      goals: 'الأهداف',
      analytics: 'المراجعة والإحصاءات',
      settings: 'الإعدادات',
    },
    aiConsentTitle: 'خصوصية وموافقة المساعد الذكي',
    aiConsentDesc:
      'اسمح لـ MY DAY AI بإرسال عناوين مهامك وأهدافك وساعات العمل إلى Gemini لإنشاء الجداول وترتيب الأولويات.',
    grantConsent: 'تفعيل المساعد الذكي',
    aiQuickAddPlaceholder:
      'صف مهمة بشكل طبيعي (مثال: "إعداد خطة الربع الأول غداً الساعة 10:00 لمدة 60 دقيقة")',
    aiParseAndAdd: 'إضافة ذكية',
    aiPrioritize: 'ترتيب الأولويات بالذكاء',
    aiPlanDay: 'تخطيط يومي بالذكاء',
    applySchedule: 'تطبيق الجدول',
    addCourse: 'إضافة مقرر',
    addTimetableEntry: 'إضافة محاضرة / حصة',
    addTask: 'إضافة مهمة',
    addBlock: 'إضافة فترة زمنية',
    addHabit: 'إضافة عادة',
    addGoal: 'إضافة هدف',
    saveReview: 'حفظ المراجعة اليومية',
    saveSettings: 'حفظ الإعدادات',
    exportData: 'تصدير البيانات (JSON)',
    importData: 'استيراد نسخة احتياطية (JSON)',
    deleteAccount: 'حذف الحساب',
    savingSettings: 'جاري الحفظ...',
    importConfirmTitle: 'تأكيد استيراد النسخة الاحتياطية',
    importConfirmDesc:
      'اختر ما إذا كنت تريد دمج هذه النسخة مع مساحة عملك الحالية أو استبدال جميع البيانات المحلية.',
    importReplace: 'استبدال البيانات الحالية',
    importMerge: 'دمج مع المساحة الحالية',
    cancel: 'إلغاء',
    edit: 'تعديل',
    delete: 'حذف',
    save: 'حفظ',
    saved: 'تم الحفظ',
    unitMinutesShort: 'د',
    perWeekShort: '/أسبوع',
    discardDraft: 'تجاهل المسودة',
    undo: 'تراجع',
    today: 'اليوم',
    archive: 'أرشفة',
    restore: 'استعادة',
    activeHabits: 'العادات النشطة',
    archivedHabits: 'المؤرشفة',
    scheduleToday: 'جدولة اليوم',
    aiSourceGemini: 'ذكاء Gemini',
    aiSourceLocal: 'المحرك المحلي (مجاني)',
  },
} satisfies Record<Language, Record<string, any>>;

export const taskStatusLabels: Record<Language, Record<'all' | TaskStatus, string>> = {
  en: {
    all: 'All',
    todo: 'Todo',
    in_progress: 'In Progress',
    done: 'Done',
  },
  ar: {
    all: 'الكل',
    todo: 'قيد الانتظار',
    in_progress: 'قيد التنفيذ',
    done: 'مكتملة',
  },
};

export const taskPriorityLabels: Record<Language, Record<TaskPriority, string>> = {
  en: {
    low: 'Low',
    medium: 'Medium',
    high: 'High',
    urgent: 'Urgent',
  },
  ar: {
    low: 'منخفضة',
    medium: 'متوسطة',
    high: 'عالية',
    urgent: 'عاجلة',
  },
};

export const taskCategoryLabels: Record<Language, Record<TaskCategory, string>> = {
  en: {
    work: 'Work',
    personal: 'Personal',
    health: 'Health',
    learning: 'Learning',
    finance: 'Finance',
    general: 'General',
  },
  ar: {
    work: 'العمل',
    personal: 'شخصي',
    health: 'الصحة',
    learning: 'التعلم',
    finance: 'المالية',
    general: 'عام',
  },
};

export const recurrenceLabels: Record<Language, Record<RecurrenceType, string>> = {
  en: {
    none: 'No repeat',
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
  },
  ar: {
    none: 'بدون تكرار',
    daily: 'يومياً',
    weekly: 'أسبوعياً',
    monthly: 'شهرياً',
  },
};

export const blockTypeLabels: Record<Language, Record<BlockType, string>> = {
  en: {
    task: 'Task',
    focus: 'Deep Focus',
    event: 'Event',
    break: 'Break',
  },
  ar: {
    task: 'مهمة',
    focus: 'تركيز عميق',
    event: 'حدث',
    break: 'استراحة',
  },
};

export const habitCategoryLabels: Record<Language, Record<string, string>> = {
  en: {
    health: 'Health',
    mindset: 'Mindset',
    learning: 'Learning',
    productivity: 'Productivity',
    work: 'Work',
    personal: 'Personal',
    finance: 'Finance',
    general: 'General',
  },
  ar: {
    health: 'الصحة',
    mindset: 'الذهنية',
    learning: 'التعلم',
    productivity: 'الإنتاجية',
    work: 'العمل',
    personal: 'شخصي',
    finance: 'المالية',
    general: 'عام',
  },
};

export const goalTimeframeLabels: Record<Language, Record<GoalTimeframe, string>> = {
  en: {
    daily: 'Daily',
    weekly: 'Weekly',
    monthly: 'Monthly',
  },
  ar: {
    daily: 'يومي',
    weekly: 'أسبوعي',
    monthly: 'شهري',
  },
};

export const goalStatusLabels: Record<Language, Record<GoalStatus, string>> = {
  en: {
    active: 'Active',
    paused: 'Paused',
    completed: 'Completed',
  },
  ar: {
    active: 'نشط',
    paused: 'متوقف مؤقتاً',
    completed: 'مكتمل',
  },
};

export const focusModeLabels: Record<Language, Record<FocusMode, string>> = {
  en: {
    pomodoro: 'Pomodoro',
    deep_work: 'Deep Work',
    short_break: 'Short Break',
    long_break: 'Long Break',
  },
  ar: {
    pomodoro: 'بومودورو',
    deep_work: 'عمل عميق',
    short_break: 'استراحة قصيرة',
    long_break: 'استراحة طويلة',
  },
};

export const focusStatusLabels: Record<Language, Record<'completed' | 'interrupted', string>> = {
  en: {
    completed: 'Completed',
    interrupted: 'Interrupted',
  },
  ar: {
    completed: 'مكتملة',
    interrupted: 'متوقفة',
  },
};

export const planningStyleLabels: Record<Language, Record<PlanningStyle, string>> = {
  en: {
    deep_work: 'Deep Work',
    balanced: 'Balanced',
    sprint: 'Sprint',
  },
  ar: {
    deep_work: 'العمل العميق',
    balanced: 'متوازن',
    sprint: 'سباق سريع',
  },
};

export const examTypeLabels: Record<Language, Record<ExamType, string>> = {
  en: {
    quiz: 'Quiz',
    midterm: 'Midterm',
    final: 'Final Exam',
    practical: 'Practical',
  },
  ar: {
    quiz: 'اختبار قصير',
    midterm: 'اختبار نصفي',
    final: 'اختبار نهائي',
    practical: 'اختبار عملي',
  },
};

export const taskWorkTypeLabels: Record<Language, Record<TaskWorkType, string>> = {
  en: {
    assignment: 'Assignment',
    lab: 'Lab',
    project: 'Project',
    reading: 'Reading',
    exam_prep: 'Exam Prep',
    general: 'General',
  },
  ar: {
    assignment: 'واجب',
    lab: 'معمل',
    project: 'مشروع',
    reading: 'قراءة',
    exam_prep: 'مراجعة اختبار',
    general: 'عام',
  },
};

export const taskSubmissionStatusLabels: Record<Language, Record<TaskSubmissionStatus, string>> = {
  en: {
    not_started: 'Not Started',
    in_progress: 'In Progress',
    submitted: 'Submitted',
    graded: 'Graded',
  },
  ar: {
    not_started: 'لم يبدأ',
    in_progress: 'قيد التنفيذ',
    submitted: 'تم التسليم',
    graded: 'تم التقييم',
  },
};

export const timetableSessionTypeLabels: Record<Language, Record<TimetableSessionType, string>> = {
  en: {
    lecture: 'Lecture',
    section: 'Section',
    lab: 'Lab',
  },
  ar: {
    lecture: 'محاضرة',
    section: 'سكشن / تمرين',
    lab: 'معمل',
  },
};

export function getLocale(lang: Language): string {
  return lang === 'ar' ? 'ar-EG' : 'en-US';
}

export function formatNumber(value: number, lang: Language): string {
  return new Intl.NumberFormat(getLocale(lang)).format(value);
}

export function formatPercent(value: number, lang: Language): string {
  return new Intl.NumberFormat(getLocale(lang), {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value / 100);
}

export function getLocalCalendarDateStr(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalIsoDate(isoDate: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(year, month - 1, day);
}

export function formatShortMonthDay(isoDate: string, lang: Language): string {
  const d = parseLocalIsoDate(isoDate);
  if (!d) return isoDate;
  return d.toLocaleDateString(getLocale(lang), { month: 'short', day: 'numeric' });
}

export function formatShortDate(isoDate: string, lang: Language): string {
  const d = parseLocalIsoDate(isoDate);
  if (!d) return isoDate;
  return d.toLocaleDateString(getLocale(lang), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateTime(isoDateTime: string, lang: Language): string {
  const d = new Date(isoDateTime);
  if (Number.isNaN(d.getTime())) return isoDateTime;
  return d.toLocaleString(getLocale(lang), {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatTime(hhmm: string, lang: Language): string {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return hhmm;
  if (lang === 'en') return hhmm;
  const d = new Date(2000, 0, 1, Number(match[1]), Number(match[2]));
  return d.toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function getCategoryLabel(category: string, lang: Language): string {
  return habitCategoryLabels[lang][category] ?? category;
}

export function localizeError(err: unknown, lang: Language): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (lang !== 'ar') {
    return raw || 'An unexpected error occurred.';
  }
  if (!raw) return 'حدث خطأ غير متوقع.';
  if (raw.includes('Invalid JSON backup file')) {
    return 'ملف النسخة الاحتياطية غير صالح (تنسيق JSON غير صحيح).';
  }
  if (raw.includes('Invalid backup structure')) {
    return 'بنية ملف النسخة الاحتياطية غير صالحة.';
  }
  if (raw.startsWith('Invalid backup data at')) {
    return 'تحتوي النسخة الاحتياطية على بيانات غير صالحة أو حقول ناقصة.';
  }
  if (raw.includes('Explicit AI data consent is required')) {
    return 'يرجى الموافقة على خصوصية المساعد الذكي أولاً.';
  }
  if (raw.includes('Too many AI requests')) {
    return 'تم إرسال طلبات ذكاء اصطناعي كثيرة. يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.';
  }
  if (raw.includes('Unsupported backup version')) {
    return 'إصدار ملف النسخة الاحتياطية غير مدعوم.';
  }
  if (raw.includes('Database upgrade is blocked')) {
    return 'ترقية قاعدة البيانات المحلية متوقفة بسبب نافذة مفتوحة أخرى. يرجى إغلاق التبويبات الأخرى وإعادة المحاولة.';
  }
  if (raw.includes('Database migration')) {
    return 'فشلت ترقية قاعدة البيانات المحلية؛ تم الحفاظ على بياناتك الأصلية دون تغيير.';
  }
  if (raw.includes('Course not found')) return 'المقرر غير موجود.';
  if (raw.includes('Exam not found')) return 'الاختبار غير موجود.';
  if (raw.includes('Course code and name are required')) {
    return 'رمز المقرر واسمه مطلوبان.';
  }
  if (raw.includes('Exam title and date are required')) {
    return 'عنوان الاختبار وتاريخه مطلوبان.';
  }
  if (raw.includes('Timetable title is required')) {
    return 'عنوان الحصة أو المحاضرة مطلوب.';
  }
  if (raw.includes('Specific date is required')) {
    return 'التاريخ المحدد مطلوب للحصص غير المتكررة أسبوعياً.';
  }
  if (raw.includes('Timetable entry not found')) {
    return 'الحصة غير موجودة في الجدول الدراسي.';
  }
  if (raw.includes('Timetable entry overlaps with an existing class on this day')) {
    return 'تتعارض هذه الحصة مع حصة أخرى مسجلة في نفس اليوم والوقت.';
  }
  if (raw.includes('Task not found')) return 'المهمة غير موجودة.';
  if (raw.includes('Schedule block not found')) return 'الفترة الزمنية غير موجودة.';
  if (raw.includes('Goal not found')) return 'الهدف غير موجود.';
  if (raw.includes('Habit not found')) return 'العادة غير موجودة.';
  if (raw.includes('End time must be later than start time')) {
    return 'يجب أن يكون وقت الانتهاء بعد وقت البدء.';
  }
  if (raw.includes('overlaps with an existing scheduled block')) {
    return 'تتعارض هذه الفترة مع فترة زمنية مجدولة أخرى في نفس اليوم.';
  }
  if (raw.includes('overlaps within schedule batch')) {
    return 'يوجد تعارض زمني بين الفترات المقترحة في نفس اليوم.';
  }
  if (raw.includes('No available free time slot')) {
    return 'لا توجد فترة زمنية متاحة غير متعارضة في هذا اليوم.';
  }
  if (raw.includes('Failed to load workspace')) return 'فشل تحميل مساحة العمل.';
  if (raw.includes('AI request failed')) return 'فشل طلب المساعد الذكي.';
  return raw;
}
