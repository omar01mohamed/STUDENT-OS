import type {
  Course,
  ScheduleBlock,
  TimetableEntry,
  WeekdayIndex,
} from '../types';
import { getLocalCalendarDateStr, parseLocalIsoDate } from './i18n';
import { blocksOverlap, isValidTimeRange } from './recurrence';

export function getWeekdayFromIsoDate(isoDate: string): WeekdayIndex | null {
  const parsed = parseLocalIsoDate(isoDate);
  if (!parsed) return null;
  return parsed.getDay() as WeekdayIndex;
}

export function getWeekDatesFromAnchor(anchorIso: string): string[] {
  const anchor = parseLocalIsoDate(anchorIso) ?? new Date();
  const start = new Date(anchor);
  start.setDate(anchor.getDate() - anchor.getDay());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return getLocalCalendarDateStr(d);
  });
}

export function getTimetableEntriesForDate(
  entries: TimetableEntry[],
  dateIso: string
): TimetableEntry[] {
  const weekday = getWeekdayFromIsoDate(dateIso);
  if (weekday === null) return [];
  return entries
    .filter((entry) => {
      if (entry.isRecurringWeekly) {
        return entry.dayOfWeek === weekday;
      }
      return entry.specificDate === dateIso;
    })
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function timetableEntriesOverlap(
  candidate: Pick<
    TimetableEntry,
    'dayOfWeek' | 'startTime' | 'endTime' | 'isRecurringWeekly' | 'specificDate'
  >,
  existing: Pick<
    TimetableEntry,
    'dayOfWeek' | 'startTime' | 'endTime' | 'isRecurringWeekly' | 'specificDate'
  >
): boolean {
  if (!isValidTimeRange(candidate.startTime, candidate.endTime)) return false;
  if (!isValidTimeRange(existing.startTime, existing.endTime)) return false;

  const candidateDay =
    !candidate.isRecurringWeekly && candidate.specificDate
      ? getWeekdayFromIsoDate(candidate.specificDate)
      : candidate.dayOfWeek;
  const existingDay =
    !existing.isRecurringWeekly && existing.specificDate
      ? getWeekdayFromIsoDate(existing.specificDate)
      : existing.dayOfWeek;

  if (candidateDay === null || existingDay === null || candidateDay !== existingDay) {
    return false;
  }

  if (!candidate.isRecurringWeekly && !existing.isRecurringWeekly) {
    if (candidate.specificDate !== existing.specificDate) {
      return false;
    }
  }

  return blocksOverlap(candidate.startTime, candidate.endTime, existing.startTime, existing.endTime);
}

export function findOverlappingTimetableEntry(
  entries: TimetableEntry[],
  candidate: Pick<
    TimetableEntry,
    'dayOfWeek' | 'startTime' | 'endTime' | 'isRecurringWeekly' | 'specificDate'
  >,
  ignoreId?: string
): TimetableEntry | null {
  for (const existing of entries) {
    if (ignoreId && existing.id === ignoreId) continue;
    if (timetableEntriesOverlap(candidate, existing)) {
      return existing;
    }
  }
  return null;
}

export function buildNonDuplicateScheduleBlocksFromTimetable(params: {
  userId: string;
  dateIso: string;
  timetableEntries: TimetableEntry[];
  existingSchedules: ScheduleBlock[];
  courses: Course[];
  makeId: () => string;
}): {
  newBlocks: ScheduleBlock[];
  skippedDuplicates: number;
  skippedOverlaps: number;
} {
  const courseMap = new Map(params.courses.map((c) => [c.id, c]));
  const dayEntries = getTimetableEntriesForDate(params.timetableEntries, params.dateIso);
  const daySchedules = params.existingSchedules.filter((s) => s.date === params.dateIso);

  const newBlocks: ScheduleBlock[] = [];
  let skippedDuplicates = 0;
  let skippedOverlaps = 0;

  for (const entry of dayEntries) {
    if (!isValidTimeRange(entry.startTime, entry.endTime)) continue;

    const course = entry.courseId ? courseMap.get(entry.courseId) : undefined;
    const displayTitle = course ? `${course.code}: ${entry.title}` : entry.title;

    const alreadyLinked = daySchedules.some(
      (b) =>
        b.timetableEntryId === entry.id ||
        (b.startTime === entry.startTime &&
          b.endTime === entry.endTime &&
          (b.title.trim().toLowerCase() === entry.title.trim().toLowerCase() ||
            b.title.trim().toLowerCase() === displayTitle.trim().toLowerCase()))
    );
    if (alreadyLinked) {
      skippedDuplicates += 1;
      continue;
    }

    const clashes = [...daySchedules, ...newBlocks].some((b) =>
      blocksOverlap(entry.startTime, entry.endTime, b.startTime, b.endTime)
    );
    if (clashes) {
      skippedOverlaps += 1;
      continue;
    }

    const noteParts: string[] = [];
    if (entry.location) noteParts.push(entry.location);
    if (entry.instructor) noteParts.push(entry.instructor);

    newBlocks.push({
      id: params.makeId(),
      userId: params.userId,
      taskId: null,
      timetableEntryId: entry.id,
      courseId: entry.courseId,
      title: displayTitle,
      blockType: 'event',
      date: params.dateIso,
      startTime: entry.startTime,
      endTime: entry.endTime,
      notes: noteParts.length > 0 ? noteParts.join(' · ') : null,
      isCompleted: false,
    });
  }

  return { newBlocks, skippedDuplicates, skippedOverlaps };
}
