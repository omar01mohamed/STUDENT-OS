import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react';
import type {
  Course,
  Goal,
  Habit,
  HabitLog,
  Language,
  Profile,
  ScheduleBlock,
  Task,
  TimetableEntry,
} from '../types';
import {
  blockTypeLabels,
  copy,
  formatNumber,
  formatTime,
  taskPriorityLabels,
  timetableSessionTypeLabels,
} from '../lib/i18n';
import { getTimetableEntriesForDate } from '../lib/timetable';

interface TodayViewProps {
  lang: Language;
  todayDate: string;
  profile: Profile;
  courses: Course[];
  timetableEntries: TimetableEntry[];
  tasks: Task[];
  schedules: ScheduleBlock[];
  habits: Habit[];
  habitLogs: HabitLog[];
  goals: Goal[];
  focusMinutesToday: number;
  aiBusy: boolean;
  onAiSmartAdd: (input: string) => Promise<void>;
  onToggleTask: (task: Task) => Promise<void>;
  onToggleSchedule: (block: ScheduleBlock) => Promise<void>;
  onToggleHabit: (habitId: string, date: string) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onNavigate: (tab: string) => void;
}

export const TodayView: React.FC<TodayViewProps> = ({
  lang,
  todayDate,
  profile,
  courses,
  timetableEntries,
  tasks,
  schedules,
  habits,
  habitLogs,
  goals,
  focusMinutesToday,
  aiBusy,
  onAiSmartAdd,
  onToggleTask,
  onToggleSchedule,
  onToggleHabit,
  onSeedDemo,
  onNavigate,
}) => {
  const t = copy[lang];
  const [quickInput, setQuickInput] = useState('');

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const todayClasses = getTimetableEntriesForDate(timetableEntries, todayDate);

  const todayBlocks = schedules
    .filter((s) => s.date === todayDate)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const openTasks = tasks.filter((item) => item.status !== 'done').slice(0, 6);
  const doneTodayCount = tasks.filter((item) => item.status === 'done').length;
  const completedLogsToday = new Set(
    habitLogs.filter((l) => l.logDate === todayDate && l.completed).map((l) => l.habitId)
  );
  const activeHabits = habits.filter((h) => !h.archived);
  const activeGoals = goals.filter((g) => g.status === 'active').slice(0, 3);

  const isEmpty =
    courses.length === 0 &&
    timetableEntries.length === 0 &&
    tasks.length === 0 &&
    schedules.length === 0 &&
    habits.length === 0 &&
    goals.length === 0;

  const handleQuickSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim() || aiBusy) return;
    await onAiSmartAdd(quickInput.trim());
    setQuickInput('');
  };

  return (
    <div className="space-y-6">
      {/* Header Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'المهام المفتوحة' : 'Open Tasks'}</span>
            <CheckCircle2 className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {formatNumber(tasks.filter((x) => x.status !== 'done').length, lang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(doneTodayCount, lang)} {lang === 'ar' ? 'مكتملة' : 'completed'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'جدول اليوم' : "Today's Blocks"}</span>
            <Clock className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {formatNumber(todayBlocks.length, lang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(todayBlocks.filter((b) => b.isCompleted).length, lang)}{' '}
            {lang === 'ar' ? 'منجزة' : 'done'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'دقائق التركيز' : 'Focus Today'}</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {formatNumber(focusMinutesToday, lang)}
            <span className="ms-1 text-sm font-normal text-slate-400">
              {t.unitMinutesShort}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {lang === 'ar' ? 'الهدف:' : 'Goal:'}{' '}
            {formatNumber(profile.dailyFocusGoalMinutes, lang)}
            {t.unitMinutesShort}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'العادات اليوم' : 'Habits Today'}</span>
            <Target className="h-4 w-4 text-violet-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-100">
            {formatNumber(completedLogsToday.size, lang)}/{formatNumber(activeHabits.length, lang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(activeGoals.length, lang)}{' '}
            {lang === 'ar' ? 'أهداف نشطة' : 'active goals'}
          </p>
        </div>
      </div>

      {/* Empty Workspace Banner */}
      {isEmpty && (
        <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-blue-500/30 bg-blue-500/10 p-5 sm:flex-row sm:items-center">
          <div>
            <h3 className="text-base font-semibold text-blue-100">
              {lang === 'ar' ? 'مساحتك جاهزة للتخطيط' : 'Your workspace is ready'}
            </h3>
            <p className="mt-1 text-sm text-blue-200/80">
              {lang === 'ar'
                ? 'ابدأ بإضافة مهامك أو قم بتحميل يوم تجريبي لاستكشاف جميع الميزات.'
                : 'Add your first tasks above or load a sample day to explore timeblocking, habits, and AI planning.'}
            </p>
          </div>
          <button
            onClick={onSeedDemo}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 transition-colors"
          >
            <Plus className="h-4 w-4" />
            {t.loadSampleDay}
          </button>
        </div>
      )}

      {/* AI Smart Task Input */}
      <form
        onSubmit={handleQuickSubmit}
        className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-4 sm:flex-row"
      >
        <input
          type="text"
          value={quickInput}
          onChange={(e) => setQuickInput(e.target.value)}
          placeholder={t.aiQuickAddPlaceholder}
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={aiBusy || quickInput.trim().length < 2}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
        >
          <Sparkles className="h-4 w-4" />
          {aiBusy ? (lang === 'ar' ? 'جاري التحليل...' : 'Parsing...') : t.aiParseAndAdd}
        </button>
      </form>

      {/* Today's Lectures & University Timetable */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">
            {lang === 'ar' ? 'محاضرات وحصص اليوم' : "Today's Lectures & Classes"}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('timetable')}
            className="text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            {lang === 'ar' ? 'الجدول الدراسي' : 'Open Timetable'}
          </button>
        </div>
        {todayClasses.length === 0 ? (
          <p className="py-3 text-center text-sm text-slate-500">
            {lang === 'ar'
              ? 'لا توجد محاضرات أو حصص مجدولة اليوم.'
              : 'No lectures or university classes scheduled today.'}
          </p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {todayClasses.map((entry) => {
              const course = entry.courseId ? courseMap.get(entry.courseId) : undefined;
              return (
                <div
                  key={entry.id}
                  className="flex items-start gap-3 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3.5 py-2.5"
                >
                  <span
                    className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: course?.color || '#3B82F6' }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-100">{entry.title}</p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {course ? `${course.code} · ` : ''}
                      {timetableSessionTypeLabels[lang][entry.sessionType]}
                      {entry.location ? ` · ${entry.location}` : ''}
                    </p>
                    <p dir="ltr" className="mt-1 font-mono text-xs tabular-nums text-slate-300">
                      {formatTime(entry.startTime, lang)} - {formatTime(entry.endTime, lang)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Main Two-Column Overview */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Today's Schedule */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-100">
              {lang === 'ar' ? 'جدول اليوم الزمني' : "Today's Timeblocks"}
            </h2>
            <button
              onClick={() => onNavigate('schedule')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              {lang === 'ar' ? 'إدارة الجدول' : 'Open Schedule'}
            </button>
          </div>
          {todayBlocks.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {lang === 'ar'
                ? 'لا توجد فترات مجدولة اليوم.'
                : 'No timeblocks scheduled for today yet.'}
            </p>
          ) : (
            <ul className="space-y-2.5">
              {todayBlocks.map((block) => (
                <li
                  key={block.id}
                  className="flex items-center gap-3 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3.5 py-2.5"
                >
                  <button
                    onClick={() => onToggleSchedule(block)}
                    className="text-slate-400 hover:text-emerald-400"
                  >
                    {block.isCompleted ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`truncate text-sm font-medium ${
                        block.isCompleted ? 'text-slate-500 line-through' : 'text-slate-100'
                      }`}
                    >
                      {block.title}
                    </p>
                    <p className="text-xs text-slate-400">
                      <span dir="ltr" className="inline-block font-mono">
                        {formatTime(block.startTime, lang)} - {formatTime(block.endTime, lang)}
                      </span>{' '}
                      · {blockTypeLabels[lang][block.blockType]}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Priority Tasks + Habits */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'ar' ? 'أهم المهام القادمة' : 'Priority Tasks'}
              </h2>
              <button
                onClick={() => onNavigate('tasks')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                {lang === 'ar' ? 'عرض الكل' : 'View All'}
              </button>
            </div>
            {openTasks.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                {lang === 'ar' ? 'لا توجد مهام مفتوحة.' : 'All caught up!'}
              </p>
            ) : (
              <ul className="space-y-2">
                {openTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex items-center gap-3 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2"
                  >
                    <button
                      onClick={() => onToggleTask(task)}
                      className="text-slate-400 hover:text-blue-400"
                    >
                      <Circle className="h-4 w-4" />
                    </button>
                    <span className="flex-1 truncate text-sm text-slate-200">{task.title}</span>
                    <span
                      className={`rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300 ${
                        lang === 'en' ? 'uppercase' : ''
                      }`}
                    >
                      {taskPriorityLabels[lang][task.priority]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                {lang === 'ar' ? 'عادات اليوم' : 'Daily Habits'}
              </h2>
              <button
                onClick={() => onNavigate('habits')}
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                {lang === 'ar' ? 'التفاصيل' : 'Manage'}
              </button>
            </div>
            {activeHabits.length === 0 ? (
              <p className="py-3 text-center text-sm text-slate-500">
                {lang === 'ar' ? 'لم تُضف عادات بعد.' : 'No habits tracked yet.'}
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeHabits.map((habit) => {
                  const done = completedLogsToday.has(habit.id);
                  return (
                    <button
                      key={habit.id}
                      onClick={() => onToggleHabit(habit.id, todayDate)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                        done
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                          : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: habit.color }}
                      />
                      <span>{habit.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
