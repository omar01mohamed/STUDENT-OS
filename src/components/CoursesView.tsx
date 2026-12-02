import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CalendarRange,
  CheckCircle2,
  Circle,
  Clock,
  GraduationCap,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Course,
  Exam,
  FocusSession,
  Goal,
  Language,
  SyllabusTopic,
  Task,
  TaskPriority,
  TaskWorkType,
  TimetableEntry,
} from '../types';
import {
  copy,
  examTypeLabels,
  formatNumber,
  formatShortDate,
  formatTime,
  getLocale,
  localizeError,
  taskPriorityLabels,
  taskSubmissionStatusLabels,
  taskWorkTypeLabels,
  timetableSessionTypeLabels,
} from '../lib/i18n';

interface CoursesViewProps {
  lang: Language;
  todayDate: string;
  courses: Course[];
  exams: Exam[];
  timetableEntries: TimetableEntry[];
  tasks: Task[];
  focusSessions: FocusSession[];
  goals: Goal[];
  onCreateCourse: (
    payload: Partial<Omit<Course, 'syllabusTopics'>> & {
      code: string;
      name: string;
      syllabusTopics?: Array<string | Partial<SyllabusTopic>>;
    }
  ) => Promise<void>;
  onUpdateCourse: (
    id: string,
    payload: Partial<Omit<Course, 'syllabusTopics'>> & {
      syllabusTopics?: Array<string | Partial<SyllabusTopic>>;
    }
  ) => Promise<void>;
  onDeleteCourse: (id: string) => Promise<void>;
  onCreateTask: (payload: Partial<Task> & { title: string }) => Promise<void>;
  onUpdateTask: (id: string, payload: Partial<Task>) => Promise<void>;
  onNavigateToTimetable: () => void;
}

type CourseSortMode = 'default' | 'code' | 'credits' | 'progress';

const COURSE_COLORS = [
  '#3B82F6',
  '#10B981',
  '#8B5CF6',
  '#F59E0B',
  '#EF4444',
  '#06B6D4',
  '#EC4899',
];

function getCourseSyllabusProgress(course: Course): {
  completed: number;
  total: number;
  percent: number;
} {
  const total = course.syllabusTopics.length;
  if (total === 0) return { completed: 0, total: 0, percent: 0 };
  const completed = course.syllabusTopics.filter((t) => t.completed).length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
  };
}

export const CoursesView: React.FC<CoursesViewProps> = ({
  lang,
  todayDate,
  courses,
  exams,
  timetableEntries,
  tasks,
  focusSessions,
  goals,
  onCreateCourse,
  onUpdateCourse,
  onDeleteCourse,
  onCreateTask,
  onUpdateTask,
  onNavigateToTimetable,
}) => {
  const t = copy[lang];
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Course form fields
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [instructor, setInstructor] = useState('');
  const [credits, setCredits] = useState(3);
  const [semester, setSemester] = useState('');
  const [color, setColor] = useState('#3B82F6');
  const [targetGrade, setTargetGrade] = useState('');
  const [topicDrafts, setTopicDrafts] = useState<SyllabusTopic[]>([]);
  const [newTopicTitle, setNewTopicTitle] = useState('');

  // Overview search, filter, sort
  const [searchQuery, setSearchQuery] = useState('');
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<CourseSortMode>('default');

  // Details view quick task + topic state
  const [detailTopicInput, setDetailTopicInput] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskWorkType, setTaskWorkType] = useState<TaskWorkType>('assignment');
  const [taskPriority, setTaskPriority] = useState<TaskPriority>('medium');
  const [taskDueDate, setTaskDueDate] = useState(todayDate);
  const [taskDuration, setTaskDuration] = useState(45);
  const [taskWeight, setTaskWeight] = useState('');
  const [taskGoalId, setTaskGoalId] = useState('');

  const weekdayNames = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(getLocale(lang), { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2023, 0, 1 + i)));
  }, [lang]);

  const semesters = useMemo(() => {
    const unique = new Set<string>();
    for (const c of courses) {
      if (c.semester) unique.add(c.semester);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [courses]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = courses.filter((c) => {
      if (semesterFilter !== 'all' && (c.semester || '') !== semesterFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.instructor || '').toLowerCase().includes(q) ||
        (c.semester || '').toLowerCase().includes(q)
      );
    });

    if (sortBy === 'default') return list;

    return [...list].sort((a, b) => {
      if (sortBy === 'code') return a.code.localeCompare(b.code);
      if (sortBy === 'credits') return b.credits - a.credits || a.code.localeCompare(b.code);
      if (sortBy === 'progress') {
        return getCourseSyllabusProgress(b).percent - getCourseSyllabusProgress(a).percent;
      }
      return 0;
    });
  }, [courses, searchQuery, semesterFilter, sortBy]);

  const overallStats = useMemo(() => {
    const totalCredits = courses.reduce((sum, c) => sum + c.credits, 0);
    const totalTopics = courses.reduce((sum, c) => sum + c.syllabusTopics.length, 0);
    const completedTopics = courses.reduce(
      (sum, c) => sum + c.syllabusTopics.filter((tp) => tp.completed).length,
      0
    );
    const syllabusPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
    const openCourseTasks = tasks.filter((tk) => tk.courseId && tk.status !== 'done').length;
    return {
      totalCredits,
      totalTopics,
      completedTopics,
      syllabusPercent,
      openCourseTasks,
    };
  }, [courses, tasks]);

  const selectedCourse = useMemo(
    () => (selectedCourseId ? courses.find((c) => c.id === selectedCourseId) ?? null : null),
    [courses, selectedCourseId]
  );

  const resetForm = () => {
    setEditingCourseId(null);
    setCode('');
    setName('');
    setInstructor('');
    setCredits(3);
    setSemester('');
    setColor('#3B82F6');
    setTargetGrade('');
    setTopicDrafts([]);
    setNewTopicTitle('');
    setFormOpen(false);
  };

  const openCreateForm = () => {
    resetForm();
    setViewError(null);
    setFormOpen(true);
  };

  const openEditForm = (course: Course) => {
    setViewError(null);
    setEditingCourseId(course.id);
    setCode(course.code);
    setName(course.name);
    setInstructor(course.instructor ?? '');
    setCredits(course.credits);
    setSemester(course.semester ?? '');
    setColor(course.color || '#3B82F6');
    setTargetGrade(course.targetGrade ?? '');
    setTopicDrafts(course.syllabusTopics.map((tp) => ({ ...tp })));
    setNewTopicTitle('');
    setFormOpen(true);
  };

  const handleAddDraftTopic = () => {
    const trimmed = newTopicTitle.trim();
    if (!trimmed) return;
    setTopicDrafts((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        title: trimmed,
        completed: false,
        notes: null,
      },
    ]);
    setNewTopicTitle('');
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setViewError(null);

    if (!code.trim() || !name.trim()) {
      setViewError(localizeError('Course code and name are required.', lang));
      return;
    }

    const pendingTopic = newTopicTitle.trim();
    const finalTopics = pendingTopic
      ? [
          ...topicDrafts,
          { id: crypto.randomUUID(), title: pendingTopic, completed: false, notes: null },
        ]
      : topicDrafts;

    setBusy(true);
    try {
      const payload = {
        code: code.trim(),
        name: name.trim(),
        instructor: instructor.trim() || null,
        credits,
        semester: semester.trim() || null,
        color,
        targetGrade: targetGrade.trim() || null,
        syllabusTopics: finalTopics,
      };
      if (editingCourseId) {
        await onUpdateCourse(editingCourseId, payload);
      } else {
        await onCreateCourse(payload);
      }
      resetForm();
    } catch (err) {
      setViewError(localizeError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    if (busy) return;
    setBusy(true);
    setViewError(null);
    try {
      await onDeleteCourse(courseId);
      setConfirmDeleteId(null);
      if (selectedCourseId === courseId) {
        setSelectedCourseId(null);
      }
      if (editingCourseId === courseId) {
        resetForm();
      }
    } catch (err) {
      setViewError(localizeError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSyllabusTopic = async (course: Course, topicId: string) => {
    setViewError(null);
    const updatedTopics = course.syllabusTopics.map((tp) =>
      tp.id === topicId ? { ...tp, completed: !tp.completed } : tp
    );
    try {
      await onUpdateCourse(course.id, { syllabusTopics: updatedTopics });
    } catch (err) {
      setViewError(localizeError(err, lang));
    }
  };

  const handleAddDetailTopic = async (e: React.FormEvent, course: Course) => {
    e.preventDefault();
    const trimmed = detailTopicInput.trim();
    if (!trimmed) return;
    setViewError(null);
    try {
      await onUpdateCourse(course.id, {
        syllabusTopics: [
          ...course.syllabusTopics,
          { id: crypto.randomUUID(), title: trimmed, completed: false, notes: null },
        ],
      });
      setDetailTopicInput('');
    } catch (err) {
      setViewError(localizeError(err, lang));
    }
  };

  const handleRemoveDetailTopic = async (course: Course, topicId: string) => {
    setViewError(null);
    try {
      await onUpdateCourse(course.id, {
        syllabusTopics: course.syllabusTopics.filter((tp) => tp.id !== topicId),
      });
    } catch (err) {
      setViewError(localizeError(err, lang));
    }
  };

  const handleCreateCourseTask = async (e: React.FormEvent, courseId: string) => {
    e.preventDefault();
    if (!taskTitle.trim() || busy) return;
    setViewError(null);
    setBusy(true);
    try {
      const parsedWeight = taskWeight.trim() === '' ? null : Number(taskWeight);
      await onCreateTask({
        title: taskTitle.trim(),
        courseId,
        workType: taskWorkType,
        category: 'learning',
        priority: taskPriority,
        dueDate: taskDueDate || null,
        durationMinutes: taskDuration,
        weightPercent:
          parsedWeight !== null && Number.isFinite(parsedWeight) ? parsedWeight : null,
        goalId: taskGoalId || null,
        submissionStatus: 'not_started',
      });
      setTaskTitle('');
      setTaskWeight('');
    } catch (err) {
      setViewError(localizeError(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const renderCourseForm = () => (
    <form
      onSubmit={handleSaveCourse}
      className="space-y-4 rounded-xl border border-blue-500/40 bg-slate-900 p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-blue-200">
          {editingCourseId
            ? lang === 'ar'
              ? 'تعديل المقرر'
              : 'Edit Course'
            : lang === 'ar'
              ? 'إضافة مقرر جامعي جديد'
              : 'Add University Course'}
        </h3>
        <button
          type="button"
          onClick={resetForm}
          title={t.cancel}
          aria-label={t.cancel}
          className="text-slate-400 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'رمز المقرر *' : 'Course Code *'}
          </label>
          <input
            type="text"
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="CS 201"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'اسم المقرر *' : 'Course Name *'}
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={lang === 'ar' ? 'هياكل البيانات والخوارزميات' : 'Data Structures & Algorithms'}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'الساعات المعتمدة' : 'Credit Hours'}
          </label>
          <input
            type="number"
            min={0}
            max={30}
            value={credits}
            onChange={(e) => setCredits(Math.max(0, Math.min(30, Number(e.target.value) || 0)))}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'المحاضر / الأستاذ' : 'Instructor'}
          </label>
          <input
            type="text"
            value={instructor}
            onChange={(e) => setInstructor(e.target.value)}
            placeholder={lang === 'ar' ? 'د. أحمد...' : 'Dr. Smith'}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'الفصل الدراسي' : 'Semester'}
          </label>
          <input
            type="text"
            value={semester}
            onChange={(e) => setSemester(e.target.value)}
            placeholder={lang === 'ar' ? 'خريف 2026' : 'Fall 2026'}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'التقدير المستهدف' : 'Target Grade'}
          </label>
          <input
            type="text"
            value={targetGrade}
            onChange={(e) => setTargetGrade(e.target.value)}
            placeholder="A / 95%"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs text-slate-400">
            {lang === 'ar' ? 'لون المقرر' : 'Course Color'}
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1.5">
            {COURSE_COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setColor(swatch)}
                aria-label={swatch}
                className={`h-6 w-6 rounded-full border transition-transform ${
                  color === swatch
                    ? 'scale-110 border-white ring-2 ring-blue-400/50'
                    : 'border-slate-700'
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label={lang === 'ar' ? 'اختيار لون مخصص' : 'Custom color'}
              className="h-6 w-8 cursor-pointer rounded border border-slate-700 bg-slate-950 p-0.5"
            />
          </div>
        </div>
      </div>

      {/* Syllabus Topics Editor */}
      <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-300">
            {lang === 'ar' ? 'موضوعات المنهج الدراسي' : 'Syllabus Topics'}
          </span>
          <span className="font-mono text-xs text-slate-500">
            {formatNumber(topicDrafts.length, lang)}
          </span>
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={newTopicTitle}
            onChange={(e) => setNewTopicTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddDraftTopic();
              }
            }}
            placeholder={lang === 'ar' ? 'أضف وحدة أو موضوعاً في المنهج...' : 'Add syllabus topic...'}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="button"
            onClick={handleAddDraftTopic}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500"
          >
            <Plus className="h-3.5 w-3.5" />
            {lang === 'ar' ? 'إضافة' : 'Add'}
          </button>
        </div>
        {topicDrafts.length > 0 && (
          <ul className="space-y-1.5 pt-1">
            {topicDrafts.map((tp, idx) => (
              <li
                key={tp.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/70 px-3 py-1.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() =>
                    setTopicDrafts((prev) =>
                      prev.map((item) =>
                        item.id === tp.id ? { ...item, completed: !item.completed } : item
                      )
                    )
                  }
                  className="flex min-w-0 flex-1 items-center gap-2 text-start text-slate-200"
                >
                  {tp.completed ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-slate-500" />
                  )}
                  <span className="font-mono text-slate-500">{formatNumber(idx + 1, lang)}.</span>
                  <span className={`truncate ${tp.completed ? 'text-slate-500 line-through' : ''}`}>
                    {tp.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setTopicDrafts((prev) => prev.filter((item) => item.id !== tp.id))
                  }
                  aria-label={t.delete}
                  className="text-slate-500 hover:text-rose-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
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
          {editingCourseId
            ? lang === 'ar'
              ? 'حفظ التغييرات'
              : 'Save Course'
            : t.addCourse}
        </button>
      </div>
    </form>
  );

  // Course Details View
  if (selectedCourse) {
    const courseTasks = tasks.filter((tk) => tk.courseId === selectedCourse.id);
    const doneTasks = courseTasks.filter((tk) => tk.status === 'done').length;
    const courseTaskIds = new Set(courseTasks.map((tk) => tk.id));
    const loggedFocusMinutes = focusSessions
      .filter((s) => s.taskId && courseTaskIds.has(s.taskId))
      .reduce((sum, s) => sum + s.actualMinutes, 0);
    const courseExams = exams
      .filter((ex) => ex.courseId === selectedCourse.id)
      .sort((a, b) => a.examDate.localeCompare(b.examDate));
    const courseClasses = timetableEntries
      .filter((entry) => entry.courseId === selectedCourse.id)
      .sort(
        (a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)
      );
    const syllabusStats = getCourseSyllabusProgress(selectedCourse);

    return (
      <div className="space-y-6">
        {/* Back + Actions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedCourseId(null)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-700"
          >
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            {lang === 'ar' ? 'العودة إلى المقررات' : 'Back to Courses'}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditForm(selectedCourse)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-blue-500/50 hover:text-blue-300"
            >
              <Pencil className="h-3.5 w-3.5" />
              {t.edit}
            </button>
            {confirmDeleteId === selectedCourse.id ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDeleteCourse(selectedCourse.id)}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
                >
                  {lang === 'ar' ? 'تأكيد حذف المقرر' : 'Confirm Delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300"
                >
                  {t.cancel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedCourse.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t.delete}
              </button>
            )}
          </div>
        </div>

        {confirmDeleteId === selectedCourse.id && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
            {lang === 'ar'
              ? 'حذف المقرر يزيل سجل المقرر فقط ويحتفظ بجميع المهام والاختبارات والحصص المرتبطة دون حذفها.'
              : 'Deleting this course preserves all linked tasks, exams, and timetable classes.'}
          </div>
        )}

        {viewError && (
          <div className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <span>{viewError}</span>
            <button type="button" onClick={() => setViewError(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {formOpen && editingCourseId === selectedCourse.id && renderCourseForm()}

        {/* Course Summary Header */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: selectedCourse.color }}
                />
                <span dir="ltr" className="font-mono font-semibold text-slate-200">
                  {selectedCourse.code}
                </span>
                {selectedCourse.semester && <span>· {selectedCourse.semester}</span>}
                <span>
                  ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatNumber(selectedCourse.credits, lang)}
                  </span>{' '}
                  {lang === 'ar' ? 'ساعات معتمدة' : 'credits'}
                </span>
                {selectedCourse.targetGrade && (
                  <span>
                    · {lang === 'ar' ? 'الهدف:' : 'Target'} {selectedCourse.targetGrade}
                  </span>
                )}
              </div>
              <h2 className="text-xl font-semibold text-slate-100">{selectedCourse.name}</h2>
              {selectedCourse.instructor && (
                <p className="text-sm text-slate-400">
                  {lang === 'ar' ? 'المحاضر:' : 'Instructor:'} {selectedCourse.instructor}
                </p>
              )}
            </div>

            <div className="min-w-[180px] space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{lang === 'ar' ? 'تقدم المنهج' : 'Syllabus Progress'}</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {formatNumber(syllabusStats.percent, lang)}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${syllabusStats.percent}%`,
                    backgroundColor: selectedCourse.color,
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Course Real Study Progress Metrics */}
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <span className="text-xs text-slate-400">
              {lang === 'ar' ? 'وحدات المنهج' : 'Syllabus Topics'}
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {formatNumber(syllabusStats.completed, lang)}/{formatNumber(syllabusStats.total, lang)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <span className="text-xs text-slate-400">
              {lang === 'ar' ? 'مهام المقرر' : 'Course Tasks'}
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {formatNumber(doneTasks, lang)}/{formatNumber(courseTasks.length, lang)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <span className="text-xs text-slate-400">
              {lang === 'ar' ? 'ساعات التركيز المسجلة' : 'Study Focus Logged'}
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {formatNumber(loggedFocusMinutes, lang)}
              <span className="ms-1 text-sm font-normal text-slate-400">
                {t.unitMinutesShort}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <span className="text-xs text-slate-400">
              {lang === 'ar' ? 'الحصص الأسبوعية' : 'Scheduled Classes'}
            </span>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-100">
              {formatNumber(courseClasses.length, lang)}
            </p>
          </div>
        </div>

        {/* Two Column Details */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Syllabus Topics Checklist */}
          <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-100">
                {lang === 'ar' ? 'موضوعات المنهج' : 'Syllabus Topics'}
              </h3>
              <span className="font-mono text-xs tabular-nums text-slate-400">
                {formatNumber(syllabusStats.completed, lang)}/{formatNumber(syllabusStats.total, lang)}
              </span>
            </div>

            <form onSubmit={(e) => handleAddDetailTopic(e, selectedCourse)} className="flex gap-2">
              <input
                type="text"
                value={detailTopicInput}
                onChange={(e) => setDetailTopicInput(e.target.value)}
                placeholder={
                  lang === 'ar' ? 'إضافة موضوع جديد للمنهج...' : 'Add new syllabus topic...'
                }
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
              >
                <Plus className="h-3.5 w-3.5" />
                {lang === 'ar' ? 'إضافة' : 'Add'}
              </button>
            </form>

            {selectedCourse.syllabusTopics.length === 0 ? (
              <p className="py-4 text-center text-sm text-slate-500">
                {lang === 'ar'
                  ? 'لا توجد موضوعات منهج مضافة لهذا المقرر بعد.'
                  : 'No syllabus topics added yet.'}
              </p>
            ) : (
              <ul className="space-y-2">
                {selectedCourse.syllabusTopics.map((topic, idx) => (
                  <li
                    key={topic.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3 py-2"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSyllabusTopic(selectedCourse, topic.id)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                    >
                      {topic.completed ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-slate-500" />
                      )}
                      <span className="font-mono text-xs text-slate-500">
                        {formatNumber(idx + 1, lang)}.
                      </span>
                      <span
                        className={`truncate text-sm ${
                          topic.completed ? 'text-slate-500 line-through' : 'text-slate-200'
                        }`}
                      >
                        {topic.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveDetailTopic(selectedCourse, topic.id)}
                      title={t.delete}
                      aria-label={t.delete}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Timetable Classes + Exams */}
          <div className="space-y-6">
            <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-100">
                  {lang === 'ar' ? 'المحاضرات والحصص' : 'Lectures & Timetable'}
                </h3>
                <button
                  type="button"
                  onClick={onNavigateToTimetable}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  <CalendarRange className="h-3.5 w-3.5" />
                  {lang === 'ar' ? 'فتح الجدول الدراسي' : 'Open Timetable'}
                </button>
              </div>
              {courseClasses.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-500">
                  {lang === 'ar'
                    ? 'لا توجد محاضرات أو سكاشن مرتبطة بهذا المقرر.'
                    : 'No classes linked to this course yet.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {courseClasses.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">{entry.title}</p>
                        <p className="mt-0.5 text-slate-400">
                          {timetableSessionTypeLabels[lang][entry.sessionType]} ·{' '}
                          {entry.isRecurringWeekly
                            ? weekdayNames[entry.dayOfWeek]
                            : entry.specificDate
                              ? formatShortDate(entry.specificDate, lang)
                              : weekdayNames[entry.dayOfWeek]}
                          {entry.location ? ` · ${entry.location}` : ''}
                        </p>
                      </div>
                      <span dir="ltr" className="font-mono text-slate-300">
                        {formatTime(entry.startTime, lang)} - {formatTime(entry.endTime, lang)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-100">
                  {lang === 'ar' ? 'الاختبارات المرتبطة' : 'Course Exams'}
                </h3>
                <span className="font-mono text-xs text-slate-400">
                  {formatNumber(courseExams.length, lang)}
                </span>
              </div>
              {courseExams.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-500">
                  {lang === 'ar'
                    ? 'لا توجد اختبارات مسجلة لهذا المقرر.'
                    : 'No exams recorded for this course yet.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {courseExams.map((ex) => (
                    <li
                      key={ex.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-100">{ex.title}</p>
                        <p className="mt-0.5 text-slate-400">
                          {examTypeLabels[lang][ex.examType]} · {formatShortDate(ex.examDate, lang)}
                          {ex.location ? ` · ${ex.location}` : ''}
                          {ex.weightPercent !== null
                            ? ` · ${formatNumber(ex.weightPercent, lang)}%`
                            : ''}
                        </p>
                      </div>
                      {ex.startTime && (
                        <span dir="ltr" className="font-mono text-slate-300">
                          {formatTime(ex.startTime, lang)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>

        {/* Related Academic Tasks + Create Study Task */}
        <section className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">
              {lang === 'ar' ? 'المهام والواجبات الدراسية' : 'Academic Tasks & Study Items'}
            </h3>
            <span className="font-mono text-xs text-slate-400">
              {formatNumber(doneTasks, lang)}/{formatNumber(courseTasks.length, lang)}
            </span>
          </div>

          <form
            onSubmit={(e) => handleCreateCourseTask(e, selectedCourse.id)}
            className="grid gap-2.5 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 sm:grid-cols-2 lg:grid-cols-6"
          >
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder={
                lang === 'ar' ? 'أضف مهمة دراسة أو واجب للمقرر...' : 'Add study task or assignment...'
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 sm:col-span-2"
            />
            <select
              value={taskWorkType}
              onChange={(e) => setTaskWorkType(e.target.value as TaskWorkType)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            >
              {(Object.keys(taskWorkTypeLabels[lang]) as TaskWorkType[]).map((wt) => (
                <option key={wt} value={wt}>
                  {taskWorkTypeLabels[lang][wt]}
                </option>
              ))}
            </select>
            <select
              value={taskPriority}
              onChange={(e) => setTaskPriority(e.target.value as TaskPriority)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            >
              {(['low', 'medium', 'high', 'urgent'] as TaskPriority[]).map((p) => (
                <option key={p} value={p}>
                  {taskPriorityLabels[lang][p]}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={taskDueDate}
              onChange={(e) => setTaskDueDate(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            />
            <button
              type="submit"
              disabled={busy || !taskTitle.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {lang === 'ar' ? 'إضافة مهمة دراسة' : 'Add Study Task'}
            </button>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 sm:col-span-2 lg:col-span-6">
              <label className="flex items-center gap-2">
                <span>{lang === 'ar' ? 'المدة (د):' : 'Duration (m):'}</span>
                <input
                  type="number"
                  min={5}
                  max={480}
                  step={5}
                  value={taskDuration}
                  onChange={(e) => setTaskDuration(Number(e.target.value) || 30)}
                  className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200"
                />
              </label>
              <label className="flex items-center gap-2">
                <span>{lang === 'ar' ? 'الوزن %:' : 'Weight %:'}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={taskWeight}
                  onChange={(e) => setTaskWeight(e.target.value)}
                  placeholder="—"
                  className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200"
                />
              </label>
              {goals.length > 0 && (
                <label className="flex items-center gap-2">
                  <span>{lang === 'ar' ? 'الهدف:' : 'Goal:'}</span>
                  <select
                    value={taskGoalId}
                    onChange={(e) => setTaskGoalId(e.target.value)}
                    className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-200"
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
            </div>
          </form>

          {courseTasks.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">
              {lang === 'ar'
                ? 'لا توجد مهام مرتبطة بهذا المقرر بعد.'
                : 'No tasks linked to this course yet.'}
            </p>
          ) : (
            <ul className="space-y-2">
              {courseTasks.map((tk) => (
                <li
                  key={tk.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTask(tk.id, { status: tk.status === 'done' ? 'todo' : 'done' })
                      }
                      className="text-slate-400 hover:text-emerald-400"
                    >
                      {tk.status === 'done' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <Circle className="h-4 w-4" />
                      )}
                    </button>
                    <div className="min-w-0">
                      <p
                        className={`truncate text-sm font-medium ${
                          tk.status === 'done' ? 'text-slate-500 line-through' : 'text-slate-100'
                        }`}
                      >
                        {tk.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {tk.workType ? taskWorkTypeLabels[lang][tk.workType] : taskWorkTypeLabels[lang].general}{' '}
                        · {taskPriorityLabels[lang][tk.priority]} ·{' '}
                        {formatNumber(tk.durationMinutes, lang)}
                        {t.unitMinutesShort}
                        {tk.dueDate ? ` · ${formatShortDate(tk.dueDate, lang)}` : ''}
                        {tk.weightPercent !== null && tk.weightPercent !== undefined
                          ? ` · ${formatNumber(tk.weightPercent, lang)}%`
                          : ''}
                        {tk.submissionStatus
                          ? ` · ${taskSubmissionStatusLabels[lang][tk.submissionStatus]}`
                          : ''}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  }

  // Courses Overview Mode
  return (
    <div className="space-y-6">
      {/* Metrics Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'المقررات المسجلة' : 'Enrolled Courses'}</span>
            <BookOpen className="h-4 w-4 text-blue-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatNumber(courses.length, lang)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'إجمالي الساعات' : 'Total Credits'}</span>
            <GraduationCap className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatNumber(overallStats.totalCredits, lang)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'إنجاز المنهج' : 'Syllabus Progress'}</span>
            <CheckCircle2 className="h-4 w-4 text-violet-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatNumber(overallStats.syllabusPercent, lang)}%
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatNumber(overallStats.completedTopics, lang)}/
            {formatNumber(overallStats.totalTopics, lang)}{' '}
            {lang === 'ar' ? 'موضوع' : 'topics'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{lang === 'ar' ? 'مهام المقررات المفتوحة' : 'Open Study Tasks'}</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-100">
            {formatNumber(overallStats.openCourseTasks, lang)}
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث بالرمز أو اسم المقرر...' : 'Search code, course, instructor...'}
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pe-3 ps-9 text-sm text-slate-200 placeholder:text-slate-500"
            />
          </div>

          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            aria-label={lang === 'ar' ? 'تصفية حسب الفصل' : 'Filter by semester'}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="all">{lang === 'ar' ? 'كل الفصول الدراسية' : 'All Semesters'}</option>
            {semesters.map((sem) => (
              <option key={sem} value={sem}>
                {sem}
              </option>
            ))}
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as CourseSortMode)}
            aria-label={lang === 'ar' ? 'ترتيب المقررات' : 'Sort courses'}
            className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
          >
            <option value="default">{lang === 'ar' ? 'الترتيب: الافتراضي' : 'Sort: Default'}</option>
            <option value="code">{lang === 'ar' ? 'الترتيب: الرمز' : 'Sort: Code'}</option>
            <option value="credits">{lang === 'ar' ? 'الترتيب: الساعات' : 'Sort: Credits'}</option>
            <option value="progress">{lang === 'ar' ? 'الترتيب: التقدم' : 'Sort: Progress'}</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => (formOpen && !editingCourseId ? resetForm() : openCreateForm())}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
        >
          <Plus className="h-4 w-4" />
          {t.addCourse}
        </button>
      </div>

      {viewError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          <span>{viewError}</span>
          <button type="button" onClick={() => setViewError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {formOpen && renderCourseForm()}

      {/* Courses List */}
      {filteredCourses.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-3 text-sm text-slate-400">
            {courses.length === 0
              ? lang === 'ar'
                ? 'لم تُضف مقررات جامعية بعد. أضف أول مقرر لتتبع المنهج والواجبات والمحاضرات.'
                : 'No university courses added yet. Add your first course to organize syllabus topics, assignments, and lectures.'
              : lang === 'ar'
                ? 'لا توجد مقررات مطابقة لبحثك.'
                : 'No courses match your current search or filter.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredCourses.map((course) => {
            const syllabus = getCourseSyllabusProgress(course);
            const openTasksCount = tasks.filter(
              (tk) => tk.courseId === course.id && tk.status !== 'done'
            ).length;
            const weeklyClassCount = timetableEntries.filter(
              (entry) => entry.courseId === course.id
            ).length;
            const examsCount = exams.filter((ex) => ex.courseId === course.id).length;

            return (
              <article
                key={course.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: course.color }}
                        />
                        <span dir="ltr" className="font-mono font-semibold text-slate-200">
                          {course.code}
                        </span>
                        <span>
                          · {formatNumber(course.credits, lang)}{' '}
                          {lang === 'ar' ? 'س' : 'cr'}
                        </span>
                        {course.semester && <span>· {course.semester}</span>}
                        {course.targetGrade && (
                          <span>
                            · {lang === 'ar' ? 'الهدف' : 'Target'} {course.targetGrade}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-1 truncate text-base font-semibold text-slate-100">
                        {course.name}
                      </h3>
                      {course.instructor && (
                        <p className="mt-0.5 truncate text-xs text-slate-400">
                          {course.instructor}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(course)}
                        title={t.edit}
                        aria-label={t.edit}
                        className="rounded p-1.5 text-slate-500 hover:bg-blue-500/10 hover:text-blue-400"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId((cur) => (cur === course.id ? null : course.id))
                        }
                        title={t.delete}
                        aria-label={t.delete}
                        className="rounded p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {confirmDeleteId === course.id && (
                    <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                      <p>
                        {lang === 'ar'
                          ? 'سيتم حذف المقرر مع الاحتفاظ بالمهام والاختبارات والحصص المرتبطة.'
                          : 'Delete this course? Linked tasks, exams, and timetable classes will be kept.'}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteCourse(course.id)}
                          className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-500"
                        >
                          {lang === 'ar' ? 'نعم، احذف المقرر' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded border border-slate-700 px-2.5 py-1 text-slate-200"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Syllabus Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{lang === 'ar' ? 'تقدم المنهج' : 'Syllabus'}</span>
                      <span className="font-mono tabular-nums text-slate-300">
                        {formatNumber(syllabus.completed, lang)}/
                        {formatNumber(syllabus.total, lang)} ({formatNumber(syllabus.percent, lang)}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${syllabus.percent}%`,
                          backgroundColor: course.color,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>
                      {formatNumber(openTasksCount, lang)}{' '}
                      {lang === 'ar' ? 'مهام مفتوحة' : 'open tasks'}
                    </span>
                    <span>
                      · {formatNumber(weeklyClassCount, lang)}{' '}
                      {lang === 'ar' ? 'حصص' : 'classes'}
                    </span>
                    {examsCount > 0 && (
                      <span>
                        · {formatNumber(examsCount, lang)} {lang === 'ar' ? 'اختبارات' : 'exams'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormOpen(false);
                      setEditingCourseId(null);
                      setConfirmDeleteId(null);
                      setSelectedCourseId(course.id);
                    }}
                    className="shrink-0 whitespace-nowrap font-medium text-blue-400 hover:text-blue-300"
                  >
                    {lang === 'ar' ? 'عرض التفاصيل' : 'View Details'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
