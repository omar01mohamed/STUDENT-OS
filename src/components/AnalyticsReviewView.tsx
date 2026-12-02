import React, { useEffect, useMemo, useState } from 'react';
import type {
  DailyReview,
  FocusSession,
  Habit,
  HabitLog,
  Language,
  Task,
} from '../types';
import {
  copy,
  formatNumber,
  formatPercent,
  formatShortMonthDay,
  getCategoryLabel,
  getLocalCalendarDateStr,
  parseLocalIsoDate,
} from '../lib/i18n';

interface AnalyticsReviewViewProps {
  lang: Language;
  todayDate: string;
  tasks: Task[];
  habits: Habit[];
  habitLogs: HabitLog[];
  focusSessions: FocusSession[];
  dailyReviews: DailyReview[];
  onSaveReview: (
    date: string,
    payload: {
      mood: number;
      energy: number;
      wins?: string | null;
      blockers?: string | null;
      tomorrowFocus?: string | null;
    }
  ) => Promise<void>;
}

export const AnalyticsReviewView: React.FC<AnalyticsReviewViewProps> = ({
  lang,
  todayDate,
  tasks,
  habits,
  habitLogs,
  focusSessions,
  dailyReviews,
  onSaveReview,
}) => {
  const t = copy[lang];
  const [reviewDate, setReviewDate] = useState(todayDate);
  const existing = dailyReviews.find((r) => r.reviewDate === reviewDate);

  const [mood, setMood] = useState(existing?.mood ?? 4);
  const [energy, setEnergy] = useState(existing?.energy ?? 4);
  const [wins, setWins] = useState(existing?.wins ?? '');
  const [blockers, setBlockers] = useState(existing?.blockers ?? '');
  const [tomorrowFocus, setTomorrowFocus] = useState(existing?.tomorrowFocus ?? '');
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setMood(existing?.mood ?? 4);
    setEnergy(existing?.energy ?? 4);
    setWins(existing?.wins ?? '');
    setBlockers(existing?.blockers ?? '');
    setTomorrowFocus(existing?.tomorrowFocus ?? '');
  }, [existing, reviewDate]);

  const completedTasks = tasks.filter((x) => x.status === 'done').length;
  const completionRate = tasks.length
    ? Math.round((completedTasks / tasks.length) * 100)
    : 0;
  const totalFocusMinutes = focusSessions.reduce((acc, s) => acc + s.actualMinutes, 0);
  const completedHabitLogs = habitLogs.filter((l) => l.completed).length;

  const last7DaysFocus = useMemo(() => {
    const base = parseLocalIsoDate(todayDate) ?? new Date();
    const days: Array<{ date: string; minutes: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const iso = getLocalCalendarDateStr(d);
      const mins = focusSessions
        .filter((s) => getLocalCalendarDateStr(new Date(s.startedAt)) === iso)
        .reduce((sum, s) => sum + s.actualMinutes, 0);
      days.push({ date: iso, minutes: mins });
    }
    return days;
  }, [focusSessions, todayDate]);

  const maxFocusBar = Math.max(60, ...last7DaysFocus.map((d) => d.minutes));

  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const task of tasks) {
      counts.set(task.category, (counts.get(task.category) || 0) + 1);
    }
    return Array.from(counts.entries());
  }, [tasks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveReview(reviewDate, {
      mood,
      energy,
      wins: wins.trim() || null,
      blockers: blockers.trim() || null,
      tomorrowFocus: tomorrowFocus.trim() || null,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">
            {lang === 'ar' ? 'نسبة إنجاز المهام' : 'Task Completion Rate'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300">
            {formatPercent(completionRate, lang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(completedTasks, lang)} / {formatNumber(tasks.length, lang)}{' '}
            {lang === 'ar' ? 'مهام' : 'tasks'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">
            {lang === 'ar' ? 'إجمالي وقت التركيز' : 'Total Focus Time'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-blue-300">
            {formatNumber(totalFocusMinutes, lang)}
            {t.unitMinutesShort}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(focusSessions.length, lang)} {lang === 'ar' ? 'جلسات' : 'sessions'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="text-xs text-slate-400">
            {lang === 'ar' ? 'سجلات العادات المكتملة' : 'Habit Check-ins'}
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-violet-300">
            {formatNumber(completedHabitLogs, lang)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {formatNumber(habits.filter((h) => !h.archived).length, lang)}{' '}
            {lang === 'ar' ? 'عادات نشطة' : 'habits tracked'}
          </p>
        </div>
      </div>

      {/* 7-day focus chart + task breakdown */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-200">
            {lang === 'ar' ? 'دقائق التركيز (آخر ٧ أيام)' : 'Focus Minutes (Last 7 Days)'}
          </h3>
          <div className="flex h-36 items-end gap-2">
            {last7DaysFocus.map((d) => {
              const heightPct = Math.max(6, Math.round((d.minutes / maxFocusBar) * 100));
              return (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="font-mono text-[10px] text-slate-400">
                    {formatNumber(d.minutes, lang)}
                    {t.unitMinutesShort}
                  </span>
                  <div className="flex w-full flex-1 items-end rounded bg-slate-950/80 p-1">
                    <div
                      className="w-full rounded bg-blue-500/80 transition-all"
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatShortMonthDay(d.date, lang)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <h3 className="mb-4 text-sm font-semibold text-slate-200">
            {lang === 'ar' ? 'توزيع المهام حسب الفئة' : 'Tasks by Category'}
          </h3>
          {categoryBreakdown.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              {lang === 'ar' ? 'لا توجد مهام بعد.' : 'No tasks yet.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {categoryBreakdown.map(([cat, count]) => {
                const pct = Math.round((count / Math.max(1, tasks.length)) * 100);
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-300">
                      <span>{getCategoryLabel(cat, lang)}</span>
                      <span className="font-mono text-slate-400">
                        {formatNumber(count, lang)} ({formatPercent(pct, lang)})
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500/80"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h3 className="text-base font-semibold text-slate-100">
              {lang === 'ar' ? 'المراجعة اليومية' : 'Daily Reflection'}
            </h3>
            <input
              type="date"
              value={reviewDate}
              onChange={(e) => setReviewDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-200"
            />
          </div>
          {savedNotice && (
            <span className="text-xs font-medium text-emerald-400">{t.saved}</span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              {lang === 'ar'
                ? `المزاج (${formatNumber(1, lang)}-${formatNumber(5, lang)})`
                : 'Mood (1-5)'}
            </label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() => setMood(n)}
                  className={`h-9 w-9 rounded-lg border font-mono text-sm ${
                    mood === n
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400'
                  }`}
                >
                  {formatNumber(n, lang)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              {lang === 'ar'
                ? `مستوى الطاقة (${formatNumber(1, lang)}-${formatNumber(5, lang)})`
                : 'Energy (1-5)'}
            </label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() => setEnergy(n)}
                  className={`h-9 w-9 rounded-lg border font-mono text-sm ${
                    energy === n
                      ? 'border-emerald-500 bg-emerald-600 text-white'
                      : 'border-slate-700 bg-slate-950 text-slate-400'
                  }`}
                >
                  {formatNumber(n, lang)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              {lang === 'ar' ? 'أبرز الإنجازات' : 'Key Wins'}
            </label>
            <textarea
              rows={3}
              value={wins}
              onChange={(e) => setWins(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              {lang === 'ar' ? 'العوائق' : 'Blockers'}
            </label>
            <textarea
              rows={3}
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs text-slate-400">
              {lang === 'ar' ? 'تركيز الغد' : "Tomorrow's Top Focus"}
            </label>
            <textarea
              rows={3}
              value={tomorrowFocus}
              onChange={(e) => setTomorrowFocus(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100"
            />
          </div>
        </div>

        <button
          type="submit"
          className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500"
        >
          {t.saveReview}
        </button>
      </form>
    </div>
  );
};
