import React, { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  User as UserIcon,
  X,
} from 'lucide-react';
import type {
  Course,
  Language,
  ScheduleBlock,
  TimetableEntry,
  TimetableSessionType,
  WeekdayIndex,
} from '../types';
import {
  copy,
  formatNumber,
  formatShortDate,
  formatShortMonthDay,
  formatTime,
  getLocalCalendarDateStr,
  getLocale,
  localizeError,
  parseLocalIsoDate,
  timetableSessionTypeLabels,
} from '../lib/i18n';
import { isValidTimeRange } from '../lib/recurrence';
import {
  findOverlappingTimetableEntry,
  getTimetableEntriesForDate,
  getWeekDatesFromAnchor,
  getWeekdayFromIsoDate,
} from '../lib/timetable';

interface TimetableViewProps {
  lang: Language;
  todayDate: string;
  selectedDate: string;
  courses: Course[];
  timetableEntries: TimetableEntry[];
  schedules: ScheduleBlock[];
  onCreateEntry: (
    payload: Partial<TimetableEntry> & {
      title: string;
      startTime: string;
      endTime: string;
    }
  ) => Promise<void>;
  onUpdateEntry: (id: string, payload: Partial<TimetableEntry>) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onSyncDateToSchedule: (dateIso: string) => Promise<{
    added: ScheduleBlock[];
    skippedDuplicates: number;
    skippedOverlaps: number;
  }>;
  onSelectDateForPlanner: (dateIso: string) => void;
}

export const TimetableView: React.FC<TimetableViewProps> = ({
  lang,
  todayDate,
  selectedDate,
  courses,
  timetableEntries,
  schedules,
  onCreateEntry,
  onUpdateEntry,
  onDeleteEntry,
  onSyncDateToSchedule,
  onSelectDateForPlanner,
}) => {
  const t = copy[lang];
  const [weekAnchor, setWeekAnchor] = useState(selectedDate || todayDate);
  const [mobileDayIso, setMobileDayIso] = useState(selectedDate || todayDate);
  const [syncDate, setSyncDate] = useState(selectedDate || todayDate);
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [sessionFilter, setSessionFilter] = useState<'all' | TimetableSessionType>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Entry form state
  const [courseId, setCourseId] = useState('');
  const [sessionType, setSessionType] = useState<TimetableSessionType>('lecture');
  const [title, setTitle] = useState('');
  const [isRecurringWeekly, setIsRecurringWeekly] = useState(true);
  const [dayOfWeek, setDayOfWeek] = useState<WeekdayIndex>(
    () => getWeekdayFromIsoDate(todayDate) ?? 0
  );
  const [specificDate, setSpecificDate] = useState(todayDate);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [location, setLocation] = useState('');
  const [instructor, setInstructor] = useState('');
  const [notes, setNotes] = useState('');

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const weekdayLongNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(getLocale(lang), { weekday: 'long' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + i)));
  }, [lang]);

  const weekdayShortNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(getLocale(lang), { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + i)));
  }, [lang]);

  const weekDates = useMemo(() => getWeekDatesFromAnchor(weekAnchor), [weekAnchor]);

  const weekRangeLabel = useMemo(() => {
    return `${formatShortMonthDay(weekDates[0], lang)} — ${formatShortMonthDay(weekDates[6], lang)}`;
  }, [weekDates, lang]);

  const filteredEntries = useMemo(() => {
    return timetableEntries.filter((entry) => {
      if (courseFilter !== 'all' && (entry.courseId || '') !== courseFilter) return false;
      if (sessionFilter !== 'all' && entry.sessionType !== sessionFilter) return false;
      return true;
    });
  }, [timetableEntries, courseFilter, sessionFilter]);

  const syncedEntryIdsForSyncDate = useMemo(() => {
    return new Set(
      schedules
        .filter((s) => s.date === syncDate && s.timetableEntryId)
        .map((s) => s.timetableEntryId!)
    );
  }, [schedules, syncDate]);

  const resetForm = () => {
    setEditingId(null);
    setCourseId('');
    setSessionType('lecture');
    setTitle('');
    setIsRecurringWeekly(true);
    setDayOfWeek(getWeekdayFromIsoDate(todayDate) ?? 0);
    setSpecificDate(todayDate);
    setStartTime('09:00');
    setEndTime('10:30');
    setLocation('');
    setInstructor('');
    setNotes('');
    setFormOpen(false);
  };

  const openCreateForm = (prefillDateIso?: string) => {
    resetForm();
    setErrorMsg(null);
    if (prefillDateIso) {
      const wd = getWeekdayFromIsoDate(prefillDateIso);
      if (wd !== null) setDayOfWeek(wd);
      setSpecificDate(prefillDateIso);
    }
    setFormOpen(true);
  };

  const openEditForm = (entry: TimetableEntry) => {
    setErrorMsg(null);
    setEditingId(entry.id);
    setCourseId(entry.courseId ?? '');
    setSessionType(entry.sessionType);
    setTitle(entry.title);
    setIsRecurringWeekly(entry.isRecurringWeekly);
    setDayOfWeek(entry.dayOfWeek);
    setSpecificDate(entry.specificDate ?? todayDate);
    setStartTime(entry.startTime);
    setEndTime(entry.endTime);
    setLocation(entry.location ?? '');
    setInstructor(entry.instructor ?? '');
    setNotes(entry.notes ?? '');
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg(localizeError('Timetable title is required.', lang));
      return;
    }
    if (!isValidTimeRange(startTime, endTime)) {
      setErrorMsg(localizeError('End time must be later than start time.', lang));
      return;
    }
    if (!isRecurringWeekly && !/^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
      setErrorMsg(
        localizeError('Specific date is required for non-recurring timetable entries.', lang)
      );
      return;
    }

    const effectiveDay = !isRecurringWeekly
      ? getWeekdayFromIsoDate(specificDate) ?? dayOfWeek
      : dayOfWeek;

    const overlap = findOverlappingTimetableEntry(
      timetableEntries,
      {
        dayOfWeek: effectiveDay,
        startTime,
        endTime,
        isRecurringWeekly,
        specificDate: isRecurringWeekly ? null : specificDate,
      },
      editingId ?? undefined
    );
    if (overlap) {
      setErrorMsg(
        localizeError('Timetable entry overlaps with an existing class on this day.', lang)
      );
      return;
    }

    setBusy(true);
    try {
      const payload = {
        courseId: courseId || null,
        sessionType,
        title: title.trim(),
        isRecurringWeekly,
        dayOfWeek: effectiveDay,
        specificDate: isRecurringWeekly ? null : specificDate,
        startTime,
        endTime,
        location: location.trim() || null,
        instructor: instructor.trim() || null,
        notes: notes.trim() || null,
      };
      if (editingId) {
        await onUpdateEntry(editingId, payload);
      } else {
        await onCreateEntry(payload);
      }
      resetForm();
    } catch (err) {
      setErrorMsg(localizeError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await onDeleteEntry(id);
      if (editingId === id) resetForm();
    } catch (err) {
      setErrorMsg(localizeError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const shiftWeek = (deltaDays: number) => {
    const base = parseLocalIsoDate(weekAnchor) ?? new Date();
    base.setDate(base.getDate() + deltaDays);
    const nextIso = getLocalCalendarDateStr(base);
    setWeekAnchor(nextIso);
    const nextWeek = getWeekDatesFromAnchor(nextIso);
    if (!nextWeek.includes(mobileDayIso)) {
      setMobileDayIso(nextWeek[0]);
    }
  };

  const jumpToToday = () => {
    setWeekAnchor(todayDate);
    setMobileDayIso(todayDate);
    setSyncDate(todayDate);
  };

  const handleSync = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg(null);
    setSyncNotice(null);
    try {
      const result = await onSyncDateToSchedule(syncDate);
      const addedCount = result.added.length;
      const skipped = result.skippedDuplicates + result.skippedOverlaps;
      if (addedCount === 0 && skipped === 0) {
        setSyncNotice(
          lang === 'ar'
            ? `لا توجد حصص مجدولة في يوم ${formatShortDate(syncDate, lang)}.`
            : `No timetable classes scheduled for ${formatShortDate(syncDate, lang)}.`
        );
      } else {
        setSyncNotice(
          lang === 'ar'
            ? `تمت مزامنة ${formatNumber(addedCount, lang)} حصة إلى المخطط${
                skipped > 0 ? ` (تم تخطي ${formatNumber(skipped, lang)} متكررة أو متعارضة)` : ''
              }.`
            : `Synced ${addedCount} class(es) to Planner${
                skipped > 0 ? ` (${skipped} duplicate or overlapping skipped)` : ''
              }.`
        );
      }
    } catch (err) {
      setErrorMsg(localizeError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const renderEntryCard = (entry: TimetableEntry) => {
    const course = entry.courseId ? courseMap.get(entry.courseId) : undefined;
    const accentColor = course?.color || '#3B82F6';
    const isSyncedForTarget = syncedEntryIdsForSyncDate.has(entry.id);

    return (
      <div
        key={entry.id}
        className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/75 p-3 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              {course && (
                <span dir="ltr" className="font-mono font-semibold text-slate-200">
                  {course.code}
                </span>
              )}
              <span>{timetableSessionTypeLabels[lang][entry.sessionType]}</span>
              {!entry.isRecurringWeekly && (
                <span>· {lang === 'ar' ? 'مرة واحدة' : 'One-time'}</span>
              )}
              {isSyncedForTarget && (
                <span className="text-emerald-400">
                  · {lang === 'ar' ? 'مُزامَن' : 'Synced'}
                </span>
              )}
            </div>
            <p className="font-medium leading-snug text-slate-100">{entry.title}</p>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => openEditForm(entry)}
              title={t.edit}
              aria-label={t.edit}
              className="rounded p-1 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleDelete(entry.id)}
              title={t.delete}
              aria-label={t.delete}
              className="rounded p-1 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-1 text-[11px] text-slate-400">
          <p dir="ltr" className="font-mono tabular-nums text-slate-300">
            {formatTime(entry.startTime, lang)} — {formatTime(entry.endTime, lang)}
          </p>
          {entry.location && (
            <p className="flex items-center gap-1 truncate">
              <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
              <span className="truncate">{entry.location}</span>
            </p>
          )}
          {(entry.instructor || course?.instructor) && (
            <p className="flex items-center gap-1 truncate">
              <UserIcon className="h-3 w-3 shrink-0 text-slate-500" />
              <span className="truncate">{entry.instructor || course?.instructor}</span>
            </p>
          )}
        </div>
      </div>
    );
  };

  const activeMobileEntries = getTimetableEntriesForDate(filteredEntries, mobileDayIso);

  return (
    <div className="space-y-5">
      {/* Header Controls & Week Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex items-center gap-3">
          <CalendarRange className="h-5 w-5 text-blue-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-100">{weekRangeLabel}</h2>
            <p className="text-xs text-slate-400">
              {formatNumber(filteredEntries.length, lang)}{' '}
              {lang === 'ar' ? 'حصة في الجدول الدراسي' : 'class session(s) configured'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            aria-label={lang === 'ar' ? 'تصفية حسب المقرر' : 'Filter by course'}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">{lang === 'ar' ? 'كل المقررات' : 'All Courses'}</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>

          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value as 'all' | TimetableSessionType)}
            aria-label={lang === 'ar' ? 'تصفية حسب نوع الحصة' : 'Filter by session type'}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">{lang === 'ar' ? 'كل الأنواع' : 'All Types'}</option>
            <option value="lecture">{timetableSessionTypeLabels[lang].lecture}</option>
            <option value="section">{timetableSessionTypeLabels[lang].section}</option>
            <option value="lab">{timetableSessionTypeLabels[lang].lab}</option>
          </select>

          <button
            type="button"
            onClick={jumpToToday}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-white"
          >
            {t.today}
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftWeek(-7)}
              title={lang === 'ar' ? 'الأسبوع السابق' : 'Previous week'}
              aria-label={lang === 'ar' ? 'الأسبوع السابق' : 'Previous week'}
              className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4 rtl:rotate-180" />
            </button>
            <button
              type="button"
              onClick={() => shiftWeek(7)}
              title={lang === 'ar' ? 'الأسبوع التالي' : 'Next week'}
              aria-label={lang === 'ar' ? 'الأسبوع التالي' : 'Next week'}
              className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-300 hover:text-white"
            >
              <ChevronRight className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => (formOpen && !editingId ? resetForm() : openCreateForm())}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            <Plus className="h-4 w-4" />
            {t.addTimetableEntry}
          </button>
        </div>
      </div>

      {/* Sync to Daily Planner Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <CalendarPlus className="h-4 w-4 text-emerald-400" />
          <span>{lang === 'ar' ? 'مزامنة حصص يوم:' : 'Sync classes for:'}</span>
          <input
            type="date"
            value={syncDate}
            onChange={(e) => {
              setSyncDate(e.target.value);
              setSyncNotice(null);
            }}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleSync}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            {lang === 'ar' ? 'مزامنة مع المخطط' : 'Sync to Planner'}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onSelectDateForPlanner(syncDate)}
          className="text-xs font-medium text-blue-400 hover:text-blue-300"
        >
          {lang === 'ar' ? 'فتح هذا اليوم في المخطط' : 'Open Date in Planner'}
        </button>
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          <span>{syncNotice}</span>
          <button type="button" onClick={() => setSyncNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Create / Edit Entry Form */}
      {formOpen && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-blue-500/40 bg-slate-900 p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-blue-200">
              {editingId
                ? lang === 'ar'
                  ? 'تعديل الحصة الدراسية'
                  : 'Edit Timetable Class'
                : lang === 'ar'
                  ? 'إضافة محاضرة / سكشن / معمل'
                  : 'Add Lecture, Section, or Lab'}
            </h3>
            <button type="button" onClick={resetForm} className="text-slate-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'المقرر (اختياري)' : 'Course (Optional)'}
              </label>
              <select
                value={courseId}
                onChange={(e) => {
                  const nextCourseId = e.target.value;
                  setCourseId(nextCourseId);
                  const chosen = courses.find((c) => c.id === nextCourseId);
                  if (chosen) {
                    if (!instructor.trim() && chosen.instructor) setInstructor(chosen.instructor);
                    if (!title.trim()) setTitle(chosen.name);
                  }
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
              >
                <option value="">{lang === 'ar' ? 'غير مرتبط بمقرر' : 'General / No Course'}</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'نوع الجلسة' : 'Session Type'}
              </label>
              <select
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value as TimetableSessionType)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
              >
                <option value="lecture">{timetableSessionTypeLabels[lang].lecture}</option>
                <option value="section">{timetableSessionTypeLabels[lang].section}</option>
                <option value="lab">{timetableSessionTypeLabels[lang].lab}</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'عنوان المحاضرة / الحصة *' : 'Class Title *'}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  lang === 'ar' ? 'مثال: محاضرة الخوارزميات - قاعة 3' : 'e.g., Algorithms Lecture'
                }
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'التكرار' : 'Schedule Pattern'}
              </label>
              <button
                type="button"
                onClick={() => setIsRecurringWeekly((v) => !v)}
                className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                  isRecurringWeekly
                    ? 'border-blue-500/40 bg-blue-500/15 text-blue-200'
                    : 'border-slate-700 bg-slate-950 text-slate-300'
                }`}
              >
                <Repeat className="h-3.5 w-3.5" />
                {isRecurringWeekly
                  ? lang === 'ar'
                    ? 'أسبوعي متكرر'
                    : 'Weekly Recurring'
                  : lang === 'ar'
                    ? 'تاريخ محدد'
                    : 'Specific Date'}
              </button>
            </div>

            {isRecurringWeekly ? (
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  {lang === 'ar' ? 'اليوم' : 'Day of Week'}
                </label>
                <select
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value) as WeekdayIndex)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
                >
                  {weekdayLongNames.map((label, idx) => (
                    <option key={idx} value={idx}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  {lang === 'ar' ? 'التاريخ المحدد *' : 'Specific Date *'}
                </label>
                <input
                  type="date"
                  value={specificDate}
                  onChange={(e) => setSpecificDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'وقت البدء' : 'Start Time'}
              </label>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'وقت الانتهاء' : 'End Time'}
              </label>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-200"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'القاعة / المكان' : 'Location / Room'}
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder={lang === 'ar' ? 'قاعة B204' : 'Room B204'}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'المحاضر (اختياري)' : 'Instructor (Optional)'}
              </label>
              <input
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder={lang === 'ar' ? 'اسم المحاضر' : 'Instructor name'}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'ملاحظات' : 'Notes'}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={lang === 'ar' ? 'ملاحظات إضافية...' : 'Optional notes...'}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-300 hover:text-white"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {editingId ? t.save : t.addTimetableEntry}
            </button>
          </div>
        </form>
      )}

      {/* Mobile Day Selector + Stacked Cards */}
      <div className="space-y-3 lg:hidden">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {weekDates.map((iso, idx) => {
            const isToday = iso === todayDate;
            const isActive = iso === mobileDayIso;
            const count = getTimetableEntriesForDate(filteredEntries, iso).length;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setMobileDayIso(iso)}
                className={`flex min-w-[74px] shrink-0 flex-col items-center rounded-xl border px-3 py-2 text-xs transition-colors ${
                  isActive
                    ? 'border-blue-500 bg-blue-600 text-white'
                    : isToday
                      ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                      : 'border-slate-800 bg-slate-900/70 text-slate-300'
                }`}
              >
                <span className="font-medium">{weekdayShortNames[idx]}</span>
                <span className="mt-0.5 font-mono text-[11px] opacity-85">
                  {formatShortMonthDay(iso, lang)}
                </span>
                <span className="mt-1 font-mono text-[10px] opacity-75">
                  {formatNumber(count, lang)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">
              {formatShortDate(mobileDayIso, lang)}
            </h3>
            <button
              type="button"
              onClick={() => openCreateForm(mobileDayIso)}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.addTimetableEntry}
            </button>
          </div>
          {activeMobileEntries.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">
              {lang === 'ar' ? 'لا توجد محاضرات أو حصص في هذا اليوم.' : 'No classes scheduled for this day.'}
            </p>
          ) : (
            <div className="space-y-2.5">{activeMobileEntries.map(renderEntryCard)}</div>
          )}
        </div>
      </div>

      {/* Desktop Weekly Grid */}
      <div className="hidden gap-3 lg:grid lg:grid-cols-7">
        {weekDates.map((iso, idx) => {
          const isToday = iso === todayDate;
          const dayEntries = getTimetableEntriesForDate(filteredEntries, iso);
          return (
            <div
              key={iso}
              className={`flex min-h-[260px] flex-col rounded-xl border p-3 ${
                isToday
                  ? 'border-emerald-500/40 bg-emerald-950/15'
                  : 'border-slate-800 bg-slate-900/60'
              }`}
            >
              <div className="mb-3 flex items-center justify-between gap-1 border-b border-slate-800/80 pb-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-slate-200">
                    {weekdayShortNames[idx]}
                  </p>
                  <p className={`font-mono text-[11px] ${isToday ? 'text-emerald-300' : 'text-slate-500'}`}>
                    {formatShortMonthDay(iso, lang)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateForm(iso)}
                  title={t.addTimetableEntry}
                  aria-label={t.addTimetableEntry}
                  className="rounded p-1 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 space-y-2">
                {dayEntries.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-600">—</p>
                ) : (
                  dayEntries.map(renderEntryCard)
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
