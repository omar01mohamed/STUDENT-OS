import React, { useMemo, useState } from 'react';
import { Archive, ArchiveRestore, Check, Flame, Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Habit, HabitLog, Language } from '../types';
import {
  copy,
  formatNumber,
  formatShortMonthDay,
  getCategoryLabel,
  getLocalCalendarDateStr,
  habitCategoryLabels,
  parseLocalIsoDate,
} from '../lib/i18n';
import { calculateHabitStreak } from '../lib/habitStreak';

interface HabitsViewProps {
  lang: Language;
  todayDate: string;
  habits: Habit[];
  habitLogs: HabitLog[];
  onCreateHabit: (payload: {
    name: string;
    description?: string | null;
    category: string;
    targetDaysPerWeek: number;
    color: string;
  }) => Promise<void>;
  onUpdateHabit: (id: string, payload: Partial<Habit>) => Promise<void>;
  onToggleHabit: (habitId: string, date: string) => Promise<void>;
  onDeleteHabit: (id: string) => Promise<void>;
}

function getLast7Days(todayDate: string): string[] {
  const days: string[] = [];
  const base = parseLocalIsoDate(todayDate) ?? new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base);
    d.setDate(base.getDate() - i);
    days.push(getLocalCalendarDateStr(d));
  }
  return days;
}

export const HabitsView: React.FC<HabitsViewProps> = ({
  lang,
  todayDate,
  habits,
  habitLogs,
  onCreateHabit,
  onUpdateHabit,
  onToggleHabit,
  onDeleteHabit,
}) => {
  const t = copy[lang];
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('health');
  const [targetDaysPerWeek, setTargetDaysPerWeek] = useState(5);
  const [color, setColor] = useState('#3B82F6');
  const [showArchived, setShowArchived] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState('health');
  const [editTargetDays, setEditTargetDays] = useState(5);
  const [editColor, setEditColor] = useState('#3B82F6');

  const days = useMemo(() => getLast7Days(todayDate), [todayDate]);
  const logSet = useMemo(() => {
    const set = new Set<string>();
    for (const l of habitLogs) {
      if (l.completed) set.add(`${l.habitId}:${l.logDate}`);
    }
    return set;
  }, [habitLogs]);

  const activeHabits = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const archivedHabits = useMemo(() => habits.filter((h) => h.archived), [habits]);
  const visibleHabits = showArchived ? archivedHabits : activeHabits;

  const streaksByHabit = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateHabitStreak>>();
    for (const habit of habits) {
      const logs = habitLogs.filter((l) => l.habitId === habit.id);
      map.set(habit.id, calculateHabitStreak(logs, todayDate));
    }
    return map;
  }, [habits, habitLogs, todayDate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateHabit({
      name: name.trim(),
      description: description.trim() || null,
      category,
      targetDaysPerWeek,
      color,
    });
    setName('');
    setDescription('');
  };

  const startEdit = (habit: Habit) => {
    setEditingId(habit.id);
    setEditName(habit.name);
    setEditDescription(habit.description ?? '');
    setEditCategory(habit.category);
    setEditTargetDays(habit.targetDaysPerWeek);
    setEditColor(habit.color);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editName.trim()) return;
    await onUpdateHabit(editingId, {
      name: editName.trim(),
      description: editDescription.trim() || null,
      category: editCategory,
      targetDaysPerWeek: editTargetDays,
      color: editColor,
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={lang === 'ar' ? 'اسم العادة...' : 'Habit name...'}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
        />
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        >
          <option value="health">{habitCategoryLabels[lang].health}</option>
          <option value="mindset">{habitCategoryLabels[lang].mindset}</option>
          <option value="learning">{habitCategoryLabels[lang].learning}</option>
          <option value="productivity">{habitCategoryLabels[lang].productivity}</option>
        </select>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={1}
            max={7}
            title={lang === 'ar' ? 'عدد الأيام المستهدفة أسبوعياً' : 'Target days per week'}
            aria-label={lang === 'ar' ? 'عدد الأيام المستهدفة أسبوعياً' : 'Target days per week'}
            value={targetDaysPerWeek}
            onChange={(e) => setTargetDaysPerWeek(Number(e.target.value) || 5)}
            className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
          />
          <span className="text-xs text-slate-400">{t.perWeekShort}</span>
          <input
            type="color"
            title={lang === 'ar' ? 'لون العادة' : 'Habit color'}
            aria-label={lang === 'ar' ? 'لون العادة' : 'Habit color'}
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-9 w-10 cursor-pointer rounded border border-slate-700 bg-slate-950"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          {t.addHabit}
        </button>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={lang === 'ar' ? 'ملاحظات أو وصف (اختياري)...' : 'Description (optional)...'}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 sm:col-span-2 lg:col-span-5"
        />
      </form>

      {editingId && (
        <form
          onSubmit={saveEdit}
          className="space-y-3 rounded-xl border border-blue-500/40 bg-slate-900 p-4"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder={lang === 'ar' ? 'اسم العادة...' : 'Habit name...'}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
            />
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="health">{habitCategoryLabels[lang].health}</option>
              <option value="mindset">{habitCategoryLabels[lang].mindset}</option>
              <option value="learning">{habitCategoryLabels[lang].learning}</option>
              <option value="productivity">{habitCategoryLabels[lang].productivity}</option>
            </select>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={7}
                value={editTargetDays}
                onChange={(e) => setEditTargetDays(Number(e.target.value) || 5)}
                className="w-20 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
              />
              <span className="text-xs text-slate-400">{t.perWeekShort}</span>
              <input
                type="color"
                value={editColor}
                onChange={(e) => setEditColor(e.target.value)}
                className="h-9 w-10 cursor-pointer rounded border border-slate-700 bg-slate-950"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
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
          <input
            type="text"
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            placeholder={lang === 'ar' ? 'وصف العادة...' : 'Habit description...'}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500"
          />
        </form>
      )}

      {/* Active / Archived Filter */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setShowArchived(false)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            !showArchived
              ? 'bg-blue-600 text-white'
              : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          {t.activeHabits} ({formatNumber(activeHabits.length, lang)})
        </button>
        <button
          type="button"
          onClick={() => setShowArchived(true)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            showArchived
              ? 'bg-blue-600 text-white'
              : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
          }`}
        >
          {t.archivedHabits} ({formatNumber(archivedHabits.length, lang)})
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/60">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-slate-800 text-xs text-slate-400">
            <tr>
              <th className="px-4 py-3 font-medium">
                {lang === 'ar' ? 'العادة' : 'Habit'}
              </th>
              {days.map((d) => (
                <th key={d} className="px-2 py-3 text-center font-mono font-normal">
                  {formatShortMonthDay(d, lang)}
                </th>
              ))}
              <th className="px-3 py-3 text-end font-medium">
                {lang === 'ar' ? 'السلسلة' : 'Streak'}
              </th>
              <th className="px-4 py-3 text-end font-medium">
                {lang === 'ar' ? 'أسبوعي' : 'Weekly'}
              </th>
              <th className="px-3 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {visibleHabits.length === 0 ? (
              <tr>
                <td colSpan={11} className="px-4 py-8 text-center text-slate-500">
                  {showArchived
                    ? lang === 'ar'
                      ? 'لا توجد عادات مؤرشفة.'
                      : 'No archived habits.'
                    : lang === 'ar'
                      ? 'لا توجد عادات نشطة مسجلة بعد.'
                      : 'No active habits created yet.'}
                </td>
              </tr>
            ) : (
              visibleHabits.map((habit) => {
                const count = days.filter((d) => logSet.has(`${habit.id}:${d}`)).length;
                const streak = streaksByHabit.get(habit.id) ?? {
                  currentStreak: 0,
                  bestStreak: 0,
                  totalCompleted: 0,
                };
                return (
                  <tr key={habit.id} className="hover:bg-slate-800/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: habit.color }}
                        />
                        <div>
                          <p className="font-medium text-slate-100">{habit.name}</p>
                          <p className="text-xs text-slate-500">
                            {getCategoryLabel(habit.category, lang)}
                            {habit.description ? ` · ${habit.description}` : ''}
                          </p>
                        </div>
                      </div>
                    </td>
                    {days.map((d) => {
                      const active = logSet.has(`${habit.id}:${d}`);
                      return (
                        <td key={d} className="px-2 py-3 text-center">
                          <button
                            onClick={() => onToggleHabit(habit.id, d)}
                            aria-label={`${habit.name} - ${formatShortMonthDay(d, lang)}`}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                              active
                                ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
                                : 'border-slate-800 bg-slate-950/70 text-slate-600 hover:border-slate-700'
                            }`}
                          >
                            {active && <Check className="h-4 w-4" />}
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-3 py-3 text-end text-xs">
                      <div className="inline-flex items-center gap-1 font-mono text-amber-300">
                        <Flame className="h-3.5 w-3.5" />
                        <span>{formatNumber(streak.currentStreak, lang)}</span>
                      </div>
                      <p className="font-mono text-[10px] text-slate-500">
                        {lang === 'ar' ? 'الأفضل:' : 'Best:'}{' '}
                        {formatNumber(streak.bestStreak, lang)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-xs text-slate-300">
                      {formatNumber(count, lang)}/{formatNumber(habit.targetDaysPerWeek, lang)}
                    </td>
                    <td className="px-3 py-3 text-end">
                      <div className="inline-flex items-center gap-1">
                        {!habit.archived && (
                          <button
                            onClick={() => startEdit(habit)}
                            title={t.edit}
                            aria-label={t.edit}
                            className="rounded p-1.5 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => onUpdateHabit(habit.id, { archived: !habit.archived })}
                          title={habit.archived ? t.restore : t.archive}
                          aria-label={habit.archived ? t.restore : t.archive}
                          className="rounded p-1.5 text-slate-500 hover:bg-amber-500/10 hover:text-amber-300"
                        >
                          {habit.archived ? (
                            <ArchiveRestore className="h-4 w-4" />
                          ) : (
                            <Archive className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          onClick={() => onDeleteHabit(habit.id)}
                          title={t.delete}
                          aria-label={t.delete}
                          className="rounded p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
