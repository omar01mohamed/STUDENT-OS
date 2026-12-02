import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiScheduleSuggestion,
  BlockType,
  Course,
  Language,
  ScheduleBlock,
  Task,
  TimetableEntry,
} from '../types';
import {
  blockTypeLabels,
  copy,
  formatNumber,
  formatTime,
  localizeError,
  timetableSessionTypeLabels,
} from '../lib/i18n';
import { blocksOverlap, isValidTimeRange } from '../lib/recurrence';
import { getTimetableEntriesForDate } from '../lib/timetable';

interface ScheduleViewProps {
  lang: Language;
  selectedDate: string;
  onDateChange: (date: string) => void;
  courses: Course[];
  timetableEntries: TimetableEntry[];
  schedules: ScheduleBlock[];
  tasks: Task[];
  aiBusy: boolean;
  aiDraft: AiScheduleSuggestion | null;
  undoAvailable: boolean;
  onDiscardDraft: () => void;
  onUndo: () => Promise<void>;
  onSyncTimetableToDate: (dateIso: string) => Promise<{
    added: ScheduleBlock[];
    skippedDuplicates: number;
    skippedOverlaps: number;
  }>;
  onCreateBlock: (payload: Omit<ScheduleBlock, 'id' | 'userId'>) => Promise<void>;
  onUpdateBlock: (id: string, payload: Partial<ScheduleBlock>) => Promise<void>;
  onDeleteBlock: (id: string) => Promise<void>;
  onAiGenerate: (date: string) => Promise<void>;
  onAiAdjust: (date: string, instruction: string) => Promise<void>;
  onApplyDraft: (date: string, draft: AiScheduleSuggestion) => Promise<void>;
}

const BLOCK_COLOR: Record<BlockType, string> = {
  focus: 'border-s-blue-500 bg-blue-500/5',
  task: 'border-s-emerald-500 bg-emerald-500/5',
  event: 'border-s-violet-500 bg-violet-500/5',
  break: 'border-s-amber-500 bg-amber-500/5',
};

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  lang,
  selectedDate,
  onDateChange,
  courses,
  timetableEntries,
  schedules,
  tasks,
  aiBusy,
  aiDraft,
  undoAvailable,
  onDiscardDraft,
  onUndo,
  onSyncTimetableToDate,
  onCreateBlock,
  onUpdateBlock,
  onDeleteBlock,
  onAiGenerate,
  onAiAdjust,
  onApplyDraft,
}) => {
  const t = copy[lang];
  const [title, setTitle] = useState('');
  const [blockType, setBlockType] = useState<BlockType>('task');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [taskId, setTaskId] = useState('');
  const [adjustInstruction, setAdjustInstruction] = useState('');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);

  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState<BlockType>('task');
  const [editStart, setEditStart] = useState('09:00');
  const [editEnd, setEditEnd] = useState('10:00');

  useEffect(() => {
    setScheduleError(null);
    setSyncMessage(null);
  }, [selectedDate]);

  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const dayClasses = getTimetableEntriesForDate(timetableEntries, selectedDate);

  const dayBlocks = schedules
    .filter((b) => b.date === selectedDate)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const openTasks = tasks.filter((x) => x.status !== 'done');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setScheduleError(null);

    if (!isValidTimeRange(startTime, endTime)) {
      setScheduleError(localizeError('End time must be later than start time.', lang));
      return;
    }
    if (dayBlocks.some((b) => blocksOverlap(startTime, endTime, b.startTime, b.endTime))) {
      setScheduleError(localizeError('Timeblock overlaps with an existing scheduled block.', lang));
      return;
    }

    try {
      await onCreateBlock({
        title: title.trim(),
        blockType,
        date: selectedDate,
        startTime,
        endTime,
        taskId: taskId || null,
        notes: null,
        isCompleted: false,
      });
      setTitle('');
      setTaskId('');
    } catch (err) {
      setScheduleError(localizeError(err, lang));
    }
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adjustInstruction.trim().length < 3 || aiBusy) return;
    setScheduleError(null);
    try {
      await onAiAdjust(selectedDate, adjustInstruction.trim());
      setAdjustInstruction('');
    } catch (err) {
      setScheduleError(localizeError(err, lang));
    }
  };

  const startEdit = (block: ScheduleBlock) => {
    setScheduleError(null);
    setEditingBlockId(block.id);
    setEditTitle(block.title);
    setEditType(block.blockType);
    setEditStart(block.startTime);
    setEditEnd(block.endTime);
  };

  const saveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBlockId || !editTitle.trim()) return;
    setScheduleError(null);

    if (!isValidTimeRange(editStart, editEnd)) {
      setScheduleError(localizeError('End time must be later than start time.', lang));
      return;
    }
    if (
      dayBlocks.some(
        (b) => b.id !== editingBlockId && blocksOverlap(editStart, editEnd, b.startTime, b.endTime)
      )
    ) {
      setScheduleError(localizeError('Timeblock overlaps with an existing scheduled block.', lang));
      return;
    }

    try {
      await onUpdateBlock(editingBlockId, {
        title: editTitle.trim(),
        blockType: editType,
        startTime: editStart,
        endTime: editEnd,
      });
      setEditingBlockId(null);
    } catch (err) {
      setScheduleError(localizeError(err, lang));
    }
  };

  const handleApply = async () => {
    if (!aiDraft) return;
    setScheduleError(null);
    try {
      await onApplyDraft(selectedDate, aiDraft);
    } catch (err) {
      setScheduleError(localizeError(err, lang));
    }
  };

  const handleUndo = async () => {
    setScheduleError(null);
    try {
      await onUndo();
    } catch (err) {
      setScheduleError(localizeError(err, lang));
    }
  };

  return (
    <div className="space-y-6">
      {/* Date & AI Planner Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center gap-3">
          <label className="text-sm font-medium text-slate-300">
            {lang === 'ar' ? 'التاريخ:' : 'Date:'}
          </label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => onDateChange(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {undoAvailable && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {t.undo}
            </button>
          )}
          <button
            onClick={() => onAiGenerate(selectedDate)}
            disabled={aiBusy}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {aiBusy ? (lang === 'ar' ? 'جاري التخطيط...' : 'Generating...') : t.aiPlanDay}
          </button>
        </div>
      </div>

      {dayClasses.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {lang === 'ar' ? 'حصص الجامعة في هذا اليوم' : 'University Classes on This Date'}
            </h3>
            <button
              type="button"
              disabled={syncBusy}
              onClick={async () => {
                setSyncBusy(true);
                setScheduleError(null);
                setSyncMessage(null);
                try {
                  const res = await onSyncTimetableToDate(selectedDate);
                  const skipped = res.skippedDuplicates + res.skippedOverlaps;
                  setSyncMessage(
                    lang === 'ar'
                      ? `تمت إضافة ${formatNumber(res.added.length, lang)} حصة${
                          skipped > 0
                            ? ` (تم تخطي ${formatNumber(skipped, lang)} موجودة مسبقاً أو متعارضة)`
                            : ''
                        }.`
                      : `Added ${res.added.length} class(es)${
                          skipped > 0 ? ` (${skipped} already synced or overlapping)` : ''
                        }.`
                  );
                } catch (err) {
                  setScheduleError(localizeError(err, lang));
                } finally {
                  setSyncBusy(false);
                }
              }}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {lang === 'ar' ? 'مزامنة الحصص مع المخطط' : 'Sync Classes to Planner'}
            </button>
          </div>
          {syncMessage && <p className="text-xs text-emerald-300">{syncMessage}</p>}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dayClasses.map((entry) => {
              const course = entry.courseId ? courseMap.get(entry.courseId) : undefined;
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: course?.color || '#3B82F6' }}
                    />
                    <span className="truncate font-medium text-slate-200">
                      {course ? `${course.code}: ` : ''}
                      {entry.title}
                    </span>
                    <span className="shrink-0 text-slate-500">
                      ({timetableSessionTypeLabels[lang][entry.sessionType]})
                    </span>
                  </div>
                  <span dir="ltr" className="shrink-0 font-mono text-slate-400">
                    {formatTime(entry.startTime, lang)}-{formatTime(entry.endTime, lang)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {scheduleError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{scheduleError}</span>
          <button
            type="button"
            onClick={() => setScheduleError(null)}
            title={t.cancel}
            aria-label={t.cancel}
            className="text-rose-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* AI Draft Preview */}
      {aiDraft && (
        <div className="space-y-3 rounded-xl border border-blue-500/40 bg-blue-950/25 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-blue-200">
                  {lang === 'ar' ? 'مسودة الجدول الذكي' : 'AI Schedule Proposal'}
                </h3>
                <span className="rounded border border-blue-400/30 bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-200">
                  {aiDraft.source === 'gemini' ? t.aiSourceGemini : t.aiSourceLocal}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-blue-300/80">{aiDraft.summary}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDiscardDraft}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                {t.discardDraft}
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                <Check className="h-4 w-4" />
                {t.applySchedule}
              </button>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {aiDraft.blocks.map((blk, i) => (
              <div
                key={i}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/90 px-3 py-2 text-xs"
              >
                <span className="truncate font-medium text-slate-200">{blk.title}</span>
                <span dir="ltr" className="inline-block font-mono text-slate-400">
                  {formatTime(blk.startTime, lang)}-{formatTime(blk.endTime, lang)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* AI Schedule Adjustment */}
      <form
        onSubmit={handleAdjust}
        className="flex flex-col gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:flex-row"
      >
        <input
          type="text"
          value={adjustInstruction}
          onChange={(e) => setAdjustInstruction(e.target.value)}
          placeholder={
            lang === 'ar'
              ? 'اطلب تعديل الجدول (مثال: "انقل المهام المسائية للصباح")'
              : 'Ask AI to adjust your day (e.g., "Move deep work to morning and add a 30m lunch")'
          }
          className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={aiBusy || adjustInstruction.trim().length < 3}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-sm font-medium text-blue-300 hover:bg-blue-500/20 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {lang === 'ar' ? 'تعديل بالذكاء' : 'AI Adjust'}
        </button>
      </form>

      {/* Add Block Form */}
      <form
        onSubmit={handleAdd}
        className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={lang === 'ar' ? 'عنوان الفترة...' : 'Timeblock title...'}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
        />
        <select
          value={blockType}
          onChange={(e) => setBlockType(e.target.value as BlockType)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
        >
          <option value="task">{blockTypeLabels[lang].task}</option>
          <option value="focus">{blockTypeLabels[lang].focus}</option>
          <option value="event">{blockTypeLabels[lang].event}</option>
          <option value="break">{blockTypeLabels[lang].break}</option>
        </select>
        <input
          type="time"
          value={startTime}
          onChange={(e) => setStartTime(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200"
        />
        <input
          type="time"
          value={endTime}
          onChange={(e) => setEndTime(e.target.value)}
          className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          {t.addBlock}
        </button>
        {openTasks.length > 0 && (
          <div className="sm:col-span-2 lg:col-span-6">
            <select
              value={taskId}
              onChange={(e) => {
                setTaskId(e.target.value);
                const chosen = openTasks.find((x) => x.id === e.target.value);
                if (chosen && !title.trim()) setTitle(chosen.title);
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300"
            >
              <option value="">
                {lang === 'ar' ? 'ربط بمهمة (اختياري)' : 'Link to existing task (optional)'}
              </option>
              {openTasks.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </form>

      {editingBlockId && (
        <form
          onSubmit={saveEdit}
          className="grid gap-3 rounded-xl border border-blue-500/40 bg-slate-900 p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <input
            type="text"
            value={editTitle}
            onChange={(e) => setEditTitle(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 sm:col-span-2"
          />
          <select
            value={editType}
            onChange={(e) => setEditType(e.target.value as BlockType)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
          >
            <option value="task">{blockTypeLabels[lang].task}</option>
            <option value="focus">{blockTypeLabels[lang].focus}</option>
            <option value="event">{blockTypeLabels[lang].event}</option>
            <option value="break">{blockTypeLabels[lang].break}</option>
          </select>
          <input
            type="time"
            value={editStart}
            onChange={(e) => setEditStart(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200"
          />
          <input
            type="time"
            value={editEnd}
            onChange={(e) => setEditEnd(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200"
          />
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
            >
              {t.save}
            </button>
            <button
              type="button"
              onClick={() => setEditingBlockId(null)}
              title={t.cancel}
              aria-label={t.cancel}
              className="rounded-lg border border-slate-700 p-2 text-slate-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </form>
      )}

      {/* Timeline List */}
      <div className="space-y-2.5">
        {dayBlocks.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-8 text-center text-sm text-slate-500">
            {lang === 'ar'
              ? 'لا توجد فترات لهذا اليوم. أضف فترة أو استخدم المخطط الذكي.'
              : 'No blocks scheduled for this date. Add one manually or click AI Plan My Day.'}
          </div>
        ) : (
          dayBlocks.map((block) => (
            <div
              key={block.id}
              className={`flex items-center justify-between gap-3 rounded-xl border border-slate-800 border-s-4 px-4 py-3 ${
                BLOCK_COLOR[block.blockType]
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                <button
                  onClick={() => onUpdateBlock(block.id, { isCompleted: !block.isCompleted })}
                  className="text-slate-400 hover:text-emerald-400"
                >
                  {block.isCompleted ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  ) : (
                    <Circle className="h-5 w-5" />
                  )}
                </button>
                <div className="min-w-0">
                  <p
                    className={`truncate text-sm font-medium ${
                      block.isCompleted ? 'text-slate-500 line-through' : 'text-slate-100'
                    }`}
                  >
                    {block.title}
                  </p>
                  <p className="text-xs text-slate-400">
                    <span dir="ltr" className="inline-block font-mono">
                      {formatTime(block.startTime, lang)} — {formatTime(block.endTime, lang)}
                    </span>{' '}
                    · {blockTypeLabels[lang][block.blockType]}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => startEdit(block)}
                  title={t.edit}
                  aria-label={t.edit}
                  className="rounded p-1.5 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  onClick={() => onDeleteBlock(block.id)}
                  title={t.delete}
                  aria-label={t.delete}
                  className="rounded p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
