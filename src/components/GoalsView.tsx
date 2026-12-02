import React, { useState } from 'react';
import { Calendar, Minus, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Goal, GoalStatus, GoalTimeframe, Language } from '../types';
import {
  copy,
  formatNumber,
  formatPercent,
  formatShortDate,
  goalStatusLabels,
  goalTimeframeLabels,
} from '../lib/i18n';

interface GoalsViewProps {
  lang: Language;
  goals: Goal[];
  onCreateGoal: (payload: Partial<Goal> & { title: string }) => Promise<void>;
  onUpdateGoal: (id: string, payload: Partial<Goal>) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
}

export const GoalsView: React.FC<GoalsViewProps> = ({
  lang,
  goals,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
}) => {
  const t = copy[lang];
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [timeframe, setTimeframe] = useState<GoalTimeframe>('weekly');
  const [targetValue, setTargetValue] = useState(100);
  const [unit, setUnit] = useState('%');
  const [targetDate, setTargetDate] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editTimeframe, setEditTimeframe] = useState<GoalTimeframe>('weekly');
  const [editTarget, setEditTarget] = useState(100);
  const [editUnit, setEditUnit] = useState('%');
  const [editTargetDate, setEditTargetDate] = useState('');
  const [editStatus, setEditStatus] = useState<GoalStatus>('active');

  const [progressDrafts, setProgressDrafts] = useState<Record<string, string>>({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateGoal({
      title: title.trim(),
      description: description.trim() || null,
      timeframe,
      targetValue,
      currentValue: 0,
      unit: unit || '%',
      targetDate: targetDate || null,
    });
    setTitle('');
    setDescription('');
    setTargetDate('');
  };

  const startEdit = (goal: Goal) => {
    setEditingId(goal.id);
    setEditTitle(goal.title);
    setEditDescription(goal.description ?? '');
    setEditTimeframe(goal.timeframe);
    setEditTarget(goal.targetValue);
    setEditUnit(goal.unit);
    setEditTargetDate(goal.targetDate ?? '');
    setEditStatus(goal.status);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim()) return;
    await onUpdateGoal(editingId, {
      title: editTitle.trim(),
      description: editDescription.trim() || null,
      timeframe: editTimeframe,
      targetValue: editTarget,
      unit: editUnit || '%',
      targetDate: editTargetDate || null,
      status: editStatus,
    });
    setEditingId(null);
  };

  const applyProgress = async (goal: Goal, nextValRaw: number) => {
    const nextVal = Math.max(0, Math.round(Number.isFinite(nextValRaw) ? nextValRaw : 0));
    const statusPatch: Partial<Goal> =
      goal.status === 'paused'
        ? {}
        : { status: nextVal >= goal.targetValue ? 'completed' : 'active' };
    await onUpdateGoal(goal.id, {
      currentValue: nextVal,
      ...statusPatch,
    });
    setProgressDrafts((prev) => {
      const next = { ...prev };
      delete next[goal.id];
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={lang === 'ar' ? 'عنوان الهدف...' : 'Goal title...'}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
        />
        <select
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value as GoalTimeframe)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        >
          <option value="daily">{goalTimeframeLabels[lang].daily}</option>
          <option value="weekly">{goalTimeframeLabels[lang].weekly}</option>
          <option value="monthly">{goalTimeframeLabels[lang].monthly}</option>
        </select>
        <div className="flex gap-2">
          <input
            type="number"
            min={1}
            title={lang === 'ar' ? 'القيمة المستهدفة' : 'Target value'}
            aria-label={lang === 'ar' ? 'القيمة المستهدفة' : 'Target value'}
            value={targetValue}
            onChange={(e) => setTargetValue(Number(e.target.value) || 100)}
            className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
          />
          <input
            type="text"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            placeholder={lang === 'ar' ? 'الوحدة' : 'Unit'}
            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500"
          />
        </div>
        <input
          type="date"
          title={lang === 'ar' ? 'تاريخ الهدف' : 'Target date'}
          aria-label={lang === 'ar' ? 'تاريخ الهدف' : 'Target date'}
          value={targetDate}
          onChange={(e) => setTargetDate(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          {t.addGoal}
        </button>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={lang === 'ar' ? 'وصف الهدف (اختياري)...' : 'Goal description (optional)...'}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 sm:col-span-2 lg:col-span-6"
        />
      </form>

      {editingId && (
        <form
          onSubmit={saveEdit}
          className="space-y-3 rounded-xl border border-blue-500/40 bg-slate-900 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder={lang === 'ar' ? 'عنوان الهدف...' : 'Goal title...'}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
            />
            <select
              value={editTimeframe}
              onChange={(e) => setEditTimeframe(e.target.value as GoalTimeframe)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="daily">{goalTimeframeLabels[lang].daily}</option>
              <option value="weekly">{goalTimeframeLabels[lang].weekly}</option>
              <option value="monthly">{goalTimeframeLabels[lang].monthly}</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={editTarget}
                onChange={(e) => setEditTarget(Number(e.target.value) || 100)}
                className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
              />
              <input
                type="text"
                value={editUnit}
                onChange={(e) => setEditUnit(e.target.value)}
                placeholder={lang === 'ar' ? 'الوحدة' : 'Unit'}
                className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500"
              />
            </div>
            <input
              type="date"
              title={lang === 'ar' ? 'تاريخ الهدف' : 'Target date'}
              aria-label={lang === 'ar' ? 'تاريخ الهدف' : 'Target date'}
              value={editTargetDate}
              onChange={(e) => setEditTargetDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            />
            <select
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as GoalStatus)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="active">{goalStatusLabels[lang].active}</option>
              <option value="paused">{goalStatusLabels[lang].paused}</option>
              <option value="completed">{goalStatusLabels[lang].completed}</option>
            </select>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              type="text"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              placeholder={lang === 'ar' ? 'وصف الهدف...' : 'Goal description...'}
              className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200 placeholder:text-slate-500"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                {t.save}
              </button>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                title={t.cancel}
                aria-label={t.cancel}
                className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {goals.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-500 md:col-span-2">
            {lang === 'ar' ? 'لا توجد أهداف بعد.' : 'No goals defined yet.'}
          </div>
        ) : (
          goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round((goal.currentValue / Math.max(1, goal.targetValue)) * 100)
            );
            const step = goal.targetValue >= 50 ? 10 : 1;
            const draftVal = progressDrafts[goal.id] ?? String(goal.currentValue);
            return (
              <div
                key={goal.id}
                className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300 ${
                          lang === 'en' ? 'uppercase' : ''
                        }`}
                      >
                        {goalTimeframeLabels[lang][goal.timeframe]}
                      </span>
                      {goal.targetDate && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Calendar className="h-3 w-3" />
                          {formatShortDate(goal.targetDate, lang)}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-base font-semibold text-slate-100">{goal.title}</h3>
                    {goal.description && (
                      <p className="mt-0.5 text-xs text-slate-400">{goal.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => startEdit(goal)}
                      title={t.edit}
                      aria-label={t.edit}
                      className="rounded p-1.5 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onDeleteGoal(goal.id)}
                      title={t.delete}
                      aria-label={t.delete}
                      className="rounded p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-xs text-slate-400">
                    <span>
                      {formatNumber(goal.currentValue, lang)} /{' '}
                      {formatNumber(goal.targetValue, lang)} {goal.unit}
                    </span>
                    <span>{formatPercent(pct, lang)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-blue-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => applyProgress(goal, Math.max(0, goal.currentValue - step))}
                      title={lang === 'ar' ? 'إنقاص التقدم' : 'Decrease progress'}
                      aria-label={lang === 'ar' ? 'إنقاص التقدم' : 'Decrease progress'}
                      className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => applyProgress(goal, goal.currentValue + step)}
                      title={lang === 'ar' ? 'زيادة التقدم' : 'Increase progress'}
                      aria-label={lang === 'ar' ? 'زيادة التقدم' : 'Increase progress'}
                      className="rounded-lg border border-slate-700 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        applyProgress(goal, Number(draftVal));
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="number"
                        min={0}
                        aria-label={lang === 'ar' ? 'تحديث التقدم مباشرة' : 'Direct progress value'}
                        value={draftVal}
                        onChange={(e) =>
                          setProgressDrafts((prev) => ({ ...prev, [goal.id]: e.target.value }))
                        }
                        className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-slate-200"
                      />
                      <button
                        type="submit"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:border-blue-500 hover:text-white"
                      >
                        {t.save}
                      </button>
                    </form>
                  </div>
                  <span className="text-xs text-slate-400">{goalStatusLabels[lang][goal.status]}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
