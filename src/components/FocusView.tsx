import React, { useState } from 'react';
import { Check, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import type { FocusMode, FocusSession, FocusTimerState, Language, Task } from '../types';
import {
  copy,
  focusModeLabels,
  focusStatusLabels,
  formatDateTime,
  formatNumber,
} from '../lib/i18n';

export const FOCUS_MODES: Array<{ id: FocusMode; label: string; minutes: number }> = [
  { id: 'pomodoro', label: 'Pomodoro (25m)', minutes: 25 },
  { id: 'deep_work', label: 'Deep Work (50m)', minutes: 50 },
  { id: 'short_break', label: 'Short Break (5m)', minutes: 5 },
  { id: 'long_break', label: 'Long Break (15m)', minutes: 15 },
];

interface FocusViewProps {
  lang: Language;
  tasks: Task[];
  sessions: FocusSession[];
  timer: FocusTimerState;
  remainingMs: number;
  onModeChange: (mode: FocusMode, minutes: number) => void;
  onSelectTask: (taskId: string) => void;
  onStartPause: () => void;
  onReset: () => void;
  onCompleteNow: () => Promise<void>;
  onDeleteSession: (id: string) => Promise<void>;
}

export const FocusView: React.FC<FocusViewProps> = ({
  lang,
  tasks,
  sessions,
  timer,
  remainingMs,
  onModeChange,
  onSelectTask,
  onStartPause,
  onReset,
  onCompleteNow,
  onDeleteSession,
}) => {
  const t = copy[lang];
  const [logging, setLogging] = useState(false);

  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const secs = String(totalSeconds % 60).padStart(2, '0');

  const handleLogClick = async () => {
    if (logging) return;
    setLogging(true);
    try {
      await onCompleteNow();
    } finally {
      setLogging(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="flex flex-col items-center rounded-xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex flex-wrap justify-center gap-2">
          {FOCUS_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => onModeChange(m.id, m.minutes)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                timer.mode === m.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
              }`}
            >
              {focusModeLabels[lang][m.id]} ({formatNumber(m.minutes, lang)}
              {t.unitMinutesShort})
            </button>
          ))}
        </div>

        <div
          dir="ltr"
          className="my-8 font-mono text-6xl font-semibold tracking-tight text-slate-100"
        >
          {mins}:{secs}
        </div>

        <select
          value={timer.selectedTaskId}
          onChange={(e) => onSelectTask(e.target.value)}
          className="mb-6 w-full max-w-sm rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        >
          <option value="">
            {lang === 'ar' ? 'جلسة تركيز عامة' : 'No specific task linked'}
          </option>
          {tasks
            .filter((t) => t.status !== 'done')
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
        </select>

        <div className="flex flex-wrap justify-center gap-3">
          <button
            onClick={onStartPause}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-500"
          >
            {timer.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {timer.running
              ? lang === 'ar'
                ? 'إيقاف مؤقت'
                : 'Pause'
              : lang === 'ar'
                ? 'ابدأ'
                : 'Start'}
          </button>
          <button
            onClick={onReset}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-300 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
            {lang === 'ar' ? 'إعادة' : 'Reset'}
          </button>
          <button
            onClick={handleLogClick}
            disabled={logging}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <Check className="h-4 w-4" />
            {lang === 'ar' ? 'تسجيل الجلسة' : 'Log Session'}
          </button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <h3 className="mb-4 text-base font-semibold text-slate-100">
          {lang === 'ar' ? 'سجل جلسات التركيز' : 'Recent Focus Sessions'}
        </h3>
        {sessions.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            {lang === 'ar' ? 'لا توجد جلسات مسجلة بعد.' : 'No focus sessions recorded yet.'}
          </p>
        ) : (
          <ul className="space-y-2.5">
            {sessions.slice(0, 10).map((s) => {
              const linked = tasks.find((t) => t.id === s.taskId);
              return (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-200">
                      {linked ? linked.title : focusModeLabels[lang][s.mode]}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(s.startedAt, lang)} · {focusStatusLabels[lang][s.status]}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-medium text-emerald-300">
                      {formatNumber(s.actualMinutes, lang)}
                      {t.unitMinutesShort}
                    </span>
                    <button
                      onClick={() => onDeleteSession(s.id)}
                      title={t.delete}
                      aria-label={t.delete}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
