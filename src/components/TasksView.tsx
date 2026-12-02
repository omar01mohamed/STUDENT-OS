import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiPrioritySuggestion,
  Course,
  Goal,
  Language,
  RecurrenceType,
  Task,
  TaskCategory,
  TaskPriority,
  TaskStatus,
  TaskWorkType,
} from '../types';
import {
  copy,
  formatNumber,
  formatShortDate,
  formatTime,
  localizeError,
  recurrenceLabels,
  taskCategoryLabels,
  taskPriorityLabels,
  taskStatusLabels,
  taskWorkTypeLabels,
} from '../lib/i18n';

interface TasksViewProps {
  lang: Language;
  todayDate: string;
  courses: Course[];
  tasks: Task[];
  goals: Goal[];
  aiBusy: boolean;
  prioritySuggestion: AiPrioritySuggestion | null;
  onCreateTask: (payload: Partial<Task> & { title: string }) => Promise<void>;
  onUpdateTask: (id: string, payload: Partial<Task>) => Promise<void>;
  onScheduleToday: (taskId: string) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
  onAiSmartAdd: (input: string) => Promise<void>;
  onAiPrioritize: () => Promise<void>;
}

type TaskSortMode = 'default' | 'priority' | 'dueDate' | 'scheduled' | 'duration';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const PRIORITY_STYLE: Record<TaskPriority, string> = {
  urgent: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  high: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  medium: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
  low: 'bg-slate-800 text-slate-300 border-slate-700',
};

export const TasksView: React.FC<TasksViewProps> = ({
  lang,
  todayDate,
  courses,
  tasks,
  goals,
  aiBusy,
  prioritySuggestion,
  onCreateTask,
  onUpdateTask,
  onScheduleToday,
  onDeleteTask,
  onAiSmartAdd,
  onAiPrioritize,
}) => {
  const t = copy[lang];
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [category, setCategory] = useState<TaskCategory>('work');
  const [dueDate, setDueDate] = useState(todayDate);
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [recurrence, setRecurrence] = useState<RecurrenceType>('none');
  const [goalId, setGoalId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [workType, setWorkType] = useState<TaskWorkType>('general');
  const [aiInput, setAiInput] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<TaskSortMode>('default');
  const [searchQuery, setSearchQuery] = useState('');
  const [taskError, setTaskError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPriority, setEditPriority] = useState<TaskPriority>('medium');
  const [editCategory, setEditCategory] = useState<TaskCategory>('general');
  const [editDueDate, setEditDueDate] = useState('');
  const [editScheduledDate, setEditScheduledDate] = useState('');
  const [editScheduledStart, setEditScheduledStart] = useState('');
  const [editDuration, setEditDuration] = useState(30);
  const [editRecurrence, setEditRecurrence] = useState<RecurrenceType>('none');
  const [editGoalId, setEditGoalId] = useState('');
  const [editCourseId, setEditCourseId] = useState('');
  const [editWorkType, setEditWorkType] = useState<TaskWorkType>('general');

  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g.title])), [goals]);
  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const filtered = useMemo(() => {
    const matching = tasks.filter((item) => {
      const matchesStatus = statusFilter === 'all' ? true : item.status === statusFilter;
      const matchesCourse =
        courseFilter === 'all'
          ? true
          : courseFilter === 'unassigned'
            ? !item.courseId
            : item.courseId === courseFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q);
      return matchesStatus && matchesCourse && matchesSearch;
    });

    if (sortBy === 'default') return matching;

    return [...matching].sort((a, b) => {
      if (sortBy === 'priority') {
        const diff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        if (diff !== 0) return diff;
      } else if (sortBy === 'dueDate') {
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) {
          return a.dueDate.localeCompare(b.dueDate);
        }
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
      } else if (sortBy === 'scheduled') {
        const aKey = a.scheduledDate ? `${a.scheduledDate} ${a.scheduledStart || '99:99'}` : null;
        const bKey = b.scheduledDate ? `${b.scheduledDate} ${b.scheduledStart || '99:99'}` : null;
        if (aKey && bKey && aKey !== bKey) return aKey.localeCompare(bKey);
        if (aKey && !bKey) return -1;
        if (!aKey && bKey) return 1;
      } else if (sortBy === 'duration') {
        if (a.durationMinutes !== b.durationMinutes) {
          return a.durationMinutes - b.durationMinutes;
        }
      }
      return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    });
  }, [tasks, statusFilter, courseFilter, searchQuery, sortBy]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setTaskError(null);
    await onCreateTask({
      title: title.trim(),
      priority,
      category,
      dueDate: dueDate || null,
      durationMinutes,
      recurrence,
      goalId: goalId || null,
      courseId: courseId || null,
      workType: courseId ? workType : null,
    });
    setTitle('');
  };

  const handleAiParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiInput.trim().length < 2 || aiBusy) return;
    setTaskError(null);
    await onAiSmartAdd(aiInput.trim());
    setAiInput('');
  };

  const startEdit = (task: Task) => {
    setTaskError(null);
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description ?? '');
    setEditPriority(task.priority);
    setEditCategory(task.category);
    setEditDueDate(task.dueDate ?? '');
    setEditScheduledDate(task.scheduledDate ?? '');
    setEditScheduledStart(task.scheduledStart ?? '');
    setEditDuration(task.durationMinutes);
    setEditRecurrence(task.recurrence);
    setEditGoalId(task.goalId ?? '');
    setEditCourseId(task.courseId ?? '');
    setEditWorkType(task.workType ?? 'general');
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editTitle.trim()) return;
    setTaskError(null);

    if ((editScheduledDate && !editScheduledStart) || (!editScheduledDate && editScheduledStart)) {
      setTaskError(
        lang === 'ar'
          ? 'يرجى تحديد تاريخ ووقت الجدولة معاً أو مسحهما معاً.'
          : 'Please specify both scheduled date and start time, or clear both.'
      );
      return;
    }

    try {
      await onUpdateTask(editingId, {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        priority: editPriority,
        category: editCategory,
        dueDate: editDueDate || null,
        scheduledDate: editScheduledDate || null,
        scheduledStart: editScheduledStart || null,
        durationMinutes: editDuration,
        recurrence: editRecurrence,
        goalId: editGoalId || null,
        courseId: editCourseId || null,
        workType: editCourseId ? editWorkType : null,
      });
      setEditingId(null);
    } catch (err) {
      setTaskError(localizeError(err, lang));
    }
  };

  const handleScheduleTodayClick = async (taskId: string) => {
    setTaskError(null);
    try {
      await onScheduleToday(taskId);
    } catch (err) {
      setTaskError(localizeError(err, lang));
    }
  };

  return (
    <div className="space-y-6">
      {/* AI Quick Add & Prioritize */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4 lg:flex-row lg:items-center">
        <form onSubmit={handleAiParse} className="flex flex-1 flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={aiInput}
            onChange={(e) => setAiInput(e.target.value)}
            placeholder={t.aiQuickAddPlaceholder}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={aiBusy || aiInput.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {t.aiParseAndAdd}
          </button>
        </form>
        <button
          onClick={onAiPrioritize}
          disabled={aiBusy}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-sm font-medium text-blue-300 hover:bg-blue-500/20 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {t.aiPrioritize}
        </button>
      </div>

      {taskError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{taskError}</span>
          <button
            type="button"
            onClick={() => setTaskError(null)}
            title={t.cancel}
            aria-label={t.cancel}
            className="text-rose-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* AI Recommendations Banner */}
      {prioritySuggestion && (
        <div className="rounded-xl border border-blue-500/30 bg-blue-950/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-blue-200">{prioritySuggestion.summary}</p>
            <span className="rounded border border-blue-400/30 bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-200">
              {prioritySuggestion.source === 'gemini' ? t.aiSourceGemini : t.aiSourceLocal}
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {prioritySuggestion.recommendations.map((rec) => (
              <div
                key={rec.taskId}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-100">{rec.title}</p>
                  <p className="truncate text-slate-400">{rec.reason}</p>
                </div>
                <button
                  onClick={() => onUpdateTask(rec.taskId, { priority: rec.suggestedPriority })}
                  className="shrink-0 rounded bg-blue-600/30 px-2 py-1 font-medium text-blue-200 hover:bg-blue-600/50"
                >
                  {lang === 'ar'
                    ? `تعيين: ${taskPriorityLabels[lang][rec.suggestedPriority]}`
                    : `Set ${taskPriorityLabels[lang][rec.suggestedPriority]}`}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manual Task Creation Form */}
      <form
        onSubmit={handleCreate}
        className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={lang === 'ar' ? 'عنوان المهمة...' : 'Task title...'}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none sm:col-span-2"
        />
        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as TaskPriority)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        >
          <option value="low">{taskPriorityLabels[lang].low}</option>
          <option value="medium">{taskPriorityLabels[lang].medium}</option>
          <option value="high">{taskPriorityLabels[lang].high}</option>
          <option value="urgent">{taskPriorityLabels[lang].urgent}</option>
        </select>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as TaskCategory)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        >
          <option value="work">{taskCategoryLabels[lang].work}</option>
          <option value="personal">{taskCategoryLabels[lang].personal}</option>
          <option value="health">{taskCategoryLabels[lang].health}</option>
          <option value="learning">{taskCategoryLabels[lang].learning}</option>
          <option value="finance">{taskCategoryLabels[lang].finance}</option>
          <option value="general">{taskCategoryLabels[lang].general}</option>
        </select>
        <input
          type="date"
          value={dueDate}
          onChange={(e) => setDueDate(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          {t.addTask}
        </button>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 sm:col-span-2 lg:col-span-6">
          <label className="flex items-center gap-2">
            <span>{lang === 'ar' ? 'المدة (دقيقة):' : 'Duration (min):'}</span>
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 30)}
              className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
            />
          </label>
          <label className="flex items-center gap-2">
            <span>{lang === 'ar' ? 'التكرار:' : 'Recurrence:'}</span>
            <select
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
            >
              <option value="none">{recurrenceLabels[lang].none}</option>
              <option value="daily">{recurrenceLabels[lang].daily}</option>
              <option value="weekly">{recurrenceLabels[lang].weekly}</option>
              <option value="monthly">{recurrenceLabels[lang].monthly}</option>
            </select>
          </label>
          {goals.length > 0 && (
            <label className="flex items-center gap-2">
              <span>{lang === 'ar' ? 'ربط بهدف:' : 'Goal:'}</span>
              <select
                value={goalId}
                onChange={(e) => setGoalId(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
              >
                <option value="">{lang === 'ar' ? 'بدون هدف' : 'No goal'}</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {courses.length > 0 && (
            <>
              <label className="flex items-center gap-2">
                <span>{lang === 'ar' ? 'المقرر:' : 'Course:'}</span>
                <select
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
                >
                  <option value="">{lang === 'ar' ? 'بدون مقرر' : 'No course'}</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </label>
              {courseId && (
                <label className="flex items-center gap-2">
                  <span>{lang === 'ar' ? 'النوع الأكاديمي:' : 'Work type:'}</span>
                  <select
                    value={workType}
                    onChange={(e) => setWorkType(e.target.value as TaskWorkType)}
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-slate-200"
                  >
                    {(Object.keys(taskWorkTypeLabels[lang]) as TaskWorkType[]).map((wt) => (
                      <option key={wt} value={wt}>
                        {taskWorkTypeLabels[lang][wt]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
        </div>
      </form>

      {/* Filter Tabs + Sort + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(['all', 'todo', 'in_progress', 'done'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                statusFilter === status
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {taskStatusLabels[lang][status]}
            </button>
          ))}
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {courses.length > 0 && (
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              aria-label={lang === 'ar' ? 'تصفية حسب المقرر' : 'Filter by course'}
              className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value="all">{lang === 'ar' ? 'كل المقررات' : 'All Courses'}</option>
              <option value="unassigned">{lang === 'ar' ? 'غير مرتبط بمقرر' : 'No Course'}</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code}
                </option>
              ))}
            </select>
          )}
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as TaskSortMode)}
            aria-label={lang === 'ar' ? 'ترتيب المهام' : 'Sort tasks'}
            className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="default">{lang === 'ar' ? 'الترتيب: الافتراضي' : 'Sort: Default'}</option>
            <option value="priority">{lang === 'ar' ? 'الترتيب: الأولوية' : 'Sort: Priority'}</option>
            <option value="dueDate">
              {lang === 'ar' ? 'الترتيب: تاريخ الاستحقاق' : 'Sort: Due Date'}
            </option>
            <option value="scheduled">
              {lang === 'ar' ? 'الترتيب: المجدولة أولاً' : 'Sort: Scheduled'}
            </option>
            <option value="duration">
              {lang === 'ar' ? 'الترتيب: المدة (الأقصر)' : 'Sort: Duration (Shortest)'}
            </option>
          </select>
          <div className="relative flex-1 sm:w-56 sm:flex-initial">
            <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث في المهام...' : 'Search tasks...'}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pe-3 ps-9 text-sm text-slate-200 placeholder:text-slate-500"
            />
          </div>
        </div>
      </div>

      {/* Edit Task Modal */}
      {editingId && (
        <form
          onSubmit={saveEdit}
          className="space-y-3 rounded-xl border border-blue-500/40 bg-slate-900 p-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-blue-200">
              {lang === 'ar' ? 'تعديل المهمة' : 'Edit Task'}
            </h3>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              title={t.cancel}
              aria-label={t.cancel}
              className="text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              placeholder={lang === 'ar' ? 'عنوان المهمة...' : 'Task title...'}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
            />
            <select
              value={editPriority}
              onChange={(e) => setEditPriority(e.target.value as TaskPriority)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="low">{taskPriorityLabels[lang].low}</option>
              <option value="medium">{taskPriorityLabels[lang].medium}</option>
              <option value="high">{taskPriorityLabels[lang].high}</option>
              <option value="urgent">{taskPriorityLabels[lang].urgent}</option>
            </select>
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value as TaskCategory)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="work">{taskCategoryLabels[lang].work}</option>
              <option value="personal">{taskCategoryLabels[lang].personal}</option>
              <option value="health">{taskCategoryLabels[lang].health}</option>
              <option value="learning">{taskCategoryLabels[lang].learning}</option>
              <option value="finance">{taskCategoryLabels[lang].finance}</option>
              <option value="general">{taskCategoryLabels[lang].general}</option>
            </select>
            <input
              type="date"
              aria-label={lang === 'ar' ? 'تاريخ الاستحقاق' : 'Due date'}
              title={lang === 'ar' ? 'تاريخ الاستحقاق' : 'Due date'}
              value={editDueDate}
              onChange={(e) => setEditDueDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            />
            <input
              type="number"
              min={5}
              max={480}
              step={5}
              value={editDuration}
              onChange={(e) => setEditDuration(Number(e.target.value) || 30)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            />
            <select
              value={editRecurrence}
              onChange={(e) => setEditRecurrence(e.target.value as RecurrenceType)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="none">{recurrenceLabels[lang].none}</option>
              <option value="daily">{recurrenceLabels[lang].daily}</option>
              <option value="weekly">{recurrenceLabels[lang].weekly}</option>
              <option value="monthly">{recurrenceLabels[lang].monthly}</option>
            </select>
            <select
              value={editGoalId}
              onChange={(e) => setEditGoalId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
            >
              <option value="">{lang === 'ar' ? 'بدون هدف' : 'No goal'}</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <span className="text-slate-400">
                {lang === 'ar' ? 'تاريخ الجدولة:' : 'Scheduled date:'}
              </span>
              <input
                type="date"
                value={editScheduledDate}
                onChange={(e) => setEditScheduledDate(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
              />
            </label>
            <label className="flex items-center gap-2">
              <span className="text-slate-400">
                {lang === 'ar' ? 'وقت البدء:' : 'Start time:'}
              </span>
              <input
                type="time"
                value={editScheduledStart}
                onChange={(e) => setEditScheduledStart(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-200"
              />
            </label>
            {(editScheduledDate || editScheduledStart) && (
              <button
                type="button"
                onClick={() => {
                  setEditScheduledDate('');
                  setEditScheduledStart('');
                }}
                className="rounded border border-slate-700 px-2 py-1 text-[11px] text-slate-400 hover:text-white"
              >
                {lang === 'ar' ? 'إلغاء الجدولة' : 'Clear schedule'}
              </button>
            )}
            {courses.length > 0 && (
              <>
                <label className="flex items-center gap-2">
                  <span className="text-slate-400">
                    {lang === 'ar' ? 'المقرر:' : 'Course:'}
                  </span>
                  <select
                    value={editCourseId}
                    onChange={(e) => setEditCourseId(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="">{lang === 'ar' ? 'بدون مقرر' : 'No course'}</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                {editCourseId && (
                  <label className="flex items-center gap-2">
                    <span className="text-slate-400">
                      {lang === 'ar' ? 'النوع:' : 'Type:'}
                    </span>
                    <select
                      value={editWorkType}
                      onChange={(e) => setEditWorkType(e.target.value as TaskWorkType)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                    >
                      {(Object.keys(taskWorkTypeLabels[lang]) as TaskWorkType[]).map((wt) => (
                        <option key={wt} value={wt}>
                          {taskWorkTypeLabels[lang][wt]}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </>
            )}
          </div>
          <textarea
            rows={2}
            value={editDescription}
            onChange={(e) => setEditDescription(e.target.value)}
            placeholder={lang === 'ar' ? 'وصف إضافي...' : 'Notes / description...'}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 p-2.5 text-sm text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs text-slate-300"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              {lang === 'ar' ? 'حفظ التغييرات' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}

      {/* Task List */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-500">
            {lang === 'ar' ? 'لا توجد مهام مطابقة.' : 'No tasks in this view.'}
          </div>
        ) : (
          filtered.map((task) => {
            const linkedGoalTitle = task.goalId ? goalMap.get(task.goalId) : undefined;
            const linkedCourse = task.courseId ? courseMap.get(task.courseId) : undefined;
            return (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <button
                    onClick={() =>
                      onUpdateTask(task.id, {
                        status: task.status === 'done' ? 'todo' : 'done',
                      })
                    }
                    className="text-slate-400 hover:text-emerald-400"
                  >
                    {task.status === 'done' ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Circle className="h-5 w-5" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <p
                      className={`truncate text-sm font-medium ${
                        task.status === 'done' ? 'text-slate-500 line-through' : 'text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      {linkedCourse && (
                        <span className="inline-flex items-center gap-1.5 text-slate-200">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: linkedCourse.color }}
                          />
                          <span dir="ltr" className="font-mono font-medium">
                            {linkedCourse.code}
                          </span>
                          {task.workType && (
                            <span className="text-slate-400">
                              · {taskWorkTypeLabels[lang][task.workType]}
                            </span>
                          )}
                        </span>
                      )}
                      <span>
                        {linkedCourse ? '· ' : ''}
                        {taskCategoryLabels[lang][task.category]}
                      </span>
                      <span>
                        · {formatNumber(task.durationMinutes, lang)}
                        {t.unitMinutesShort}
                      </span>
                      {task.dueDate && (
                        <span>
                          · {lang === 'ar' ? 'الاستحقاق:' : 'Due'}{' '}
                          {formatShortDate(task.dueDate, lang)}
                        </span>
                      )}
                      {task.recurrence !== 'none' && (
                        <span>· {recurrenceLabels[lang][task.recurrence]}</span>
                      )}
                      {linkedGoalTitle && (
                        <span className="inline-flex items-center gap-1 rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] text-violet-200">
                          <Target className="h-3 w-3" />
                          {linkedGoalTitle}
                        </span>
                      )}
                      {task.scheduledDate && (
                        <span className="inline-flex items-center gap-1 rounded bg-blue-500/15 px-1.5 py-0.5 text-[11px] text-blue-200">
                          <CalendarClock className="h-3 w-3" />
                          <span>{formatShortDate(task.scheduledDate, lang)}</span>
                          {task.scheduledStart && (
                            <span dir="ltr" className="font-mono">
                              {formatTime(task.scheduledStart, lang)}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {task.status !== 'done' && !task.scheduledDate && (
                    <button
                      type="button"
                      onClick={() => handleScheduleTodayClick(task.id)}
                      className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <CalendarClock className="h-3.5 w-3.5" />
                      {t.scheduleToday}
                    </button>
                  )}
                  <span
                    className={`rounded border px-2 py-0.5 text-xs font-medium ${
                      PRIORITY_STYLE[task.priority]
                    }`}
                  >
                    {taskPriorityLabels[lang][task.priority]}
                  </span>
                  <select
                    value={task.status}
                    onChange={(e) =>
                      onUpdateTask(task.id, { status: e.target.value as TaskStatus })
                    }
                    className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-300"
                  >
                    <option value="todo">{taskStatusLabels[lang].todo}</option>
                    <option value="in_progress">{taskStatusLabels[lang].in_progress}</option>
                    <option value="done">{taskStatusLabels[lang].done}</option>
                  </select>
                  <button
                    onClick={() => startEdit(task)}
                    title={t.edit}
                    aria-label={t.edit}
                    className="rounded p-1.5 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => onDeleteTask(task.id)}
                    title={t.delete}
                    aria-label={t.delete}
                    className="rounded p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
