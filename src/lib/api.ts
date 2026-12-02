import type {
  AiPreferences,
  AiPrioritySuggestion,
  AiScheduleSuggestion,
  Course,
  DailyReview,
  Exam,
  FocusSession,
  Goal,
  Habit,
  ImportMode,
  Language,
  Profile,
  ScheduleBlock,
  SyllabusTopic,
  Task,
  TimetableEntry,
  WorkspaceBootstrap,
} from '../types';
import {
  localAdjustDailySchedule,
  localGenerateDailySchedule,
  localParseNaturalLanguageTask,
  localSuggestTaskPriorities,
} from './localAi';
import { localStore } from './storage';
import { getTimetableEntriesForDate } from './timetable';

let authTokenProvider: () => Promise<string | null> = async () => null;
let cachedAiConfigured: boolean | null = null;
let aiHealthPromise: Promise<boolean> | null = null;

export function setAuthTokenProvider(provider: () => Promise<string | null>) {
  authTokenProvider = provider;
}

async function isServerGeminiConfigured(): Promise<boolean> {
  if (cachedAiConfigured !== null) return cachedAiConfigured;
  if (typeof fetch === 'undefined') return false;
  if (!aiHealthPromise) {
    aiHealthPromise = fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) return false;
        const data = (await res.json()) as { aiConfigured?: boolean };
        return Boolean(data?.aiConfigured);
      })
      .catch(() => false)
      .then((configured) => {
        cachedAiConfigured = configured;
        return configured;
      });
  }
  return aiHealthPromise;
}

async function postAi<T>(path: string, body: unknown): Promise<T> {
  const token = await authTokenProvider();
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    let errMsg = `AI request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) errMsg = data.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }
  return (await res.json()) as T;
}

export const api = {
  bootstrap: () => localStore.bootstrap(),
  seedDemo: (todayDate: string, language: Language) => localStore.seedDemo(todayDate, language),
  updateProfile: (payload: Partial<Profile>) => localStore.updateProfile(payload),
  updateAiPreferences: (payload: Partial<AiPreferences>) =>
    localStore.updateAiPreferences(payload),
  exportAccount: () => localStore.exportAccount(),
  previewImport: (rawJson: string) => localStore.previewImport(rawJson),
  importAccount: (rawJson: string, mode: ImportMode = 'replace') =>
    localStore.importAccount(rawJson, mode),
  deleteAccount: () => localStore.deleteAccount(),

  createCourse: (
    payload: Partial<Omit<Course, 'syllabusTopics'>> & {
      code: string;
      name: string;
      syllabusTopics?: Array<string | Partial<SyllabusTopic>>;
    }
  ) => localStore.createCourse(payload),
  updateCourse: (
    id: string,
    payload: Partial<Omit<Course, 'syllabusTopics'>> & {
      syllabusTopics?: Array<string | Partial<SyllabusTopic>>;
    }
  ) => localStore.updateCourse(id, payload),
  deleteCourse: (id: string) => localStore.deleteCourse(id),

  createTimetableEntry: (
    payload: Partial<TimetableEntry> & {
      title: string;
      startTime: string;
      endTime: string;
    }
  ) => localStore.createTimetableEntry(payload),
  updateTimetableEntry: (id: string, payload: Partial<TimetableEntry>) =>
    localStore.updateTimetableEntry(id, payload),
  deleteTimetableEntry: (id: string) => localStore.deleteTimetableEntry(id),
  syncTimetableToDate: (dateIso: string) => localStore.syncTimetableToDate(dateIso),

  createExam: (payload: Partial<Exam> & { title: string; examDate: string }) =>
    localStore.createExam(payload),
  updateExam: (id: string, payload: Partial<Exam>) => localStore.updateExam(id, payload),
  deleteExam: (id: string) => localStore.deleteExam(id),

  createTask: (payload: Partial<Task> & { title: string }) => localStore.createTask(payload),
  updateTask: (id: string, payload: Partial<Task>) => localStore.updateTask(id, payload),
  scheduleTaskToday: (id: string, todayDate: string) =>
    localStore.scheduleTaskToday(id, todayDate),
  deleteTask: (id: string) => localStore.deleteTask(id),

  createSchedule: (payload: Omit<ScheduleBlock, 'id' | 'userId'>) =>
    localStore.createSchedule(payload),
  batchSchedule: (payload: {
    date: string;
    replacePending?: boolean;
    blocks: Array<{
      taskId?: string | null;
      title: string;
      blockType: ScheduleBlock['blockType'];
      startTime: string;
      endTime: string;
      notes?: string | null;
    }>;
  }) => localStore.batchSchedule(payload),
  updateSchedule: (id: string, payload: Partial<ScheduleBlock>) =>
    localStore.updateSchedule(id, payload),
  deleteSchedule: (id: string) => localStore.deleteSchedule(id),
  restoreDaySchedules: (date: string, blocks: ScheduleBlock[]) =>
    localStore.restoreDaySchedules(date, blocks),

  createHabit: (payload: {
    name: string;
    description?: string | null;
    category?: string;
    targetDaysPerWeek?: number;
    color?: string;
  }) => localStore.createHabit(payload),
  updateHabit: (id: string, payload: Partial<Habit>) => localStore.updateHabit(id, payload),
  deleteHabit: (id: string) => localStore.deleteHabit(id),
  toggleHabit: (id: string, date: string) => localStore.toggleHabit(id, date),

  createGoal: (payload: Partial<Goal> & { title: string }) => localStore.createGoal(payload),
  updateGoal: (id: string, payload: Partial<Goal>) => localStore.updateGoal(id, payload),
  deleteGoal: (id: string) => localStore.deleteGoal(id),

  createFocusSession: (payload: Omit<FocusSession, 'id' | 'userId'>) =>
    localStore.createFocusSession(payload),
  deleteFocusSession: (id: string) => localStore.deleteFocusSession(id),

  upsertDailyReview: (
    date: string,
    payload: {
      mood: number;
      energy: number;
      wins?: string | null;
      blockers?: string | null;
      tomorrowFocus?: string | null;
    }
  ): Promise<DailyReview> => localStore.upsertDailyReview(date, payload),

  aiParseTask: async (input: string, todayDate: string, language: Language) => {
    const ws = await localStore.bootstrap();
    if (!ws.aiPreferences?.consentGranted) {
      throw new Error('Explicit AI data consent is required first.');
    }
    if (await isServerGeminiConfigured()) {
      try {
        return await postAi<ReturnType<typeof localParseNaturalLanguageTask>>('/api/ai/parse-task', {
          consentGranted: true,
          input,
          todayDate,
          language,
        });
      } catch {
        // Fall through to rich local parser
      }
    }
    return localParseNaturalLanguageTask(input, todayDate);
  },

  aiPrioritize: async (
    todayDate: string,
    language: Language,
    workspace?: WorkspaceBootstrap
  ): Promise<AiPrioritySuggestion> => {
    const ws = workspace || (await localStore.bootstrap());
    if (!ws.aiPreferences?.consentGranted) {
      throw new Error('Explicit AI data consent is required first.');
    }
    const goalMap = new Map(ws.goals.map((g) => [g.id, g.title]));
    const scheduledTaskIds = new Set(
      ws.schedules
        .filter((s) => s.taskId && !s.isCompleted)
        .map((s) => s.taskId!)
    );
    const pendingTasks = ws.tasks
      .filter((t) => t.status !== 'done')
      .slice(0, 30)
      .map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate,
        durationMinutes: t.durationMinutes,
        category: t.category,
        goalTitle: t.goalId ? goalMap.get(t.goalId) ?? null : null,
        isScheduled: Boolean(t.scheduledDate && t.scheduledStart) || scheduledTaskIds.has(t.id),
      }));
    const activeGoals = ws.aiPreferences.includeGoalsInPriority
      ? ws.goals
          .filter((g) => g.status === 'active')
          .slice(0, 30)
          .map((g) => ({
            id: g.id,
            title: g.title,
            timeframe: g.timeframe,
            currentValue: g.currentValue,
            targetValue: g.targetValue,
          }))
      : [];

    if (await isServerGeminiConfigured()) {
      try {
        return await postAi<AiPrioritySuggestion>('/api/ai/prioritize', {
          consentGranted: true,
          todayDate,
          language,
          tasks: pendingTasks,
          goals: activeGoals,
        });
      } catch {
        // Fall through to local priority scoring
      }
    }
    return localSuggestTaskPriorities(pendingTasks, todayDate, language);
  },

  aiGenerateSchedule: async (
    date: string,
    language: Language,
    workspace?: WorkspaceBootstrap
  ): Promise<AiScheduleSuggestion> => {
    const ws = workspace || (await localStore.bootstrap());
    if (!ws.aiPreferences?.consentGranted) {
      throw new Error('Explicit AI data consent is required first.');
    }
    const pendingTasks = ws.tasks
      .filter((t) => t.status !== 'done')
      .slice(0, 30)
      .map((t) => ({
        id: t.id,
        title: t.title,
        priority: t.priority,
        durationMinutes: t.durationMinutes,
        dueDate: t.dueDate,
        category: t.category,
      }));
    const daySchedules = ws.schedules.filter((s) => s.date === date);
    const unsyncedClasses = getTimetableEntriesForDate(ws.timetableEntries, date).filter(
      (entry) =>
        !daySchedules.some(
          (b) =>
            b.timetableEntryId === entry.id ||
            (b.startTime === entry.startTime && b.endTime === entry.endTime)
        )
    );
    const existingBlocks = [
      ...daySchedules.map((b) => ({
        title: b.title,
        startTime: b.startTime,
        endTime: b.endTime,
        blockType: b.blockType,
      })),
      ...unsyncedClasses.map((entry) => ({
        title: entry.title,
        startTime: entry.startTime,
        endTime: entry.endTime,
        blockType: 'event' as const,
      })),
    ].slice(0, 30);
    const habits = ws.aiPreferences.includeHabitsInSchedule
      ? ws.habits
          .filter((h) => !h.archived)
          .slice(0, 30)
          .map((h) => ({ name: h.name }))
      : [];

    if (await isServerGeminiConfigured()) {
      try {
        return await postAi<AiScheduleSuggestion>('/api/ai/generate-schedule', {
          consentGranted: true,
          date,
          workdayStart: ws.profile.workdayStart,
          workdayEnd: ws.profile.workdayEnd,
          planningStyle: ws.aiPreferences.planningStyle,
          preferredBreakMinutes: ws.aiPreferences.preferredBreakMinutes,
          language,
          tasks: pendingTasks,
          existingBlocks,
          habits,
        });
      } catch {
        // Fall through to local schedule generator
      }
    }

    return localGenerateDailySchedule({
      workdayStart: ws.profile.workdayStart,
      workdayEnd: ws.profile.workdayEnd,
      planningStyle: ws.aiPreferences.planningStyle,
      preferredBreakMinutes: ws.aiPreferences.preferredBreakMinutes,
      tasks: pendingTasks,
      existingBlocks,
      habits,
      language,
    });
  },

  aiAdjustSchedule: async (
    date: string,
    instruction: string,
    language: Language,
    workspace?: WorkspaceBootstrap
  ): Promise<AiScheduleSuggestion> => {
    const ws = workspace || (await localStore.bootstrap());
    if (!ws.aiPreferences?.consentGranted) {
      throw new Error('Explicit AI data consent is required first.');
    }
    const currentBlocks = ws.schedules
      .filter((s) => s.date === date)
      .slice(0, 30)
      .map((b) => ({
        id: b.id,
        taskId: b.taskId,
        title: b.title,
        blockType: b.blockType,
        startTime: b.startTime,
        endTime: b.endTime,
        isCompleted: b.isCompleted,
      }));

    if (await isServerGeminiConfigured()) {
      try {
        return await postAi<AiScheduleSuggestion>('/api/ai/adjust-schedule', {
          consentGranted: true,
          date,
          instruction,
          workdayStart: ws.profile.workdayStart,
          workdayEnd: ws.profile.workdayEnd,
          language,
          currentBlocks,
        });
      } catch {
        // Fall through to local schedule adjuster
      }
    }

    return localAdjustDailySchedule({
      date,
      instruction,
      workdayStart: ws.profile.workdayStart,
      workdayEnd: ws.profile.workdayEnd,
      currentBlocks,
      language,
    });
  },
};
