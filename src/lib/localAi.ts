import type {
  AiPrioritySuggestion,
  AiScheduleSuggestion,
  BlockType,
  Language,
  PlanningStyle,
  Task,
} from '../types';
import { blocksOverlap, minutesToTime, timeToMinutes } from './recurrence';

interface TimeInterval {
  start: number;
  end: number;
}

function getLocalDateIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(baseIso);
  if (!match) return baseIso;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  dt.setDate(dt.getDate() + deltaDays);
  return getLocalDateIso(dt);
}

function mergeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const sorted = [...intervals]
    .filter((i) => i.end > i.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: TimeInterval[] = [];
  for (const iv of sorted) {
    const last = merged[merged.length - 1];
    if (!last || iv.start > last.end) {
      merged.push({ ...iv });
    } else {
      last.end = Math.max(last.end, iv.end);
    }
  }
  return merged;
}

function computeFreeGaps(
  winStart: number,
  winEnd: number,
  occupied: TimeInterval[]
): TimeInterval[] {
  if (winEnd <= winStart) return [];
  const clamped = mergeIntervals(
    occupied
      .map((o) => ({
        start: Math.max(winStart, o.start),
        end: Math.min(winEnd, o.end),
      }))
      .filter((o) => o.end > o.start)
  );
  const gaps: TimeInterval[] = [];
  let cursor = winStart;
  for (const occ of clamped) {
    if (occ.start > cursor) {
      gaps.push({ start: cursor, end: occ.start });
    }
    cursor = Math.max(cursor, occ.end);
  }
  if (cursor < winEnd) {
    gaps.push({ start: cursor, end: winEnd });
  }
  return gaps;
}

export function localParseNaturalLanguageTask(
  input: string,
  todayDate: string
): {
  title: string;
  description: string | null;
  priority: Task['priority'];
  category: Task['category'];
  dueDate: string | null;
  scheduledDate: string | null;
  scheduledStart: string | null;
  durationMinutes: number;
  recurrence: Task['recurrence'];
} {
  const isoDateMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(input);
  const timeMatch24 = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(input);
  const timeMatchAmPm = /\b(1[0-2]|0?[1-9])\s*(am|pm)\b/i.exec(input);
  const durationMinMatch = /\b(\d{1,3})\s*(?:m|min|mins|minute|minutes|دقيقة|دقائق|د)\b/i.exec(
    input
  );
  const durationHrMatch = /\b(\d{1,2})\s*(?:h|hr|hrs|hour|hours)\b/i.exec(input);
  const hasArabicTwoHours = /ساعتين|ساعتان/.test(input);
  const hasArabicOneHour = /(?:^|\s)ساعة(?:\s|$)/.test(input);

  const hasUrgent = /urgent|asap|immediately|critical|عاجل|فوري|طارئ/i.test(input);
  const hasHigh = /important|high|priority|مهم|مهمة|أولوية/i.test(input);
  const hasLow = /\blow\b|minor|later|منخفض|بسيط/i.test(input);
  const hasTomorrow = /tomorrow|غدا|غداً|بكرا/i.test(input);
  const hasNextWeek = /next week|الأسبوع القادم|الاسبوع القادم/i.test(input);

  let targetDate = todayDate;
  if (isoDateMatch) {
    targetDate = isoDateMatch[1];
  } else if (hasTomorrow) {
    targetDate = shiftIsoDate(todayDate, 1);
  } else if (hasNextWeek) {
    targetDate = shiftIsoDate(todayDate, 7);
  }

  let scheduledStart: string | null = null;
  if (timeMatch24) {
    scheduledStart = `${timeMatch24[1].padStart(2, '0')}:${timeMatch24[2]}`;
  } else if (timeMatchAmPm) {
    let h = Number(timeMatchAmPm[1]);
    const meridiem = timeMatchAmPm[2].toLowerCase();
    if (meridiem === 'pm' && h < 12) h += 12;
    if (meridiem === 'am' && h === 12) h = 0;
    scheduledStart = `${String(h).padStart(2, '0')}:00`;
  }

  let durationMinutes = 45;
  if (durationMinMatch) {
    durationMinutes = Math.min(480, Math.max(5, Number(durationMinMatch[1])));
  } else if (durationHrMatch) {
    durationMinutes = Math.min(480, Math.max(15, Number(durationHrMatch[1]) * 60));
  } else if (hasArabicTwoHours) {
    durationMinutes = 120;
  } else if (hasArabicOneHour) {
    durationMinutes = 60;
  }

  let category: Task['category'] = 'general';
  if (/work|meeting|roadmap|sprint|client|project|report|عمل|اجتماع|تقرير|مشروع/i.test(input)) {
    category = 'work';
  } else if (/gym|run|workout|health|water|doctor|walk|رياضة|صحة|تمرين|طبيب/i.test(input)) {
    category = 'health';
  } else if (/read|study|course|learn|book|قراءة|دراسة|كتاب|دورة/i.test(input)) {
    category = 'learning';
  } else if (/budget|invoice|pay|tax|finance|bank|ميزانية|فاتورة|دفع|مالية/i.test(input)) {
    category = 'finance';
  } else if (/home|family|call|errand|shop|منزل|عائلة|تسوق|مكالمة/i.test(input)) {
    category = 'personal';
  }

  return {
    title: input.trim().slice(0, 160),
    description: null,
    priority: hasUrgent ? 'urgent' : hasHigh ? 'high' : hasLow ? 'low' : 'medium',
    category,
    dueDate: targetDate,
    scheduledDate: scheduledStart ? targetDate : null,
    scheduledStart,
    durationMinutes,
    recurrence: /every day|daily|يوميا|يومياً/i.test(input)
      ? 'daily'
      : /every week|weekly|اسبوعيا|أسبوعياً/i.test(input)
        ? 'weekly'
        : /every month|monthly|شهريا|شهرياً/i.test(input)
          ? 'monthly'
          : 'none',
  };
}

export function localSuggestTaskPriorities(
  tasks: Array<{
    id: string;
    title: string;
    priority: string;
    dueDate: string | null;
    durationMinutes: number;
    category: string;
    goalTitle: string | null;
    isScheduled?: boolean;
  }>,
  todayDate: string,
  language: Language
): AiPrioritySuggestion {
  const baseWeight: Record<string, number> = { urgent: 100, high: 70, medium: 40, low: 15 };
  const soonDate = shiftIsoDate(todayDate, 2);
  const weekDate = shiftIsoDate(todayDate, 7);

  const scored = tasks.map((t) => {
    let score = baseWeight[t.priority] ?? 40;
    const factorsEn: string[] = [];
    const factorsAr: string[] = [];
    let suggestedPriority = (['low', 'medium', 'high', 'urgent'].includes(t.priority)
      ? t.priority
      : 'medium') as Task['priority'];

    if (t.dueDate) {
      if (t.dueDate < todayDate) {
        score += 90;
        factorsEn.push(`Overdue (${t.dueDate})`);
        factorsAr.push(`متأخرة (${t.dueDate})`);
        if (suggestedPriority === 'medium' || suggestedPriority === 'low') {
          suggestedPriority = 'urgent';
        }
      } else if (t.dueDate === todayDate) {
        score += 65;
        factorsEn.push('Due today');
        factorsAr.push('مستحقة اليوم');
        if (suggestedPriority === 'medium') {
          suggestedPriority = 'high';
        }
      } else if (t.dueDate <= soonDate) {
        score += 35;
        factorsEn.push(`Due soon (${t.dueDate})`);
        factorsAr.push(`قريبة الاستحقاق (${t.dueDate})`);
      } else if (t.dueDate <= weekDate) {
        score += 15;
        factorsEn.push(`Due ${t.dueDate}`);
        factorsAr.push(`الاستحقاق ${t.dueDate}`);
      }
    }

    if (t.goalTitle) {
      score += 30;
      factorsEn.push(`Supports goal: ${t.goalTitle}`);
      factorsAr.push(`يدعم الهدف: ${t.goalTitle}`);
      if (suggestedPriority === 'low') {
        suggestedPriority = 'medium';
      }
    }

    if (t.isScheduled) {
      factorsEn.push('Already on schedule');
      factorsAr.push('مجدولة بالفعل');
    } else {
      score += 10;
      if (t.durationMinutes <= 30) {
        score += 8;
        factorsEn.push('Quick win');
        factorsAr.push('إنجاز سريع');
      }
    }

    if (factorsEn.length === 0) {
      factorsEn.push('Ready to schedule');
      factorsAr.push('جاهزة للجدولة');
    }

    return {
      taskId: t.id,
      title: t.title,
      suggestedPriority,
      score,
      reason: language === 'ar' ? factorsAr.join(' · ') : factorsEn.join(' · '),
    };
  });

  scored.sort((a, b) => b.score - a.score);

  return {
    source: 'local',
    summary:
      language === 'ar'
        ? 'تم تحليل وترتيب المهام محلياً استناداً إلى المواعيد النهائية والأهداف وحالة الجدولة.'
        : 'Prioritized locally using deadlines, task urgency, active goals, and schedule coverage.',
    recommendations: scored.slice(0, 8).map(({ taskId, title, suggestedPriority, reason }) => ({
      taskId,
      title,
      suggestedPriority,
      reason,
    })),
  };
}

export function localGenerateDailySchedule(params: {
  workdayStart: string;
  workdayEnd?: string;
  planningStyle: PlanningStyle;
  preferredBreakMinutes: number;
  tasks: Array<{
    id: string;
    title: string;
    durationMinutes: number;
    priority?: string;
    dueDate?: string | null;
  }>;
  existingBlocks?: Array<{
    title: string;
    startTime: string;
    endTime: string;
    blockType: string;
  }>;
  habits?: Array<{ name: string }>;
  language: Language;
}): AiScheduleSuggestion {
  const startRaw = timeToMinutes(params.workdayStart);
  const endRaw = timeToMinutes(params.workdayEnd || '17:00');
  const winStart = Number.isNaN(startRaw) ? 9 * 60 : startRaw;
  const winEnd = !Number.isNaN(endRaw) && endRaw > winStart ? endRaw : Math.min(23 * 60 + 59, winStart + 8 * 60);

  const occupied: TimeInterval[] = (params.existingBlocks ?? [])
    .map((b) => ({
      start: timeToMinutes(b.startTime),
      end: timeToMinutes(b.endTime),
    }))
    .filter((iv) => !Number.isNaN(iv.start) && !Number.isNaN(iv.end) && iv.end > iv.start);

  const freeGaps = computeFreeGaps(winStart, winEnd, occupied);
  const priorityRank: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };

  const rankedTasks = [...params.tasks].sort((a, b) => {
    const pa = priorityRank[a.priority ?? 'medium'] ?? 2;
    const pb = priorityRank[b.priority ?? 'medium'] ?? 2;
    if (pa !== pb) return pa - pb;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (params.planningStyle === 'deep_work') {
      return b.durationMinutes - a.durationMinutes;
    }
    if (params.planningStyle === 'sprint') {
      return a.durationMinutes - b.durationMinutes;
    }
    return 0;
  });

  const blocks: AiScheduleSuggestion['blocks'] = [];
  const gapCursors = freeGaps.map((g) => ({ ...g }));
  const breakMins = Math.min(45, Math.max(5, params.preferredBreakMinutes || 15));
  let scheduledTaskCount = 0;

  for (const task of rankedTasks.slice(0, 8)) {
    const desired = Math.min(120, Math.max(15, task.durationMinutes || 30));
    const slot = gapCursors.find((g) => g.end - g.start >= Math.min(desired, 20));
    if (!slot) continue;

    const alloc = Math.min(desired, slot.end - slot.start);
    if (alloc < 15) continue;

    const taskStart = minutesToTime(slot.start);
    const taskEndMin = slot.start + alloc;
    const taskEnd = minutesToTime(taskEndMin);
    blocks.push({
      taskId: task.id,
      title: task.title,
      blockType:
        params.planningStyle === 'deep_work' && alloc >= 40 ? 'focus' : 'task',
      startTime: taskStart,
      endTime: taskEnd,
      notes: null,
    });
    scheduledTaskCount += 1;
    slot.start = taskEndMin;

    // Insert recovery break only if enough room remains in this gap for break + meaningful follow-up
    if (slot.end - slot.start >= breakMins + 15) {
      blocks.push({
        taskId: null,
        title: params.language === 'ar' ? 'استراحة قصيرة' : 'Recovery break',
        blockType: 'break',
        startTime: minutesToTime(slot.start),
        endTime: minutesToTime(slot.start + breakMins),
        notes: null,
      });
      slot.start += breakMins;
    }
  }

  // Slot up to 2 short habit check-ins into remaining gaps
  let scheduledHabitCount = 0;
  for (const habit of (params.habits ?? []).slice(0, 2)) {
    const slot = gapCursors.find((g) => g.end - g.start >= 15);
    if (!slot) break;
    const habitDur = Math.min(20, slot.end - slot.start);
    blocks.push({
      taskId: null,
      title: habit.name,
      blockType: 'event',
      startTime: minutesToTime(slot.start),
      endTime: minutesToTime(slot.start + habitDur),
      notes: params.language === 'ar' ? 'عادة يومية' : 'Daily habit',
    });
    scheduledHabitCount += 1;
    slot.start += habitDur;
  }

  blocks.sort((a, b) => a.startTime.localeCompare(b.startTime));

  const summary =
    blocks.length === 0
      ? params.language === 'ar'
        ? 'لم يتم العثور على فترات فراغ كافية ضمن ساعات العمل المحددة دون تعارض مع الجدول الحالي.'
        : 'No free non-overlapping slots remained within your configured workday hours.'
      : params.language === 'ar'
        ? `تم جدولة ${scheduledTaskCount} مهمة${scheduledHabitCount > 0 ? ` و${scheduledHabitCount} عادة` : ''} محلياً ضمن ساعات العمل (${minutesToTime(winStart)}–${minutesToTime(winEnd)}) مع تجنب أي تعارض.`
        : `Scheduled ${scheduledTaskCount} task(s)${scheduledHabitCount > 0 ? ` and ${scheduledHabitCount} habit(s)` : ''} locally within ${minutesToTime(winStart)}–${minutesToTime(winEnd)} around existing blocks.`;

  return {
    source: 'local',
    summary,
    blocks,
  };
}

export function localAdjustDailySchedule(params: {
  date: string;
  instruction?: string;
  workdayStart?: string;
  workdayEnd?: string;
  currentBlocks: Array<{
    taskId: string | null;
    title: string;
    blockType: string;
    startTime: string;
    endTime: string;
    isCompleted: boolean;
  }>;
  language: Language;
}): AiScheduleSuggestion {
  const instr = (params.instruction || '').toLowerCase();
  const startRaw = timeToMinutes(params.workdayStart || '09:00');
  const endRaw = timeToMinutes(params.workdayEnd || '17:00');
  const winStart = Number.isNaN(startRaw) ? 9 * 60 : startRaw;
  const winEnd = !Number.isNaN(endRaw) && endRaw > winStart ? endRaw : Math.min(23 * 60 + 59, winStart + 8 * 60);

  const completedIntervals: TimeInterval[] = params.currentBlocks
    .filter((b) => b.isCompleted)
    .map((b) => ({
      start: timeToMinutes(b.startTime),
      end: timeToMinutes(b.endTime),
    }))
    .filter((iv) => !Number.isNaN(iv.start) && !Number.isNaN(iv.end) && iv.end > iv.start);

  let pending = params.currentBlocks
    .filter((b) => !b.isCompleted)
    .map((b) => {
      const s = timeToMinutes(b.startTime);
      const e = timeToMinutes(b.endTime);
      const dur = !Number.isNaN(s) && !Number.isNaN(e) && e > s ? e - s : 30;
      return {
        taskId: b.taskId,
        title: b.title,
        blockType: (['task', 'event', 'break', 'focus'].includes(b.blockType)
          ? b.blockType
          : 'task') as BlockType,
        duration: Math.max(10, Math.min(180, dur)),
        originalStart: Number.isNaN(s) ? winStart : s,
      };
    });

  const explicitToMorning =
    /(?:to|toward|in the)\s*(?:morning|early)|للصباح|إلى الصباح|صباحاً|مبكراً?/i.test(instr);
  const explicitToAfternoon =
    /(?:to|toward|in the)\s*(?:afternoon|evening|later)|للمساء|إلى المساء|للظهيرة|للظهر|مساءً/i.test(
      instr
    );
  const wantsMorning =
    explicitToMorning ||
    (!explicitToAfternoon && /\b(?:morning|early)\b|الصباح|صباح/i.test(instr));
  const wantsAfternoon =
    !explicitToMorning &&
    (explicitToAfternoon || /\b(?:afternoon|evening|later)\b|المساء|مساء|الظهر|ظهيرة/i.test(instr));
  const wantsCompact = /compact|remove break|no break|tighten|ضغط|إزالة الاستراحات|بدون استراحة/i.test(
    instr
  );
  const wantsBreak = /break|lunch|rest|coffee|استراحة|غداء|راحة|قهوة/i.test(instr) && !wantsCompact;
  const wantsShorter = /shorter|trim|quick|أقصر|تقصير/i.test(instr);
  const wantsLonger = /longer|extend|deep|أطول|تمديد/i.test(instr);

  const appliedActionsEn: string[] = [];
  const appliedActionsAr: string[] = [];

  if (wantsCompact) {
    pending = pending.filter((b) => b.blockType !== 'break');
    appliedActionsEn.push('removed uncompleted breaks');
    appliedActionsAr.push('إزالة الاستراحات غير المنجزة');
  }

  if (wantsShorter) {
    pending = pending.map((b) =>
      b.blockType === 'task' || b.blockType === 'focus'
        ? { ...b, duration: Math.max(15, Math.round(b.duration * 0.75 / 5) * 5) }
        : b
    );
    appliedActionsEn.push('shortened task blocks');
    appliedActionsAr.push('تقصير مدة المهام');
  } else if (wantsLonger) {
    pending = pending.map((b) =>
      b.blockType === 'task' || b.blockType === 'focus'
        ? { ...b, duration: Math.min(120, b.duration + 15) }
        : b
    );
    appliedActionsEn.push('extended work blocks');
    appliedActionsAr.push('تمديد فترات العمل');
  }

  if (wantsMorning) {
    const rank = (t: BlockType) => (t === 'focus' ? 0 : t === 'task' ? 1 : t === 'event' ? 2 : 3);
    pending.sort((a, b) => rank(a.blockType) - rank(b.blockType) || a.originalStart - b.originalStart);
    appliedActionsEn.push('prioritized focus and task blocks earlier');
    appliedActionsAr.push('تقديم مهام التركيز والعمل إلى بداية اليوم');
  } else if (wantsAfternoon) {
    pending.sort((a, b) => a.originalStart - b.originalStart);
    appliedActionsEn.push('shifted pending schedule toward afternoon');
    appliedActionsAr.push('إزاحة الفترات المتبقية نحو فترة المساء');
  }

  if (wantsBreak) {
    const durMatch = /\b(\d{1,2})\s*(?:m|min|دقيقة|د)\b/i.exec(instr);
    const breakDur = durMatch ? Math.min(60, Math.max(15, Number(durMatch[1]))) : 30;
    const isLunch = /lunch|غداء/i.test(instr);
    const insertAt = Math.min(pending.length, Math.max(1, Math.floor(pending.length / 2)));
    pending.splice(insertAt, 0, {
      taskId: null,
      title:
        params.language === 'ar'
          ? isLunch
            ? 'استراحة غداء'
            : 'استراحة استعادة نشاط'
          : isLunch
            ? 'Lunch break'
            : 'Recovery break',
      blockType: 'break',
      duration: breakDur,
      originalStart: Math.round((winStart + winEnd) / 2),
    });
    appliedActionsEn.push(`inserted a ${breakDur}m break`);
    appliedActionsAr.push(`إضافة استراحة لمدة ${breakDur} دقيقة`);
  }

  const effectiveWinStart = wantsAfternoon
    ? Math.min(winEnd - 60, Math.max(winStart, Math.round((winStart + winEnd) / 2)))
    : winStart;

  let freeGaps = computeFreeGaps(effectiveWinStart, winEnd, completedIntervals);
  if (wantsAfternoon && freeGaps.length === 0) {
    freeGaps = computeFreeGaps(winStart, winEnd, completedIntervals);
  }

  const resultBlocks: AiScheduleSuggestion['blocks'] = [];
  const gapCursors = freeGaps.map((g) => ({ ...g }));

  for (const blk of pending) {
    const gap = gapCursors.find((g) => g.end - g.start >= Math.min(blk.duration, 15));
    if (!gap) continue;
    const alloc = Math.min(blk.duration, gap.end - gap.start);
    if (alloc < 10) continue;
    const sTime = minutesToTime(gap.start);
    const eTime = minutesToTime(gap.start + alloc);
    const clashesCompleted = completedIntervals.some((c) =>
      blocksOverlap(sTime, eTime, minutesToTime(c.start), minutesToTime(c.end))
    );
    if (clashesCompleted) continue;

    resultBlocks.push({
      taskId: blk.taskId,
      title: blk.title,
      blockType: blk.blockType,
      startTime: sTime,
      endTime: eTime,
      notes: null,
    });
    gap.start += alloc;
  }

  const summary =
    params.language === 'ar'
      ? appliedActionsAr.length > 0
        ? `تم تعديل جدول ${params.date} محلياً: ${appliedActionsAr.join('، ')}.`
        : `تمت إعادة تنظيم الفترات المتبقية ليوم ${params.date} محلياً دون تعارضات.`
      : appliedActionsEn.length > 0
        ? `Adjusted schedule for ${params.date} locally: ${appliedActionsEn.join(', ')}.`
        : `Rebalanced pending blocks for ${params.date} locally without overlaps.`;

  return {
    source: 'local',
    summary,
    blocks: resultBlocks,
  };
}
