import type { HabitLog } from '../types';
import { getLocalCalendarDateStr, parseLocalIsoDate } from './i18n';

export interface HabitStreakStats {
  currentStreak: number;
  bestStreak: number;
  totalCompleted: number;
}

function shiftLocalDate(isoDate: string, deltaDays: number): string {
  const parsed = parseLocalIsoDate(isoDate);
  if (!parsed) return isoDate;
  parsed.setDate(parsed.getDate() + deltaDays);
  return getLocalCalendarDateStr(parsed);
}

export function calculateHabitStreak(
  logs: HabitLog[],
  todayDate: string
): HabitStreakStats {
  const completedDates = new Set<string>();
  for (const log of logs) {
    if (log.completed && /^\d{4}-\d{2}-\d{2}$/.test(log.logDate)) {
      completedDates.add(log.logDate);
    }
  }

  if (completedDates.size === 0) {
    return { currentStreak: 0, bestStreak: 0, totalCompleted: 0 };
  }

  // Current streak: active through today, or still alive from yesterday if today not yet logged
  let currentStreak = 0;
  let cursor = completedDates.has(todayDate)
    ? todayDate
    : completedDates.has(shiftLocalDate(todayDate, -1))
      ? shiftLocalDate(todayDate, -1)
      : null;

  while (cursor && completedDates.has(cursor)) {
    currentStreak += 1;
    cursor = shiftLocalDate(cursor, -1);
  }

  // Best streak across sorted historical dates
  const sortedDates = Array.from(completedDates).sort();
  let bestStreak = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sortedDates) {
    if (prev && shiftLocalDate(prev, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestStreak) bestStreak = run;
    prev = d;
  }

  return {
    currentStreak,
    bestStreak,
    totalCompleted: completedDates.size,
  };
}
