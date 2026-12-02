import React, { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Course, Language, ScheduleBlock, Task, TimetableEntry } from '../types';
import {
  copy,
  formatNumber,
  formatShortMonthDay,
  formatTime,
  getLocalCalendarDateStr,
  getLocale,
  parseLocalIsoDate,
} from '../lib/i18n';
import { getTimetableEntriesForDate } from '../lib/timetable';

interface CalendarViewProps {
  lang: Language;
  todayDate: string;
  selectedDate: string;
  courses: Course[];
  timetableEntries: TimetableEntry[];
  tasks: Task[];
  schedules: ScheduleBlock[];
  onSelectDateForPlanner: (date: string) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  lang,
  todayDate,
  selectedDate,
  courses,
  timetableEntries,
  tasks,
  schedules,
  onSelectDateForPlanner,
}) => {
  const t = copy[lang];
  const initialDate = useMemo(
    () => parseLocalIsoDate(selectedDate) ?? new Date(),
    [selectedDate]
  );
  const [cursorYear, setCursorYear] = useState(initialDate.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(initialDate.getMonth());
  const [weekAnchorDate, setWeekAnchorDate] = useState(selectedDate);
  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');

  useEffect(() => {
    const parsed = parseLocalIsoDate(selectedDate);
    if (!parsed) return;
    setCursorYear(parsed.getFullYear());
    setCursorMonth(parsed.getMonth());
    setWeekAnchorDate(selectedDate);
  }, [selectedDate]);

  const monthLabel = useMemo(() => {
    return new Date(cursorYear, cursorMonth, 1).toLocaleDateString(getLocale(lang), {
      month: 'long',
      year: 'numeric',
    });
  }, [cursorYear, cursorMonth, lang]);

  const monthDays = useMemo(() => {
    const firstDay = new Date(cursorYear, cursorMonth, 1);
    const startWeekday = firstDay.getDay();
    const start = new Date(cursorYear, cursorMonth, 1 - startWeekday);
    const cells: Date[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      cells.push(d);
    }
    return cells;
  }, [cursorYear, cursorMonth]);

  const weekDays = useMemo(() => {
    const anchor = parseLocalIsoDate(weekAnchorDate) ?? new Date();
    const dayOfWeek = anchor.getDay();
    const start = new Date(anchor);
    start.setDate(anchor.getDate() - dayOfWeek);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [weekAnchorDate]);

  const weekRangeLabel = useMemo(() => {
    const firstIso = getLocalCalendarDateStr(weekDays[0]);
    const lastIso = getLocalCalendarDateStr(weekDays[6]);
    return `${formatShortMonthDay(firstIso, lang)} — ${formatShortMonthDay(lastIso, lang)}`;
  }, [weekDays, lang]);

  const schedulesByDate = useMemo(() => {
    const map = new Map<string, ScheduleBlock[]>();
    for (const s of schedules) {
      const list = map.get(s.date) || [];
      list.push(s);
      map.set(s.date, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [schedules]);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      const d = task.scheduledDate || task.dueDate;
      if (!d) continue;
      const list = map.get(d) || [];
      list.push(task);
      map.set(d, list);
    }
    return map;
  }, [tasks]);

  const getUnsyncedClassesForDate = (iso: string, dayBlocks: ScheduleBlock[]): TimetableEntry[] => {
    return getTimetableEntriesForDate(timetableEntries, iso).filter(
      (entry) =>
        !dayBlocks.some(
          (b) =>
            b.timetableEntryId === entry.id ||
            (b.startTime === entry.startTime && b.endTime === entry.endTime)
        )
    );
  };

  const weekdayNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(getLocale(lang), { weekday: 'short' });
    // 2023-01-01 is Sunday (getDay() === 0)
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + i)));
  }, [lang]);

  const prevMonth = () => {
    if (cursorMonth === 0) {
      setCursorMonth(11);
      setCursorYear((y) => y - 1);
    } else {
      setCursorMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (cursorMonth === 11) {
      setCursorMonth(0);
      setCursorYear((y) => y + 1);
    } else {
      setCursorMonth((m) => m + 1);
    }
  };

  const shiftWeek = (deltaDays: number) => {
    const base = parseLocalIsoDate(weekAnchorDate) ?? new Date();
    base.setDate(base.getDate() + deltaDays);
    const nextIso = getLocalCalendarDateStr(base);
    setWeekAnchorDate(nextIso);
    setCursorYear(base.getFullYear());
    setCursorMonth(base.getMonth());
  };

  const jumpToToday = () => {
    const parsedToday = parseLocalIsoDate(todayDate) ?? new Date();
    setCursorYear(parsedToday.getFullYear());
    setCursorMonth(parsedToday.getMonth());
    setWeekAnchorDate(todayDate);
  };

  const prevLabel =
    viewMode === 'month'
      ? lang === 'ar'
        ? 'الشهر السابق'
        : 'Previous month'
      : lang === 'ar'
        ? 'الأسبوع السابق'
        : 'Previous week';
  const nextLabel =
    viewMode === 'month'
      ? lang === 'ar'
        ? 'الشهر التالي'
        : 'Next month'
      : lang === 'ar'
        ? 'الأسبوع التالي'
        : 'Next week';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center gap-3">
          <CalendarIcon className="h-5 w-5 text-blue-400" />
          <h2 className="text-base font-semibold text-slate-100">
            {viewMode === 'month' ? monthLabel : weekRangeLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-xs">
            <button
              onClick={() => setViewMode('month')}
              className={`rounded-md px-3 py-1 font-medium ${
                viewMode === 'month' ? 'bg-blue-600 text-white' : 'text-slate-400'
              }`}
            >
              {lang === 'ar' ? 'شهري' : 'Month'}
            </button>
            <button
              onClick={() => setViewMode('week')}
              className={`rounded-md px-3 py-1 font-medium ${
                viewMode === 'week' ? 'bg-blue-600 text-white' : 'text-slate-400'
              }`}
            >
              {lang === 'ar' ? 'أسبوعي' : 'Week'}
            </button>
          </div>

          <button
            type="button"
            onClick={jumpToToday}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-white"
          >
            {t.today}
          </button>

          <div className="flex items-center gap-1">
            <button
              onClick={viewMode === 'month' ? prevMonth : () => shiftWeek(-7)}
              title={prevLabel}
              aria-label={prevLabel}
              className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <button
              onClick={viewMode === 'month' ? nextMonth : () => shiftWeek(7)}
              title={nextLabel}
              aria-label={nextLabel}
              className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'month' ? (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/60">
          <div className="grid grid-cols-7 border-b border-slate-800 bg-slate-950/60 text-center text-xs font-medium text-slate-400">
            {weekdayNames.map((day) => (
              <div key={day} className="py-2.5">
                {day}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-800/70">
            {monthDays.map((d) => {
              const iso = getLocalCalendarDateStr(d);
              const inMonth = d.getMonth() === cursorMonth;
              const isSelected = iso === selectedDate;
              const isToday = iso === todayDate;
              const dayBlocks = schedulesByDate.get(iso) || [];
              const dayClasses = getUnsyncedClassesForDate(iso, dayBlocks);
              const dayTasks = tasksByDate.get(iso) || [];
              const totalItems = dayClasses.length + dayBlocks.length + dayTasks.length;
              return (
                <button
                  key={iso}
                  onClick={() => onSelectDateForPlanner(iso)}
                  className={`flex min-h-24 flex-col items-start p-2 text-start transition-colors hover:bg-slate-800/40 ${
                    !inMonth ? 'opacity-40' : ''
                  } ${isSelected ? 'bg-blue-600/15 ring-1 ring-inset ring-blue-500/60' : ''}`}
                >
                  <span
                    className={`inline-flex items-center justify-center rounded px-1.5 py-0.5 font-mono text-xs font-medium ${
                      isToday
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/50'
                        : 'text-slate-200'
                    }`}
                  >
                    {formatNumber(d.getDate(), lang)}
                  </span>
                  <div className="mt-1.5 w-full space-y-1">
                    {dayClasses.slice(0, 1).map((entry) => {
                      const course = entry.courseId ? courseMap.get(entry.courseId) : undefined;
                      return (
                        <div
                          key={entry.id}
                          className="flex items-center gap-1 truncate rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-200"
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: course?.color || '#8B5CF6' }}
                          />
                          <span dir="ltr" className="font-mono">
                            {formatTime(entry.startTime, lang)}
                          </span>{' '}
                          <span className="truncate">
                            {course ? `${course.code}: ` : ''}
                            {entry.title}
                          </span>
                        </div>
                      );
                    })}
                    {dayBlocks.slice(0, 2).map((b) => (
                      <div
                        key={b.id}
                        className="truncate rounded bg-blue-500/20 px-1.5 py-0.5 text-[10px] text-blue-200"
                      >
                        <span dir="ltr" className="inline-block font-mono">
                          {formatTime(b.startTime, lang)}
                        </span>{' '}
                        {b.title}
                      </div>
                    ))}
                    {dayClasses.length === 0 &&
                      dayTasks.slice(0, 1).map((item) => (
                        <div
                          key={item.id}
                          className="truncate rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-200"
                        >
                          {item.title}
                        </div>
                      ))}
                    {totalItems > 3 && (
                      <span className="block text-[10px] text-slate-400">
                        {lang === 'ar'
                          ? `+${formatNumber(totalItems - 3, lang)} أخرى`
                          : `+${totalItems - 3} more`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDays.map((d) => {
            const iso = getLocalCalendarDateStr(d);
            const isToday = iso === todayDate;
            const dayBlocks = schedulesByDate.get(iso) || [];
            const dayClasses = getUnsyncedClassesForDate(iso, dayBlocks);
            const dayTasks = tasksByDate.get(iso) || [];
            return (
              <div
                key={iso}
                className={`rounded-xl border p-3 ${
                  iso === selectedDate
                    ? 'border-blue-500/50 bg-blue-950/20'
                    : isToday
                      ? 'border-emerald-500/40 bg-emerald-950/15'
                      : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <button
                  onClick={() => onSelectDateForPlanner(iso)}
                  className="mb-2 flex w-full items-center justify-between text-xs font-semibold text-slate-200 hover:text-blue-300"
                >
                  <span>{weekdayNames[d.getDay()]}</span>
                  <span
                    className={`font-mono ${isToday ? 'text-emerald-300' : ''}`}
                  >
                    {formatShortMonthDay(iso, lang)}
                  </span>
                </button>
                <div className="space-y-1.5">
                  {dayClasses.map((entry) => {
                    const course = entry.courseId ? courseMap.get(entry.courseId) : undefined;
                    return (
                      <div
                        key={entry.id}
                        className="rounded border border-violet-500/30 bg-violet-500/10 p-1.5 text-[11px] text-violet-100"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: course?.color || '#8B5CF6' }}
                          />
                          <span dir="ltr" className="font-mono text-[10px] text-violet-300">
                            {formatTime(entry.startTime, lang)}-{formatTime(entry.endTime, lang)}
                          </span>
                        </div>
                        <span className="mt-0.5 line-clamp-2 block">
                          {course ? `${course.code}: ` : ''}
                          {entry.title}
                        </span>
                      </div>
                    );
                  })}
                  {dayBlocks.map((b) => (
                    <div
                      key={b.id}
                      className="rounded border border-blue-500/30 bg-blue-500/10 p-1.5 text-[11px] text-blue-100"
                    >
                      <span dir="ltr" className="block font-mono text-[10px] text-blue-300">
                        {formatTime(b.startTime, lang)}-{formatTime(b.endTime, lang)}
                      </span>
                      <span className="line-clamp-2">{b.title}</span>
                    </div>
                  ))}
                  {dayTasks.map((t) => (
                    <div
                      key={t.id}
                      className="rounded border border-slate-700 bg-slate-950/70 p-1.5 text-[11px] text-slate-300"
                    >
                      {t.title}
                    </div>
                  ))}
                  {dayClasses.length === 0 && dayBlocks.length === 0 && dayTasks.length === 0 && (
                    <p className="py-4 text-center text-[11px] text-slate-600">—</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
