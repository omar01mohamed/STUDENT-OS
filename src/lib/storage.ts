import { z } from 'zod';
import type {
  AiPreferences,
  Course,
  DailyReview,
  Exam,
  FocusSession,
  Goal,
  Habit,
  HabitLog,
  ImportMode,
  ImportPreview,
  Language,
  Profile,
  ScheduleBlock,
  SyllabusTopic,
  Task,
  TimetableEntry,
  WeekdayIndex,
  WorkspaceBootstrap,
} from '../types';
import {
  addMinutesToTime,
  blocksOverlap,
  computeNextDueDate,
  isValidTimeRange,
  minutesToTime,
  timeToMinutes,
} from './recurrence';
import {
  buildNonDuplicateScheduleBlocksFromTimetable,
  findOverlappingTimetableEntry,
  getWeekdayFromIsoDate,
} from './timetable';

const DB_NAME = 'my_day_ai_db';
const DB_VERSION = 2;
const STORE_NAME = 'workspaces';
const META_STORE_NAME = 'schema_meta';

export interface OwnerIdentity {
  ownerKey: string;
  uid: string;
  email: string;
  fullName: string | null;
}

const memoryFallback = new Map<string, WorkspaceBootstrap>();
const ownerQueues = new Map<string, Promise<unknown>>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

let activeOwner: OwnerIdentity = {
  ownerKey: 'demo:default',
  uid: 'demo-default',
  email: 'demo@demo.local',
  fullName: 'Demo Workspace',
};

export function setActiveStorageOwner(owner: OwnerIdentity) {
  activeOwner = owner;
}

export function getActiveStorageOwner(): OwnerIdentity {
  return activeOwner;
}

function enqueueForOwner<T>(ownerKey: string, task: () => Promise<T>): Promise<T> {
  const previous = ownerQueues.get(ownerKey) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tail = next.then(
    () => {
      if (ownerQueues.get(ownerKey) === tail) {
        ownerQueues.delete(ownerKey);
      }
    },
    () => {
      if (ownerQueues.get(ownerKey) === tail) {
        ownerQueues.delete(ownerKey);
      }
    }
  );
  ownerQueues.set(ownerKey, tail);
  return next;
}

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function normalizeWorkspaceRecord(raw: WorkspaceBootstrap): WorkspaceBootstrap {
  return {
    ...raw,
    schemaVersion: raw.schemaVersion ?? DB_VERSION,
    courses: Array.isArray(raw.courses) ? raw.courses : [],
    exams: Array.isArray(raw.exams) ? raw.exams : [],
    timetableEntries: Array.isArray(raw.timetableEntries) ? raw.timetableEntries : [],
    tasks: Array.isArray(raw.tasks) ? raw.tasks : [],
    schedules: Array.isArray(raw.schedules) ? raw.schedules : [],
    habits: Array.isArray(raw.habits) ? raw.habits : [],
    habitLogs: Array.isArray(raw.habitLogs) ? raw.habitLogs : [],
    goals: Array.isArray(raw.goals) ? raw.goals : [],
    focusSessions: Array.isArray(raw.focusSessions) ? raw.focusSessions : [],
    dailyReviews: Array.isArray(raw.dailyReviews) ? raw.dailyReviews : [],
  };
}

function createEmptyWorkspace(owner: OwnerIdentity): WorkspaceBootstrap {
  const userId = makeId();
  const profile: Profile = {
    id: userId,
    firebaseUid: owner.uid,
    email: owner.email,
    fullName: owner.fullName,
    language: 'en',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    workdayStart: '09:00',
    workdayEnd: '17:00',
    dailyFocusGoalMinutes: 120,
  };
  const aiPreferences: AiPreferences = {
    id: makeId(),
    userId,
    consentGranted: false,
    consentUpdatedAt: null,
    planningStyle: 'balanced',
    preferredBreakMinutes: 15,
    includeHabitsInSchedule: true,
    includeGoalsInPriority: true,
  };
  return {
    schemaVersion: DB_VERSION,
    profile,
    aiPreferences,
    courses: [],
    exams: [],
    timetableEntries: [],
    tasks: [],
    schedules: [],
    habits: [],
    habitLogs: [],
    goals: [],
    focusSessions: [],
    dailyReviews: [],
  };
}

function closeCachedDb(db?: IDBDatabase | null) {
  try {
    db?.close();
  } catch {
    // ignore close errors
  }
  dbPromise = null;
}

export async function closeStorageConnection(): Promise<void> {
  if (!dbPromise) return;
  try {
    const db = await dbPromise;
    closeCachedDb(db);
  } catch {
    dbPromise = null;
  }
}

export function resetMemoryStorageForTests(): void {
  memoryFallback.clear();
  ownerQueues.clear();
  dbPromise = null;
}

function migrateWorkspaceV1ToV2(record: unknown): WorkspaceBootstrap {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Corrupt workspace record encountered during migration.');
  }
  const candidate = record as Partial<WorkspaceBootstrap>;
  if (!candidate.profile || typeof candidate.profile !== 'object') {
    throw new Error('Workspace record is missing profile metadata during migration.');
  }
  return {
    ...(candidate as WorkspaceBootstrap),
    schemaVersion: DB_VERSION,
    courses: Array.isArray(candidate.courses) ? candidate.courses : [],
    exams: Array.isArray(candidate.exams) ? candidate.exams : [],
    timetableEntries: Array.isArray(candidate.timetableEntries) ? candidate.timetableEntries : [],
    tasks: Array.isArray(candidate.tasks) ? candidate.tasks : [],
    schedules: Array.isArray(candidate.schedules) ? candidate.schedules : [],
    habits: Array.isArray(candidate.habits) ? candidate.habits : [],
    habitLogs: Array.isArray(candidate.habitLogs) ? candidate.habitLogs : [],
    goals: Array.isArray(candidate.goals) ? candidate.goals : [],
    focusSessions: Array.isArray(candidate.focusSessions) ? candidate.focusSessions : [],
    dailyReviews: Array.isArray(candidate.dailyReviews) ? candidate.dailyReviews : [],
  };
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve, reject) => {
    let upgradeFailure: Error | null = null;
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        const tx = req.transaction;
        try {
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
          if (!db.objectStoreNames.contains(META_STORE_NAME)) {
            db.createObjectStore(META_STORE_NAME);
          }

          if (event.oldVersion > 0 && event.oldVersion < 2 && tx) {
            const store = tx.objectStore(STORE_NAME);
            let migratedCount = 0;
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = () => {
              try {
                const cursor = cursorReq.result;
                if (!cursor) {
                  tx.objectStore(META_STORE_NAME).put(
                    {
                      version: DB_VERSION,
                      upgradedFrom: event.oldVersion,
                      upgradedAt: new Date().toISOString(),
                      migratedCount,
                    },
                    'current'
                  );
                  return;
                }
                const upgraded = migrateWorkspaceV1ToV2(cursor.value);
                cursor.update(upgraded);
                migratedCount += 1;
                cursor.continue();
              } catch (err) {
                upgradeFailure =
                  err instanceof Error ? err : new Error('Failed to migrate workspace record.');
                try {
                  tx.abort();
                } catch {
                  // ignore abort errors
                }
              }
            };
            cursorReq.onerror = () => {
              upgradeFailure =
                cursorReq.error || new Error('Failed to iterate workspaces during migration.');
              try {
                tx.abort();
              } catch {
                // ignore abort errors
              }
            };
          } else if (tx && db.objectStoreNames.contains(META_STORE_NAME)) {
            tx.objectStore(META_STORE_NAME).put(
              {
                version: DB_VERSION,
                upgradedFrom: event.oldVersion,
                upgradedAt: new Date().toISOString(),
                migratedCount: 0,
              },
              'current'
            );
          }
        } catch (err) {
          upgradeFailure =
            err instanceof Error ? err : new Error('Database schema upgrade failed.');
          try {
            tx?.abort();
          } catch {
            // ignore abort errors
          }
        }
      };

      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          closeCachedDb(db);
        };
        db.onclose = () => {
          dbPromise = null;
        };
        resolve(db);
      };

      req.onerror = () => {
        dbPromise = null;
        const reason =
          upgradeFailure?.message ||
          req.error?.message ||
          'Unable to open or upgrade local IndexedDB.';
        if (upgradeFailure || (req.error && req.error.name === 'AbortError')) {
          reject(
            new Error(
              `Database migration to version ${DB_VERSION} failed; original data was preserved: ${reason}`
            )
          );
          return;
        }
        reject(new Error(`IndexedDB error: ${reason}`));
      };

      req.onblocked = () => {
        dbPromise = null;
        reject(
          new Error(
            'Database upgrade is blocked by another open tab or connection. Please close other tabs and retry.'
          )
        );
      };
    } catch (err) {
      dbPromise = null;
      reject(err instanceof Error ? err : new Error('Failed to initialize IndexedDB.'));
    }
  });

  return dbPromise;
}

async function getReadyDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return null;
  return openDb();
}

async function readWorkspace(ownerKey: string): Promise<WorkspaceBootstrap | null> {
  if (typeof indexedDB === 'undefined') {
    const fallback = memoryFallback.get(ownerKey);
    return fallback ? normalizeWorkspaceRecord(fallback) : null;
  }

  let db = await getReadyDb();
  if (!db) return null;

  const runRead = (database: IDBDatabase) =>
    new Promise<WorkspaceBootstrap | null>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ownerKey);
      req.onsuccess = () => {
        const raw = req.result as WorkspaceBootstrap | undefined;
        resolve(raw ? normalizeWorkspaceRecord(raw) : null);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read workspace from IndexedDB'));
    });

  try {
    return await runRead(db);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'InvalidStateError') {
      closeCachedDb(db);
      db = await getReadyDb();
      if (db) return runRead(db);
    }
    throw err;
  }
}

async function writeWorkspace(ownerKey: string, data: WorkspaceBootstrap): Promise<void> {
  const normalized = normalizeWorkspaceRecord(data);
  if (typeof indexedDB === 'undefined') {
    memoryFallback.set(ownerKey, normalized);
    return;
  }

  let db = await getReadyDb();
  if (!db) return;
  memoryFallback.set(ownerKey, normalized);

  const runWrite = (database: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(normalized, ownerKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save workspace to IndexedDB'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write transaction aborted'));
    });

  try {
    await runWrite(db);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'InvalidStateError') {
      closeCachedDb(db);
      db = await getReadyDb();
      if (db) {
        await runWrite(db);
        return;
      }
    }
    throw err;
  }
}

async function removeWorkspace(ownerKey: string): Promise<void> {
  memoryFallback.delete(ownerKey);
  if (typeof indexedDB === 'undefined') return;

  let db = await getReadyDb();
  if (!db) return;

  const runDelete = (database: IDBDatabase) =>
    new Promise<void>((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(ownerKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete workspace from IndexedDB'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB delete transaction aborted'));
    });

  try {
    await runDelete(db);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'InvalidStateError') {
      closeCachedDb(db);
      db = await getReadyDb();
      if (db) {
        await runDelete(db);
        return;
      }
    }
    throw err;
  }
}

async function getOrInitWorkspace(owner: OwnerIdentity): Promise<WorkspaceBootstrap> {
  let ws = await readWorkspace(owner.ownerKey);
  if (!ws) {
    ws = createEmptyWorkspace(owner);
    await writeWorkspace(owner.ownerKey, ws);
  } else if (ws.profile.email !== owner.email) {
    ws = {
      ...ws,
      profile: {
        ...ws.profile,
        email: owner.email,
        fullName: ws.profile.fullName ?? owner.fullName,
      },
    };
    await writeWorkspace(owner.ownerKey, ws);
  }
  return ws;
}

const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStrSchema = z.string().regex(/^\d{2}:\d{2}$/);

const importedProfileSchema = z
  .object({
    fullName: z.string().max(200).nullable().optional(),
    language: z.enum(['en', 'ar']).optional(),
    timezone: z.string().max(100).optional(),
    workdayStart: timeStrSchema.optional(),
    workdayEnd: timeStrSchema.optional(),
    dailyFocusGoalMinutes: z.number().int().min(15).max(720).optional(),
  })
  .optional();

const importedAiPreferencesSchema = z
  .object({
    consentGranted: z.boolean().optional(),
    consentUpdatedAt: z.string().nullable().optional(),
    planningStyle: z.enum(['deep_work', 'balanced', 'sprint']).optional(),
    preferredBreakMinutes: z.number().int().min(5).max(60).optional(),
    includeHabitsInSchedule: z.boolean().optional(),
    includeGoalsInPriority: z.boolean().optional(),
  })
  .nullable()
  .optional();

const importedGoalSchema = z.object({
  id: z.string().min(1).max(160),
  title: z.string().trim().min(1).max(240),
  description: z.string().max(2000).nullable().optional().default(null),
  timeframe: z.enum(['daily', 'weekly', 'monthly']).default('weekly'),
  targetValue: z.number().int().min(1).max(1_000_000).default(100),
  currentValue: z.number().int().min(0).max(1_000_000).default(0),
  unit: z.string().max(32).default('%'),
  targetDate: dateStrSchema.nullable().optional().default(null),
  status: z.enum(['active', 'completed', 'paused']).default('active'),
});

const importedSyllabusTopicSchema = z.union([
  z.string().trim().min(1).max(240),
  z.object({
    id: z.string().min(1).max(160).optional(),
    title: z.string().trim().min(1).max(240),
    completed: z.boolean().default(false),
    notes: z.string().max(2000).nullable().optional().default(null),
  }),
]);

const importedCourseSchema = z.object({
  id: z.string().min(1).max(160),
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(200),
  instructor: z.string().max(160).nullable().optional().default(null),
  credits: z.number().min(0).max(30).default(3),
  semester: z.string().max(80).nullable().optional().default(null),
  color: z.string().max(32).default('#3B82F6'),
  targetGrade: z.string().max(32).nullable().optional().default(null),
  syllabusTopics: z.array(importedSyllabusTopicSchema).default([]),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const importedExamSchema = z.object({
  id: z.string().min(1).max(160),
  courseId: z.string().max(160).nullable().optional().default(null),
  title: z.string().trim().min(1).max(240),
  examType: z.enum(['quiz', 'midterm', 'final', 'practical']).default('midterm'),
  examDate: dateStrSchema,
  startTime: timeStrSchema.nullable().optional().default(null),
  durationMinutes: z.number().int().min(1).max(600).default(90),
  location: z.string().max(200).nullable().optional().default(null),
  weightPercent: z.number().min(0).max(100).nullable().optional().default(null),
  syllabusUnits: z.array(z.string().trim().min(1).max(240)).default([]),
  readinessScore: z.number().min(0).max(100).default(0),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const importedTaskSchema = z.object({
  id: z.string().min(1).max(160),
  goalId: z.string().max(160).nullable().optional().default(null),
  title: z.string().trim().min(1).max(240),
  description: z.string().max(4000).nullable().optional().default(null),
  status: z.enum(['todo', 'in_progress', 'done']).default('todo'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  category: z
    .enum(['work', 'personal', 'health', 'learning', 'finance', 'general'])
    .default('general'),
  dueDate: dateStrSchema.nullable().optional().default(null),
  scheduledDate: dateStrSchema.nullable().optional().default(null),
  scheduledStart: timeStrSchema.nullable().optional().default(null),
  durationMinutes: z.number().int().min(1).max(1440).default(30),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).default('none'),
  completedAt: z.string().nullable().optional().default(null),
  createdAt: z.string().optional(),
  courseId: z.string().max(160).nullable().optional().default(null),
  workType: z
    .enum(['assignment', 'lab', 'project', 'reading', 'exam_prep', 'general'])
    .nullable()
    .optional()
    .default(null),
  weightPercent: z.number().min(0).max(100).nullable().optional().default(null),
  submissionStatus: z
    .enum(['not_started', 'in_progress', 'submitted', 'graded'])
    .nullable()
    .optional()
    .default(null),
  earnedScore: z.number().min(0).max(1_000_000).nullable().optional().default(null),
  maxScore: z.number().min(0).max(1_000_000).nullable().optional().default(null),
});

const importedTimetableEntrySchema = z.object({
  id: z.string().min(1).max(160),
  courseId: z.string().max(160).nullable().optional().default(null),
  title: z.string().trim().min(1).max(240),
  sessionType: z.enum(['lecture', 'section', 'lab']).default('lecture'),
  dayOfWeek: z.number().int().min(0).max(6).default(0),
  startTime: timeStrSchema,
  endTime: timeStrSchema,
  location: z.string().max(200).nullable().optional().default(null),
  instructor: z.string().max(160).nullable().optional().default(null),
  isRecurringWeekly: z.boolean().default(true),
  specificDate: dateStrSchema.nullable().optional().default(null),
  notes: z.string().max(2000).nullable().optional().default(null),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

const importedScheduleSchema = z.object({
  id: z.string().min(1).max(160),
  taskId: z.string().max(160).nullable().optional().default(null),
  timetableEntryId: z.string().max(160).nullable().optional().default(null),
  courseId: z.string().max(160).nullable().optional().default(null),
  title: z.string().trim().min(1).max(240),
  blockType: z.enum(['task', 'event', 'break', 'focus']).default('task'),
  date: dateStrSchema,
  startTime: timeStrSchema,
  endTime: timeStrSchema,
  notes: z.string().max(2000).nullable().optional().default(null),
  isCompleted: z.boolean().default(false),
});

const importedHabitSchema = z.object({
  id: z.string().min(1).max(160),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).nullable().optional().default(null),
  category: z.string().max(64).default('health'),
  targetDaysPerWeek: z.number().int().min(1).max(7).default(7),
  color: z.string().max(32).default('#3B82F6'),
  archived: z.boolean().default(false),
});

const importedHabitLogSchema = z.object({
  id: z.string().min(1).max(160),
  habitId: z.string().min(1).max(160),
  logDate: dateStrSchema,
  completed: z.boolean().default(true),
  notes: z.string().max(1000).nullable().optional().default(null),
});

const importedFocusSessionSchema = z.object({
  id: z.string().min(1).max(160),
  taskId: z.string().max(160).nullable().optional().default(null),
  mode: z.enum(['pomodoro', 'deep_work', 'short_break', 'long_break']).default('pomodoro'),
  durationMinutes: z.number().int().min(1).max(480),
  actualMinutes: z.number().int().min(1).max(480),
  status: z.enum(['completed', 'interrupted']).default('completed'),
  startedAt: z.string().min(1),
  endedAt: z.string().min(1),
  notes: z.string().max(2000).nullable().optional().default(null),
});

const importedDailyReviewSchema = z.object({
  id: z.string().min(1).max(160),
  reviewDate: dateStrSchema,
  mood: z.number().int().min(1).max(5).default(4),
  energy: z.number().int().min(1).max(5).default(4),
  wins: z.string().max(4000).nullable().optional().default(null),
  blockers: z.string().max(4000).nullable().optional().default(null),
  tomorrowFocus: z.string().max(4000).nullable().optional().default(null),
});

const backupBundleSchema = z.object({
  exportedAt: z.string().optional(),
  version: z.number().int().min(1).max(2).optional(),
  profile: importedProfileSchema,
  aiPreferences: importedAiPreferencesSchema,
  courses: z.array(importedCourseSchema).default([]),
  exams: z.array(importedExamSchema).default([]),
  timetableEntries: z.array(importedTimetableEntrySchema).default([]),
  goals: z.array(importedGoalSchema).default([]),
  tasks: z.array(importedTaskSchema).default([]),
  schedules: z.array(importedScheduleSchema).default([]),
  habits: z.array(importedHabitSchema).default([]),
  habitLogs: z.array(importedHabitLogSchema).default([]),
  focusSessions: z.array(importedFocusSessionSchema).default([]),
  dailyReviews: z.array(importedDailyReviewSchema).default([]),
});

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}

function normalizeSyllabusTopics(
  topics: Array<string | { id?: string; title: string; completed?: boolean; notes?: string | null }> | undefined
): SyllabusTopic[] {
  if (!Array.isArray(topics)) return [];
  return topics
    .map((topic): SyllabusTopic | null => {
      if (typeof topic === 'string') {
        const trimmed = topic.trim();
        if (!trimmed) return null;
        return {
          id: makeId(),
          title: trimmed,
          completed: false,
          notes: null,
        };
      }
      const trimmed = topic.title?.trim();
      if (!trimmed) return null;
      return {
        id: topic.id?.trim() || makeId(),
        title: trimmed,
        completed: Boolean(topic.completed),
        notes: topic.notes ?? null,
      };
    })
    .filter((item): item is SyllabusTopic => item !== null);
}

function sanitizeRelationships(params: {
  courses: Course[];
  exams: Exam[];
  timetableEntries: TimetableEntry[];
  goals: Goal[];
  tasks: Task[];
  schedules: ScheduleBlock[];
  habits: Habit[];
  habitLogs: HabitLog[];
  focusSessions: FocusSession[];
}): {
  exams: Exam[];
  timetableEntries: TimetableEntry[];
  tasks: Task[];
  schedules: ScheduleBlock[];
  habitLogs: HabitLog[];
  focusSessions: FocusSession[];
  sanitizedRefsCount: number;
} {
  let sanitizedRefsCount = 0;
  const validCourseIds = new Set(params.courses.map((c) => c.id));
  const validTimetableIds = new Set(params.timetableEntries.map((e) => e.id));
  const validGoalIds = new Set(params.goals.map((g) => g.id));
  const validTaskIds = new Set(params.tasks.map((t) => t.id));
  const validHabitIds = new Set(params.habits.map((h) => h.id));

  const exams = params.exams.map((exam) => {
    if (exam.courseId && !validCourseIds.has(exam.courseId)) {
      sanitizedRefsCount += 1;
      return { ...exam, courseId: null };
    }
    return exam;
  });

  const timetableEntries = params.timetableEntries.map((entry) => {
    if (entry.courseId && !validCourseIds.has(entry.courseId)) {
      sanitizedRefsCount += 1;
      return { ...entry, courseId: null };
    }
    return entry;
  });

  const tasks = params.tasks.map((t) => {
    let nextTask = t;
    if (t.goalId && !validGoalIds.has(t.goalId)) {
      sanitizedRefsCount += 1;
      nextTask = { ...nextTask, goalId: null };
    }
    if (t.courseId && !validCourseIds.has(t.courseId)) {
      sanitizedRefsCount += 1;
      nextTask = { ...nextTask, courseId: null };
    }
    return nextTask;
  });

  const schedules = params.schedules.map((s) => {
    let nextSchedule = s;
    if (s.taskId && !validTaskIds.has(s.taskId)) {
      sanitizedRefsCount += 1;
      nextSchedule = { ...nextSchedule, taskId: null };
    }
    if (s.timetableEntryId && !validTimetableIds.has(s.timetableEntryId)) {
      sanitizedRefsCount += 1;
      nextSchedule = { ...nextSchedule, timetableEntryId: null };
    }
    if (s.courseId && !validCourseIds.has(s.courseId)) {
      sanitizedRefsCount += 1;
      nextSchedule = { ...nextSchedule, courseId: null };
    }
    return nextSchedule;
  });

  const focusSessions = params.focusSessions.map((f) => {
    if (f.taskId && !validTaskIds.has(f.taskId)) {
      sanitizedRefsCount += 1;
      return { ...f, taskId: null };
    }
    return f;
  });

  const habitLogs: HabitLog[] = [];
  for (const log of params.habitLogs) {
    if (!validHabitIds.has(log.habitId)) {
      sanitizedRefsCount += 1;
      continue;
    }
    habitLogs.push(log);
  }

  return {
    exams,
    timetableEntries,
    tasks,
    schedules,
    habitLogs,
    focusSessions,
    sanitizedRefsCount,
  };
}

function parseValidatedBackup(rawJson: string) {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON backup file.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup structure: expected a JSON object.');
  }
  const maybeVersion = (parsed as { version?: unknown }).version;
  if (typeof maybeVersion === 'number' && (maybeVersion < 1 || maybeVersion > 2)) {
    throw new Error(`Unsupported backup version "${maybeVersion}".`);
  }

  const res = backupBundleSchema.safeParse(parsed);
  if (!res.success) {
    const first = res.error.issues[0];
    const loc = first?.path?.length ? first.path.join('.') : 'root';
    throw new Error(`Invalid backup data at "${loc}": ${first?.message || 'schema mismatch'}`);
  }
  return res.data;
}

export const localStore = {
  async bootstrap(): Promise<WorkspaceBootstrap> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, () => getOrInitWorkspace(owner));
  },

  async updateProfile(payload: Partial<Profile>): Promise<Profile> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const updated: Profile = {
        ...ws.profile,
        ...payload,
        id: ws.profile.id,
        firebaseUid: ws.profile.firebaseUid,
      };
      await writeWorkspace(owner.ownerKey, { ...ws, profile: updated });
      return updated;
    });
  },

  async updateAiPreferences(payload: Partial<AiPreferences>): Promise<AiPreferences> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const current = ws.aiPreferences || {
        id: makeId(),
        userId: ws.profile.id,
        consentGranted: false,
        consentUpdatedAt: null,
        planningStyle: 'balanced' as const,
        preferredBreakMinutes: 15,
        includeHabitsInSchedule: true,
        includeGoalsInPriority: true,
      };
      const updated: AiPreferences = {
        ...current,
        ...payload,
        consentUpdatedAt:
          typeof payload.consentGranted === 'boolean'
            ? new Date().toISOString()
            : current.consentUpdatedAt,
      };
      await writeWorkspace(owner.ownerKey, { ...ws, aiPreferences: updated });
      return updated;
    });
  },

  async createCourse(
    payload: Partial<Omit<Course, 'syllabusTopics'>> & {
      code: string;
      name: string;
      syllabusTopics?: Array<string | Partial<SyllabusTopic>>;
    }
  ): Promise<Course> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const code = payload.code?.trim();
      const name = payload.name?.trim();
      if (!code || !name) {
        throw new Error('Course code and name are required.');
      }
      const ws = await getOrInitWorkspace(owner);
      const nowIso = new Date().toISOString();
      const credits =
        typeof payload.credits === 'number' && Number.isFinite(payload.credits)
          ? Math.min(30, Math.max(0, payload.credits))
          : 3;

      const course: Course = {
        id: makeId(),
        userId: ws.profile.id,
        code,
        name,
        instructor: payload.instructor?.trim() || null,
        credits,
        semester: payload.semester?.trim() || null,
        color: payload.color?.trim() || '#3B82F6',
        targetGrade: payload.targetGrade?.trim() || null,
        syllabusTopics: normalizeSyllabusTopics(
          payload.syllabusTopics?.map((t) =>
            typeof t === 'string'
              ? t
              : {
                  id: t.id,
                  title: t.title ?? '',
                  completed: Boolean(t.completed),
                  notes: t.notes ?? null,
                }
          )
        ),
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        courses: [course, ...ws.courses],
      });
      return course;
    });
  },

  async updateCourse(
    id: string,
    payload: Partial<Omit<Course, 'syllabusTopics'>> & {
      syllabusTopics?: Array<string | Partial<SyllabusTopic>>;
    }
  ): Promise<Course> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.courses.findIndex((c) => c.id === id);
      if (idx === -1) throw new Error('Course not found.');
      const existing = ws.courses[idx];

      const nextCode =
        typeof payload.code === 'string' ? payload.code.trim() || existing.code : existing.code;
      const nextName =
        typeof payload.name === 'string' ? payload.name.trim() || existing.name : existing.name;

      const updated: Course = {
        ...existing,
        code: nextCode,
        name: nextName,
        instructor:
          payload.instructor !== undefined
            ? payload.instructor?.trim() || null
            : existing.instructor,
        credits:
          typeof payload.credits === 'number' && Number.isFinite(payload.credits)
            ? Math.min(30, Math.max(0, payload.credits))
            : existing.credits,
        semester:
          payload.semester !== undefined ? payload.semester?.trim() || null : existing.semester,
        color: typeof payload.color === 'string' ? payload.color.trim() || existing.color : existing.color,
        targetGrade:
          payload.targetGrade !== undefined
            ? payload.targetGrade?.trim() || null
            : existing.targetGrade,
        syllabusTopics:
          payload.syllabusTopics !== undefined
            ? normalizeSyllabusTopics(
                payload.syllabusTopics.map((t) =>
                  typeof t === 'string'
                    ? t
                    : {
                        id: t.id,
                        title: t.title ?? '',
                        completed: Boolean(t.completed),
                        notes: t.notes ?? null,
                      }
                )
              )
            : existing.syllabusTopics,
        updatedAt: new Date().toISOString(),
      };

      const nextCourses = [...ws.courses];
      nextCourses[idx] = updated;
      await writeWorkspace(owner.ownerKey, { ...ws, courses: nextCourses });
      return updated;
    });
  },

  async deleteCourse(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        courses: ws.courses.filter((c) => c.id !== id),
        exams: ws.exams.map((e) => (e.courseId === id ? { ...e, courseId: null } : e)),
        timetableEntries: ws.timetableEntries.map((entry) =>
          entry.courseId === id ? { ...entry, courseId: null } : entry
        ),
        tasks: ws.tasks.map((t) => (t.courseId === id ? { ...t, courseId: null } : t)),
        schedules: ws.schedules.map((s) => (s.courseId === id ? { ...s, courseId: null } : s)),
      });
      return { deleted: true };
    });
  },

  async createTimetableEntry(
    payload: Partial<TimetableEntry> & {
      title: string;
      startTime: string;
      endTime: string;
    }
  ): Promise<TimetableEntry> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const title = payload.title?.trim();
      if (!title) {
        throw new Error('Timetable title is required.');
      }
      if (!isValidTimeRange(payload.startTime, payload.endTime)) {
        throw new Error('End time must be later than start time.');
      }
      const isRecurringWeekly = payload.isRecurringWeekly ?? true;
      let specificDate = payload.specificDate?.trim() || null;
      let dayOfWeek = (payload.dayOfWeek ?? 0) as WeekdayIndex;

      if (!isRecurringWeekly) {
        if (!specificDate || !/^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
          throw new Error('Specific date is required for non-recurring timetable entries.');
        }
        const derivedDay = getWeekdayFromIsoDate(specificDate);
        if (derivedDay !== null) dayOfWeek = derivedDay;
      } else {
        specificDate = null;
      }

      const ws = await getOrInitWorkspace(owner);
      const validCourseIds = new Set(ws.courses.map((c) => c.id));
      const safeCourseId =
        payload.courseId && validCourseIds.has(payload.courseId) ? payload.courseId : null;

      const candidate = {
        dayOfWeek,
        startTime: payload.startTime,
        endTime: payload.endTime,
        isRecurringWeekly,
        specificDate,
      };
      const conflict = findOverlappingTimetableEntry(ws.timetableEntries, candidate);
      if (conflict) {
        throw new Error('Timetable entry overlaps with an existing class on this day.');
      }

      const nowIso = new Date().toISOString();
      const entry: TimetableEntry = {
        id: makeId(),
        userId: ws.profile.id,
        courseId: safeCourseId,
        title,
        sessionType: payload.sessionType ?? 'lecture',
        dayOfWeek,
        startTime: payload.startTime,
        endTime: payload.endTime,
        location: payload.location?.trim() || null,
        instructor: payload.instructor?.trim() || null,
        isRecurringWeekly,
        specificDate,
        notes: payload.notes?.trim() || null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        timetableEntries: [...ws.timetableEntries, entry],
      });
      return entry;
    });
  },

  async updateTimetableEntry(
    id: string,
    payload: Partial<TimetableEntry>
  ): Promise<TimetableEntry> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.timetableEntries.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Timetable entry not found.');
      const existing = ws.timetableEntries[idx];
      const validCourseIds = new Set(ws.courses.map((c) => c.id));

      const isRecurringWeekly = payload.isRecurringWeekly ?? existing.isRecurringWeekly;
      let specificDate =
        payload.specificDate !== undefined
          ? payload.specificDate?.trim() || null
          : existing.specificDate;
      let dayOfWeek = (payload.dayOfWeek ?? existing.dayOfWeek) as WeekdayIndex;

      if (!isRecurringWeekly) {
        if (!specificDate || !/^\d{4}-\d{2}-\d{2}$/.test(specificDate)) {
          throw new Error('Specific date is required for non-recurring timetable entries.');
        }
        const derivedDay = getWeekdayFromIsoDate(specificDate);
        if (derivedDay !== null) dayOfWeek = derivedDay;
      } else {
        specificDate = null;
      }

      const nextStart = payload.startTime ?? existing.startTime;
      const nextEnd = payload.endTime ?? existing.endTime;
      if (!isValidTimeRange(nextStart, nextEnd)) {
        throw new Error('End time must be later than start time.');
      }

      const conflict = findOverlappingTimetableEntry(
        ws.timetableEntries,
        {
          dayOfWeek,
          startTime: nextStart,
          endTime: nextEnd,
          isRecurringWeekly,
          specificDate,
        },
        id
      );
      if (conflict) {
        throw new Error('Timetable entry overlaps with an existing class on this day.');
      }

      const nextCourseId =
        payload.courseId !== undefined
          ? payload.courseId && validCourseIds.has(payload.courseId)
            ? payload.courseId
            : null
          : existing.courseId;

      const updated: TimetableEntry = {
        ...existing,
        ...payload,
        id: existing.id,
        userId: existing.userId,
        courseId: nextCourseId,
        title:
          typeof payload.title === 'string' ? payload.title.trim() || existing.title : existing.title,
        dayOfWeek,
        startTime: nextStart,
        endTime: nextEnd,
        location:
          payload.location !== undefined ? payload.location?.trim() || null : existing.location,
        instructor:
          payload.instructor !== undefined
            ? payload.instructor?.trim() || null
            : existing.instructor,
        isRecurringWeekly,
        specificDate,
        notes: payload.notes !== undefined ? payload.notes?.trim() || null : existing.notes,
        updatedAt: new Date().toISOString(),
      };

      const nextEntries = [...ws.timetableEntries];
      nextEntries[idx] = updated;
      await writeWorkspace(owner.ownerKey, { ...ws, timetableEntries: nextEntries });
      return updated;
    });
  },

  async deleteTimetableEntry(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        timetableEntries: ws.timetableEntries.filter((e) => e.id !== id),
        schedules: ws.schedules.map((s) =>
          s.timetableEntryId === id ? { ...s, timetableEntryId: null } : s
        ),
      });
      return { deleted: true };
    });
  },

  async syncTimetableToDate(dateIso: string): Promise<{
    added: ScheduleBlock[];
    skippedDuplicates: number;
    skippedOverlaps: number;
  }> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const { newBlocks, skippedDuplicates, skippedOverlaps } =
        buildNonDuplicateScheduleBlocksFromTimetable({
          userId: ws.profile.id,
          dateIso,
          timetableEntries: ws.timetableEntries,
          existingSchedules: ws.schedules,
          courses: ws.courses,
          makeId,
        });

      if (newBlocks.length > 0) {
        await writeWorkspace(owner.ownerKey, {
          ...ws,
          schedules: [...ws.schedules, ...newBlocks],
        });
      }

      return { added: newBlocks, skippedDuplicates, skippedOverlaps };
    });
  },

  async createExam(
    payload: Partial<Exam> & { title: string; examDate: string }
  ): Promise<Exam> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const title = payload.title?.trim();
      const examDate = payload.examDate?.trim();
      if (!title || !examDate || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
        throw new Error('Exam title and date are required.');
      }
      const ws = await getOrInitWorkspace(owner);
      const validCourseIds = new Set(ws.courses.map((c) => c.id));
      const safeCourseId =
        payload.courseId && validCourseIds.has(payload.courseId) ? payload.courseId : null;
      const nowIso = new Date().toISOString();

      const exam: Exam = {
        id: makeId(),
        userId: ws.profile.id,
        courseId: safeCourseId,
        title,
        examType: payload.examType ?? 'midterm',
        examDate,
        startTime: payload.startTime ?? null,
        durationMinutes:
          typeof payload.durationMinutes === 'number' && Number.isFinite(payload.durationMinutes)
            ? Math.min(600, Math.max(1, Math.round(payload.durationMinutes)))
            : 90,
        location: payload.location?.trim() || null,
        weightPercent:
          typeof payload.weightPercent === 'number' && Number.isFinite(payload.weightPercent)
            ? Math.min(100, Math.max(0, payload.weightPercent))
            : null,
        syllabusUnits: Array.isArray(payload.syllabusUnits)
          ? payload.syllabusUnits.map((u) => u.trim()).filter(Boolean)
          : [],
        readinessScore:
          typeof payload.readinessScore === 'number' && Number.isFinite(payload.readinessScore)
            ? Math.min(100, Math.max(0, Math.round(payload.readinessScore)))
            : 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        exams: [exam, ...ws.exams],
      });
      return exam;
    });
  },

  async updateExam(id: string, payload: Partial<Exam>): Promise<Exam> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.exams.findIndex((e) => e.id === id);
      if (idx === -1) throw new Error('Exam not found.');
      const existing = ws.exams[idx];
      const validCourseIds = new Set(ws.courses.map((c) => c.id));

      const nextCourseId =
        payload.courseId !== undefined
          ? payload.courseId && validCourseIds.has(payload.courseId)
            ? payload.courseId
            : null
          : existing.courseId;

      const updated: Exam = {
        ...existing,
        ...payload,
        id: existing.id,
        userId: existing.userId,
        courseId: nextCourseId,
        title:
          typeof payload.title === 'string' ? payload.title.trim() || existing.title : existing.title,
        examDate:
          typeof payload.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(payload.examDate)
            ? payload.examDate
            : existing.examDate,
        location:
          payload.location !== undefined ? payload.location?.trim() || null : existing.location,
        durationMinutes:
          typeof payload.durationMinutes === 'number' && Number.isFinite(payload.durationMinutes)
            ? Math.min(600, Math.max(1, Math.round(payload.durationMinutes)))
            : existing.durationMinutes,
        weightPercent:
          payload.weightPercent !== undefined
            ? typeof payload.weightPercent === 'number' && Number.isFinite(payload.weightPercent)
              ? Math.min(100, Math.max(0, payload.weightPercent))
              : null
            : existing.weightPercent,
        syllabusUnits:
          payload.syllabusUnits !== undefined
            ? payload.syllabusUnits.map((u) => u.trim()).filter(Boolean)
            : existing.syllabusUnits,
        readinessScore:
          typeof payload.readinessScore === 'number' && Number.isFinite(payload.readinessScore)
            ? Math.min(100, Math.max(0, Math.round(payload.readinessScore)))
            : existing.readinessScore,
        updatedAt: new Date().toISOString(),
      };

      const nextExams = [...ws.exams];
      nextExams[idx] = updated;
      await writeWorkspace(owner.ownerKey, { ...ws, exams: nextExams });
      return updated;
    });
  },

  async deleteExam(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        exams: ws.exams.filter((e) => e.id !== id),
      });
      return { deleted: true };
    });
  },

  async createTask(payload: Partial<Task> & { title: string }) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const nowIso = new Date().toISOString();
      const validGoalIds = new Set(ws.goals.map((g) => g.id));
      const validCourseIds = new Set(ws.courses.map((c) => c.id));
      const safeGoalId =
        payload.goalId && validGoalIds.has(payload.goalId) ? payload.goalId : null;
      const safeCourseId =
        payload.courseId && validCourseIds.has(payload.courseId) ? payload.courseId : null;

      const task: Task = {
        id: makeId(),
        userId: ws.profile.id,
        goalId: safeGoalId,
        title: payload.title.trim(),
        description: payload.description ?? null,
        status: payload.status ?? 'todo',
        priority: payload.priority ?? 'medium',
        category: payload.category ?? 'general',
        dueDate: payload.dueDate ?? null,
        scheduledDate: payload.scheduledDate ?? null,
        scheduledStart: payload.scheduledStart ?? null,
        durationMinutes: payload.durationMinutes ?? 30,
        recurrence: payload.recurrence ?? 'none',
        completedAt: payload.status === 'done' ? nowIso : null,
        createdAt: nowIso,
        courseId: safeCourseId,
        workType: payload.workType ?? null,
        weightPercent:
          typeof payload.weightPercent === 'number' && Number.isFinite(payload.weightPercent)
            ? Math.min(100, Math.max(0, payload.weightPercent))
            : null,
        submissionStatus: payload.submissionStatus ?? null,
        earnedScore:
          typeof payload.earnedScore === 'number' && Number.isFinite(payload.earnedScore)
            ? Math.max(0, payload.earnedScore)
            : null,
        maxScore:
          typeof payload.maxScore === 'number' && Number.isFinite(payload.maxScore)
            ? Math.max(0, payload.maxScore)
            : null,
      };

      const schedules = [...ws.schedules];
      let createdSchedule: ScheduleBlock | null = null;
      if (task.scheduledDate && task.scheduledStart) {
        const endTime = addMinutesToTime(task.scheduledStart, task.durationMinutes);
        if (!isValidTimeRange(task.scheduledStart, endTime)) {
          throw new Error('End time must be later than start time.');
        }
        const dayBlocks = schedules.filter((s) => s.date === task.scheduledDate);
        if (dayBlocks.some((b) => blocksOverlap(task.scheduledStart!, endTime, b.startTime, b.endTime))) {
          throw new Error('Timeblock overlaps with an existing scheduled block.');
        }
        createdSchedule = {
          id: makeId(),
          userId: ws.profile.id,
          taskId: task.id,
          title: task.title,
          blockType: 'task',
          date: task.scheduledDate,
          startTime: task.scheduledStart,
          endTime,
          notes: null,
          isCompleted: false,
        };
        schedules.push(createdSchedule);
      }

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: [task, ...ws.tasks],
        schedules,
      });

      return { task, schedule: createdSchedule };
    });
  },

  async updateTask(id: string, payload: Partial<Task>) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.tasks.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('Task not found.');

      const existing = ws.tasks[idx];
      const validGoalIds = new Set(ws.goals.map((g) => g.id));
      const validCourseIds = new Set(ws.courses.map((c) => c.id));
      const nextStatus = payload.status ?? existing.status;
      const becomingDone = existing.status !== 'done' && nextStatus === 'done';

      const nextGoalId =
        payload.goalId !== undefined
          ? payload.goalId && validGoalIds.has(payload.goalId)
            ? payload.goalId
            : null
          : existing.goalId;

      const nextCourseId =
        payload.courseId !== undefined
          ? payload.courseId && validCourseIds.has(payload.courseId)
            ? payload.courseId
            : null
          : (existing.courseId ?? null);

      const updated: Task = {
        ...existing,
        ...payload,
        goalId: nextGoalId,
        courseId: nextCourseId,
        title: typeof payload.title === 'string' ? payload.title.trim() || existing.title : existing.title,
        completedAt:
          nextStatus === 'done' ? existing.completedAt ?? new Date().toISOString() : null,
      };

      let nextSchedules = [...ws.schedules];
      const explicitlyUnscheduled =
        payload.scheduledDate === null || payload.scheduledStart === null;

      if (explicitlyUnscheduled) {
        updated.scheduledDate = null;
        updated.scheduledStart = null;
        nextSchedules = nextSchedules.filter((s) => !(s.taskId === id && !s.isCompleted));
      } else if (updated.scheduledDate && updated.scheduledStart) {
        const endTime = addMinutesToTime(updated.scheduledStart, updated.durationMinutes);
        if (!isValidTimeRange(updated.scheduledStart, endTime)) {
          throw new Error('End time must be later than start time.');
        }
        const linkedIdx = nextSchedules.findIndex((s) => s.taskId === id && !s.isCompleted);
        const targetId = linkedIdx !== -1 ? nextSchedules[linkedIdx].id : null;
        const conflicting = nextSchedules.some(
          (b) =>
            b.id !== targetId &&
            b.date === updated.scheduledDate &&
            blocksOverlap(updated.scheduledStart!, endTime, b.startTime, b.endTime)
        );
        if (conflicting) {
          throw new Error('Timeblock overlaps with an existing scheduled block.');
        }

        if (linkedIdx !== -1) {
          nextSchedules[linkedIdx] = {
            ...nextSchedules[linkedIdx],
            title: updated.title,
            date: updated.scheduledDate,
            startTime: updated.scheduledStart,
            endTime,
          };
        } else if (payload.scheduledDate !== undefined || payload.scheduledStart !== undefined) {
          nextSchedules.push({
            id: makeId(),
            userId: ws.profile.id,
            taskId: id,
            title: updated.title,
            blockType: 'task',
            date: updated.scheduledDate,
            startTime: updated.scheduledStart,
            endTime,
            notes: null,
            isCompleted: false,
          });
        }
      } else if (payload.title !== undefined) {
        nextSchedules = nextSchedules.map((s) =>
          s.taskId === id && !s.isCompleted ? { ...s, title: updated.title } : s
        );
      }

      const nextTasks = [...ws.tasks];
      nextTasks[idx] = updated;

      let nextOccurrence: Task | null = null;
      if (becomingDone && updated.recurrence !== 'none') {
        const nextDue = computeNextDueDate(updated.dueDate, updated.recurrence);
        const normalizedTitle = updated.title.trim().toLowerCase();
        const alreadyExists = nextTasks.some(
          (t) =>
            t.id !== updated.id &&
            t.title.trim().toLowerCase() === normalizedTitle &&
            t.recurrence === updated.recurrence &&
            t.dueDate === nextDue
        );
        if (!alreadyExists) {
          nextOccurrence = {
            id: makeId(),
            userId: ws.profile.id,
            goalId: updated.goalId,
            title: updated.title,
            description: updated.description,
            status: 'todo',
            priority: updated.priority,
            category: updated.category,
            dueDate: nextDue,
            scheduledDate: null,
            scheduledStart: null,
            durationMinutes: updated.durationMinutes,
            recurrence: updated.recurrence,
            completedAt: null,
            createdAt: new Date().toISOString(),
            courseId: updated.courseId ?? null,
            workType: updated.workType ?? null,
            weightPercent: null,
            submissionStatus: updated.submissionStatus ? 'not_started' : null,
            earnedScore: null,
            maxScore: null,
          };
          nextTasks.unshift(nextOccurrence);
        }
      }

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: nextSchedules,
      });
      return { task: updated, nextOccurrence };
    });
  },

  async scheduleTaskToday(id: string, todayDate: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.tasks.findIndex((t) => t.id === id);
      if (idx === -1) throw new Error('Task not found.');
      const task = ws.tasks[idx];

      const startRaw = timeToMinutes(ws.profile.workdayStart);
      const endRaw = timeToMinutes(ws.profile.workdayEnd);
      const winStart = Number.isNaN(startRaw) ? 9 * 60 : startRaw;
      const winEnd = !Number.isNaN(endRaw) && endRaw > winStart ? endRaw : 23 * 60 + 59;

      const occupied = ws.schedules
        .filter((s) => s.date === todayDate)
        .map((s) => ({
          start: timeToMinutes(s.startTime),
          end: timeToMinutes(s.endTime),
        }))
        .filter((iv) => !Number.isNaN(iv.start) && !Number.isNaN(iv.end) && iv.end > iv.start)
        .sort((a, b) => a.start - b.start);

      const desired = Math.min(180, Math.max(15, task.durationMinutes || 30));
      let cursor = winStart;
      let chosenStart: number | null = null;
      let chosenEnd: number | null = null;

      for (const occ of occupied) {
        if (occ.start - cursor >= desired) {
          chosenStart = cursor;
          chosenEnd = cursor + desired;
          break;
        }
        cursor = Math.max(cursor, occ.end);
      }
      if (chosenStart === null && winEnd - cursor >= desired) {
        chosenStart = cursor;
        chosenEnd = cursor + desired;
      }

      if (chosenStart === null || chosenEnd === null) {
        throw new Error('No available free time slot found within workday hours.');
      }

      const startTime = minutesToTime(chosenStart);
      const endTime = minutesToTime(chosenEnd);

      const updatedTask: Task = {
        ...task,
        scheduledDate: todayDate,
        scheduledStart: startTime,
      };
      const block: ScheduleBlock = {
        id: makeId(),
        userId: ws.profile.id,
        taskId: task.id,
        title: task.title,
        blockType: 'task',
        date: todayDate,
        startTime,
        endTime,
        notes: null,
        isCompleted: false,
      };

      const nextTasks = [...ws.tasks];
      nextTasks[idx] = updatedTask;
      const nextSchedules = [...ws.schedules.filter((s) => !(s.taskId === id && !s.isCompleted)), block];

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: nextSchedules,
      });

      return { task: updatedTask, schedule: block };
    });
  },

  async deleteTask(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: ws.tasks.filter((t) => t.id !== id),
        schedules: ws.schedules.map((s) => (s.taskId === id ? { ...s, taskId: null } : s)),
        focusSessions: ws.focusSessions.map((f) =>
          f.taskId === id ? { ...f, taskId: null } : f
        ),
      });
      return { deleted: true };
    });
  },

  async createSchedule(payload: Omit<ScheduleBlock, 'id' | 'userId'>): Promise<ScheduleBlock> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      if (!isValidTimeRange(payload.startTime, payload.endTime)) {
        throw new Error('End time must be later than start time.');
      }
      const ws = await getOrInitWorkspace(owner);
      const dayOverlap = ws.schedules.some(
        (b) =>
          b.date === payload.date &&
          blocksOverlap(payload.startTime, payload.endTime, b.startTime, b.endTime)
      );
      if (dayOverlap) {
        throw new Error('Timeblock overlaps with an existing scheduled block.');
      }

      const validTaskIds = new Set(ws.tasks.map((t) => t.id));
      const safeTaskId =
        payload.taskId && validTaskIds.has(payload.taskId) ? payload.taskId : null;

      const block: ScheduleBlock = {
        ...payload,
        title: payload.title.trim(),
        taskId: safeTaskId,
        id: makeId(),
        userId: ws.profile.id,
      };
      const nextTasks = safeTaskId
        ? ws.tasks.map((t) =>
            t.id === safeTaskId
              ? { ...t, scheduledDate: payload.date, scheduledStart: payload.startTime }
              : t
          )
        : ws.tasks;
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: [...ws.schedules, block],
      });
      return block;
    });
  },

  async batchSchedule(payload: {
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
  }): Promise<ScheduleBlock[]> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      for (const b of payload.blocks) {
        if (!isValidTimeRange(b.startTime, b.endTime)) {
          throw new Error('End time must be later than start time.');
        }
      }
      for (let i = 0; i < payload.blocks.length; i++) {
        for (let j = i + 1; j < payload.blocks.length; j++) {
          if (
            blocksOverlap(
              payload.blocks[i].startTime,
              payload.blocks[i].endTime,
              payload.blocks[j].startTime,
              payload.blocks[j].endTime
            )
          ) {
            throw new Error('Timeblock overlaps within schedule batch.');
          }
        }
      }

      const ws = await getOrInitWorkspace(owner);
      const validTaskIds = new Set(ws.tasks.map((t) => t.id));

      let baseSchedules = ws.schedules;
      const removedTaskIds = new Set<string>();
      if (payload.replacePending) {
        baseSchedules = baseSchedules.filter((s) => {
          const removing = s.date === payload.date && !s.isCompleted;
          if (removing && s.taskId) removedTaskIds.add(s.taskId);
          return !removing;
        });
      }

      for (const b of payload.blocks) {
        const clashesExisting = baseSchedules.some(
          (s) => s.date === payload.date && blocksOverlap(b.startTime, b.endTime, s.startTime, s.endTime)
        );
        if (clashesExisting) {
          throw new Error('Timeblock overlaps with an existing scheduled block.');
        }
      }

      const inserted: ScheduleBlock[] = payload.blocks.map((b) => ({
        id: makeId(),
        userId: ws.profile.id,
        taskId: b.taskId && validTaskIds.has(b.taskId) ? b.taskId : null,
        title: b.title.trim(),
        blockType: b.blockType,
        date: payload.date,
        startTime: b.startTime,
        endTime: b.endTime,
        notes: b.notes ?? null,
        isCompleted: false,
      }));

      const nextSchedules = [...baseSchedules, ...inserted];
      const taskScheduleMap = new Map<string, { date: string; startTime: string }>();
      for (const blk of inserted) {
        if (blk.taskId) taskScheduleMap.set(blk.taskId, { date: payload.date, startTime: blk.startTime });
      }
      const stillScheduledIds = new Set(
        nextSchedules.map((s) => s.taskId).filter((id): id is string => Boolean(id))
      );

      const nextTasks = ws.tasks.map((t) => {
        if (taskScheduleMap.has(t.id)) {
          const info = taskScheduleMap.get(t.id)!;
          return { ...t, scheduledDate: info.date, scheduledStart: info.startTime };
        }
        if (removedTaskIds.has(t.id) && !stillScheduledIds.has(t.id)) {
          return { ...t, scheduledDate: null, scheduledStart: null };
        }
        return t;
      });

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: nextSchedules,
      });
      return inserted;
    });
  },

  async updateSchedule(id: string, payload: Partial<ScheduleBlock>): Promise<ScheduleBlock> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.schedules.findIndex((s) => s.id === id);
      if (idx === -1) throw new Error('Schedule block not found.');
      const existing = ws.schedules[idx];
      const updated: ScheduleBlock = {
        ...existing,
        ...payload,
        title: typeof payload.title === 'string' ? payload.title.trim() || existing.title : existing.title,
      };

      if (!isValidTimeRange(updated.startTime, updated.endTime)) {
        throw new Error('End time must be later than start time.');
      }

      const overlaps = ws.schedules.some(
        (b) =>
          b.id !== id &&
          b.date === updated.date &&
          blocksOverlap(updated.startTime, updated.endTime, b.startTime, b.endTime)
      );
      if (overlaps) {
        throw new Error('Timeblock overlaps with an existing scheduled block.');
      }

      const nextSchedules = [...ws.schedules];
      nextSchedules[idx] = updated;

      let nextTasks = ws.tasks;
      if (updated.taskId) {
        nextTasks = nextTasks.map((t) =>
          t.id === updated.taskId
            ? {
                ...t,
                scheduledDate: updated.date,
                scheduledStart: updated.startTime,
              }
            : t
        );
      }
      if (existing.taskId && existing.taskId !== updated.taskId) {
        const stillLinked = nextSchedules.some((s) => s.taskId === existing.taskId);
        if (!stillLinked) {
          nextTasks = nextTasks.map((t) =>
            t.id === existing.taskId
              ? { ...t, scheduledDate: null, scheduledStart: null }
              : t
          );
        }
      }

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: nextSchedules,
      });
      return updated;
    });
  },

  async deleteSchedule(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const target = ws.schedules.find((s) => s.id === id);
      const nextSchedules = ws.schedules.filter((s) => s.id !== id);
      let nextTasks = ws.tasks;

      if (target?.taskId) {
        const stillLinked = nextSchedules.some((s) => s.taskId === target.taskId);
        if (!stillLinked) {
          nextTasks = nextTasks.map((t) =>
            t.id === target.taskId
              ? { ...t, scheduledDate: null, scheduledStart: null }
              : t
          );
        }
      }

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: nextSchedules,
      });
      return { deleted: true };
    });
  },

  async restoreDaySchedules(date: string, blocks: ScheduleBlock[]) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const validTaskIds = new Set(ws.tasks.map((t) => t.id));
      const sanitizedDayBlocks = blocks.map((b) => ({
        ...b,
        userId: ws.profile.id,
        date,
        taskId: b.taskId && validTaskIds.has(b.taskId) ? b.taskId : null,
      }));
      const otherDayBlocks = ws.schedules.filter((s) => s.date !== date);
      const nextSchedules = [...otherDayBlocks, ...sanitizedDayBlocks];

      const linkedByTask = new Map<string, ScheduleBlock>();
      for (const s of nextSchedules) {
        if (s.taskId && !linkedByTask.has(s.taskId)) {
          linkedByTask.set(s.taskId, s);
        }
      }

      const nextTasks = ws.tasks.map((t) => {
        const match = linkedByTask.get(t.id);
        if (match) {
          return { ...t, scheduledDate: match.date, scheduledStart: match.startTime };
        }
        if (t.scheduledDate === date) {
          return { ...t, scheduledDate: null, scheduledStart: null };
        }
        return t;
      });

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        tasks: nextTasks,
        schedules: nextSchedules,
      });
      return { restored: true };
    });
  },

  async createHabit(payload: {
    name: string;
    description?: string | null;
    category?: string;
    targetDaysPerWeek?: number;
    color?: string;
  }): Promise<Habit> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const habit: Habit = {
        id: makeId(),
        userId: ws.profile.id,
        name: payload.name.trim(),
        description: payload.description ?? null,
        category: payload.category ?? 'health',
        targetDaysPerWeek: payload.targetDaysPerWeek ?? 7,
        color: payload.color ?? '#3B82F6',
        archived: false,
      };
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        habits: [...ws.habits, habit],
      });
      return habit;
    });
  },

  async updateHabit(id: string, payload: Partial<Habit>): Promise<Habit> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.habits.findIndex((h) => h.id === id);
      if (idx === -1) throw new Error('Habit not found.');
      const existing = ws.habits[idx];
      const updated: Habit = {
        ...existing,
        ...payload,
        name:
          typeof payload.name === 'string' ? payload.name.trim() || existing.name : existing.name,
        targetDaysPerWeek:
          payload.targetDaysPerWeek !== undefined
            ? Math.min(7, Math.max(1, Math.round(payload.targetDaysPerWeek)))
            : existing.targetDaysPerWeek,
      };
      const nextHabits = [...ws.habits];
      nextHabits[idx] = updated;
      await writeWorkspace(owner.ownerKey, { ...ws, habits: nextHabits });
      return updated;
    });
  },

  async deleteHabit(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        habits: ws.habits.filter((h) => h.id !== id),
        habitLogs: ws.habitLogs.filter((l) => l.habitId !== id),
      });
      return { deleted: true };
    });
  },

  async toggleHabit(habitId: string, date: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const existingIdx = ws.habitLogs.findIndex(
        (l) => l.habitId === habitId && l.logDate === date
      );
      if (existingIdx !== -1) {
        const nextLogs = ws.habitLogs.filter((_, i) => i !== existingIdx);
        await writeWorkspace(owner.ownerKey, { ...ws, habitLogs: nextLogs });
        return { completed: false, log: null };
      }
      const log: HabitLog = {
        id: makeId(),
        userId: ws.profile.id,
        habitId,
        logDate: date,
        completed: true,
        notes: null,
      };
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        habitLogs: [log, ...ws.habitLogs],
      });
      return { completed: true, log };
    });
  },

  async createGoal(payload: Partial<Goal> & { title: string }): Promise<Goal> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const targetValue = Math.max(1, Math.round(payload.targetValue ?? 100));
      const currentValue = Math.max(0, Math.round(payload.currentValue ?? 0));
      const goal: Goal = {
        id: makeId(),
        userId: ws.profile.id,
        title: payload.title.trim(),
        description: payload.description ?? null,
        timeframe: payload.timeframe ?? 'weekly',
        targetValue,
        currentValue,
        unit: payload.unit?.trim() || '%',
        targetDate: payload.targetDate ?? null,
        status: payload.status ?? (currentValue >= targetValue ? 'completed' : 'active'),
      };
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        goals: [goal, ...ws.goals],
      });
      return goal;
    });
  },

  async updateGoal(id: string, payload: Partial<Goal>): Promise<Goal> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.goals.findIndex((g) => g.id === id);
      if (idx === -1) throw new Error('Goal not found.');
      const existing = ws.goals[idx];
      const nextTarget = Math.max(1, Math.round(payload.targetValue ?? existing.targetValue));
      const nextCurrent = Math.max(0, Math.round(payload.currentValue ?? existing.currentValue));

      let nextStatus = payload.status ?? existing.status;
      if (nextStatus !== 'paused') {
        if (nextCurrent >= nextTarget && nextStatus === 'active') {
          nextStatus = 'completed';
        } else if (
          nextCurrent < nextTarget &&
          existing.status === 'completed' &&
          (payload.status === undefined ||
            payload.currentValue !== undefined ||
            payload.targetValue !== undefined)
        ) {
          nextStatus = 'active';
        }
      }

      const updated: Goal = {
        ...existing,
        ...payload,
        title:
          typeof payload.title === 'string' ? payload.title.trim() || existing.title : existing.title,
        targetValue: nextTarget,
        currentValue: nextCurrent,
        unit: typeof payload.unit === 'string' ? payload.unit.trim() || existing.unit : existing.unit,
        status: nextStatus,
      };
      const nextGoals = [...ws.goals];
      nextGoals[idx] = updated;
      await writeWorkspace(owner.ownerKey, { ...ws, goals: nextGoals });
      return updated;
    });
  },

  async deleteGoal(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        goals: ws.goals.filter((g) => g.id !== id),
        tasks: ws.tasks.map((t) => (t.goalId === id ? { ...t, goalId: null } : t)),
      });
      return { deleted: true };
    });
  },

  async createFocusSession(payload: Omit<FocusSession, 'id' | 'userId'>): Promise<FocusSession> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const validTaskIds = new Set(ws.tasks.map((t) => t.id));
      const session: FocusSession = {
        ...payload,
        taskId: payload.taskId && validTaskIds.has(payload.taskId) ? payload.taskId : null,
        id: makeId(),
        userId: ws.profile.id,
      };
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        focusSessions: [session, ...ws.focusSessions],
      });
      return session;
    });
  },

  async deleteFocusSession(id: string) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      await writeWorkspace(owner.ownerKey, {
        ...ws,
        focusSessions: ws.focusSessions.filter((s) => s.id !== id),
      });
      return { deleted: true };
    });
  },

  async upsertDailyReview(
    date: string,
    payload: {
      mood: number;
      energy: number;
      wins?: string | null;
      blockers?: string | null;
      tomorrowFocus?: string | null;
    }
  ): Promise<DailyReview> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const idx = ws.dailyReviews.findIndex((r) => r.reviewDate === date);
      const saved: DailyReview = {
        id: idx !== -1 ? ws.dailyReviews[idx].id : makeId(),
        userId: ws.profile.id,
        reviewDate: date,
        mood: payload.mood,
        energy: payload.energy,
        wins: payload.wins ?? null,
        blockers: payload.blockers ?? null,
        tomorrowFocus: payload.tomorrowFocus ?? null,
      };
      const nextReviews = [...ws.dailyReviews];
      if (idx !== -1) nextReviews[idx] = saved;
      else nextReviews.unshift(saved);
      await writeWorkspace(owner.ownerKey, { ...ws, dailyReviews: nextReviews });
      return saved;
    });
  },

  async seedDemo(todayDate: string, language: Language) {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const isAr = language === 'ar';
      const userId = ws.profile.id;

      const yesterdayDate = new Date(`${todayDate}T00:00:00Z`);
      yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
      const yesterday = yesterdayDate.toISOString().slice(0, 10);

      const tomorrowDate = new Date(`${todayDate}T00:00:00Z`);
      tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
      const tomorrow = tomorrowDate.toISOString().slice(0, 10);

      const goal1: Goal = {
        id: makeId(),
        userId,
        title: isAr ? 'إطلاق النسخة التجريبية من المنتج' : 'Ship Q4 Product Release',
        description: isAr
          ? 'إنهاء مراجعة التصميم واختبارات الأداء'
          : 'Complete design polish and end-to-end QA suite',
        timeframe: 'monthly',
        targetValue: 100,
        currentValue: 65,
        unit: '%',
        targetDate: tomorrow,
        status: 'active',
      };
      const goal2: Goal = {
        id: makeId(),
        userId,
        title: isAr ? '١٢ ساعة عمل عميق أسبوعياً' : '12 Hours Deep Work Weekly',
        description: null,
        timeframe: 'weekly',
        targetValue: 12,
        currentValue: 5,
        unit: 'hrs',
        targetDate: tomorrow,
        status: 'active',
      };

      const nowIso = new Date().toISOString();
      const task1: Task = {
        id: makeId(),
        userId,
        goalId: goal1.id,
        title: isAr ? 'مراجعة بنية النظام' : 'Review local-first architecture',
        description: isAr
          ? 'التأكد من جاهزية التخزين المحلي والتحقق من المدخلات'
          : 'Verify IndexedDB persistence and input validation coverage',
        status: 'done',
        priority: 'high',
        category: 'work',
        dueDate: todayDate,
        scheduledDate: todayDate,
        scheduledStart: '08:30',
        durationMinutes: 60,
        recurrence: 'none',
        completedAt: nowIso,
        createdAt: nowIso,
      };
      const task2: Task = {
        id: makeId(),
        userId,
        goalId: goal1.id,
        title: isAr ? 'تصميم خريطة الطريق للربع القادم' : 'Draft Q1 product roadmap brief',
        description: null,
        status: 'in_progress',
        priority: 'urgent',
        category: 'work',
        dueDate: todayDate,
        scheduledDate: todayDate,
        scheduledStart: '10:00',
        durationMinutes: 90,
        recurrence: 'none',
        completedAt: null,
        createdAt: nowIso,
      };
      const task3: Task = {
        id: makeId(),
        userId,
        goalId: goal2.id,
        title: isAr ? 'قراءة ٣٠ صفحة في هندسة النظم' : 'Read 30 pages on systems design',
        description: null,
        status: 'todo',
        priority: 'medium',
        category: 'learning',
        dueDate: todayDate,
        scheduledDate: null,
        scheduledStart: null,
        durationMinutes: 45,
        recurrence: 'daily',
        completedAt: null,
        createdAt: nowIso,
      };
      const task4: Task = {
        id: makeId(),
        userId,
        goalId: null,
        title: isAr ? 'تمرين لياقة مسائي' : 'Evening strength & mobility session',
        description: null,
        status: 'todo',
        priority: 'high',
        category: 'health',
        dueDate: todayDate,
        scheduledDate: todayDate,
        scheduledStart: '17:30',
        durationMinutes: 45,
        recurrence: 'daily',
        completedAt: null,
        createdAt: nowIso,
      };
      const task5: Task = {
        id: makeId(),
        userId,
        goalId: null,
        title: isAr ? 'مراجعة الميزانية الشهرية' : 'Reconcile monthly budget & invoices',
        description: null,
        status: 'todo',
        priority: 'medium',
        category: 'finance',
        dueDate: tomorrow,
        scheduledDate: null,
        scheduledStart: null,
        durationMinutes: 30,
        recurrence: 'monthly',
        completedAt: null,
        createdAt: nowIso,
      };

      const scheds: ScheduleBlock[] = [
        {
          id: makeId(),
          userId,
          taskId: task1.id,
          title: task1.title,
          blockType: 'focus',
          date: todayDate,
          startTime: '08:30',
          endTime: '09:30',
          notes: null,
          isCompleted: true,
        },
        {
          id: makeId(),
          userId,
          taskId: null,
          title: isAr ? 'استراحة قهوة ومشي قصير' : 'Morning walk & espresso break',
          blockType: 'break',
          date: todayDate,
          startTime: '09:30',
          endTime: '10:00',
          notes: null,
          isCompleted: true,
        },
        {
          id: makeId(),
          userId,
          taskId: task2.id,
          title: task2.title,
          blockType: 'task',
          date: todayDate,
          startTime: '10:00',
          endTime: '11:30',
          notes: null,
          isCompleted: false,
        },
        {
          id: makeId(),
          userId,
          taskId: null,
          title: isAr ? 'اجتماع المزامنة الأسبوعي' : 'Weekly alignment sync',
          blockType: 'event',
          date: todayDate,
          startTime: '14:00',
          endTime: '14:45',
          notes: null,
          isCompleted: false,
        },
        {
          id: makeId(),
          userId,
          taskId: task4.id,
          title: task4.title,
          blockType: 'task',
          date: todayDate,
          startTime: '17:30',
          endTime: '18:15',
          notes: null,
          isCompleted: false,
        },
      ];

      const h1: Habit = {
        id: makeId(),
        userId,
        name: isAr ? 'تخطيط الصباح لمدة ١٠ دقائق' : '10-min Morning Planning',
        description: null,
        category: 'mindset',
        targetDaysPerWeek: 7,
        color: '#3B82F6',
        archived: false,
      };
      const h2: Habit = {
        id: makeId(),
        userId,
        name: isAr ? 'شرب ٢.٥ لتر ماء' : 'Hydration (2.5L Water)',
        description: null,
        category: 'health',
        targetDaysPerWeek: 7,
        color: '#10B981',
        archived: false,
      };
      const h3: Habit = {
        id: makeId(),
        userId,
        name: isAr ? 'قراءة تقنية يومية' : 'Deep Technical Reading',
        description: null,
        category: 'learning',
        targetDaysPerWeek: 5,
        color: '#60A5FA',
        archived: false,
      };

      const logs: HabitLog[] = [
        { id: makeId(), userId, habitId: h1.id, logDate: todayDate, completed: true, notes: null },
        { id: makeId(), userId, habitId: h1.id, logDate: yesterday, completed: true, notes: null },
        { id: makeId(), userId, habitId: h2.id, logDate: yesterday, completed: true, notes: null },
        { id: makeId(), userId, habitId: h3.id, logDate: yesterday, completed: true, notes: null },
      ];

      const now = Date.now();
      const sessions: FocusSession[] = [
        {
          id: makeId(),
          userId,
          taskId: task1.id,
          mode: 'deep_work',
          durationMinutes: 50,
          actualMinutes: 50,
          status: 'completed',
          startedAt: new Date(now - 75 * 60000).toISOString(),
          endedAt: new Date(now - 25 * 60000).toISOString(),
          notes: isAr ? 'جلسة تركيز صباحية ممتازة' : 'Smooth morning architecture review',
        },
        {
          id: makeId(),
          userId,
          taskId: null,
          mode: 'pomodoro',
          durationMinutes: 25,
          actualMinutes: 25,
          status: 'completed',
          startedAt: new Date(yesterdayDate.getTime() + 10 * 3600 * 1000).toISOString(),
          endedAt: new Date(yesterdayDate.getTime() + 10 * 3600 * 1000 + 25 * 60000).toISOString(),
          notes: null,
        },
      ];

      await writeWorkspace(owner.ownerKey, {
        ...ws,
        goals: [goal1, goal2, ...ws.goals],
        tasks: [task1, task2, task3, task4, task5, ...ws.tasks],
        schedules: [...ws.schedules, ...scheds],
        habits: [...ws.habits, h1, h2, h3],
        habitLogs: [...logs, ...ws.habitLogs],
        focusSessions: [...sessions, ...ws.focusSessions],
      });
      return { seeded: true };
    });
  },

  async exportAccount(): Promise<Blob> {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const bundle = {
        ...ws,
        exportedAt: new Date().toISOString(),
        version: 2,
      };
      return new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    });
  },

  previewImport(rawJson: string): ImportPreview {
    const data = parseValidatedBackup(rawJson);
    const courses: Course[] = dedupeById(
      data.courses.map((c) => ({
        ...c,
        userId: 'preview',
        syllabusTopics: normalizeSyllabusTopics(c.syllabusTopics),
        createdAt: c.createdAt ?? '',
        updatedAt: c.updatedAt ?? '',
      }))
    );
    const exams: Exam[] = dedupeById(
      data.exams.map((e) => ({
        ...e,
        userId: 'preview',
        createdAt: e.createdAt ?? '',
        updatedAt: e.updatedAt ?? '',
      }))
    );
    const timetableEntries: TimetableEntry[] = dedupeById(
      data.timetableEntries.map((entry) => ({
        ...entry,
        dayOfWeek: entry.dayOfWeek as WeekdayIndex,
        userId: 'preview',
        createdAt: entry.createdAt ?? '',
        updatedAt: entry.updatedAt ?? '',
      }))
    );
    const goals = dedupeById(data.goals.map((g) => ({ ...g, userId: 'preview' })));
    const tasks = dedupeById(
      data.tasks.map((t) => ({ ...t, userId: 'preview', createdAt: t.createdAt ?? '' }))
    );
    const schedules = dedupeById(data.schedules.map((s) => ({ ...s, userId: 'preview' })));
    const habits = dedupeById(data.habits.map((h) => ({ ...h, userId: 'preview' })));
    const habitLogs = dedupeById(data.habitLogs.map((l) => ({ ...l, userId: 'preview' })));
    const focusSessions = dedupeById(data.focusSessions.map((f) => ({ ...f, userId: 'preview' })));
    const dailyReviews = dedupeById(data.dailyReviews.map((r) => ({ ...r, userId: 'preview' })));

    const sanitized = sanitizeRelationships({
      courses,
      exams,
      timetableEntries,
      goals,
      tasks,
      schedules,
      habits,
      habitLogs,
      focusSessions,
    });

    return {
      exportedAt: data.exportedAt ?? null,
      counts: {
        courses: courses.length,
        exams: sanitized.exams.length,
        timetableEntries: sanitized.timetableEntries.length,
        tasks: sanitized.tasks.length,
        schedules: sanitized.schedules.length,
        habits: habits.length,
        habitLogs: sanitized.habitLogs.length,
        goals: goals.length,
        focusSessions: sanitized.focusSessions.length,
        dailyReviews: dailyReviews.length,
      },
      sanitizedRefsCount: sanitized.sanitizedRefsCount,
    };
  },

  async importAccount(
    rawJson: string,
    mode: ImportMode = 'replace'
  ): Promise<WorkspaceBootstrap> {
    const data = parseValidatedBackup(rawJson);
    const owner = activeOwner;

    return enqueueForOwner(owner.ownerKey, async () => {
      const ws = await getOrInitWorkspace(owner);
      const userId = ws.profile.id;
      const nowIso = new Date().toISOString();

      const incomingCourses: Course[] = dedupeById(
        data.courses.map((c) => ({
          ...c,
          userId,
          syllabusTopics: normalizeSyllabusTopics(c.syllabusTopics),
          createdAt: c.createdAt ?? nowIso,
          updatedAt: c.updatedAt ?? nowIso,
        }))
      );
      const incomingExams: Exam[] = dedupeById(
        data.exams.map((e) => ({
          ...e,
          userId,
          createdAt: e.createdAt ?? nowIso,
          updatedAt: e.updatedAt ?? nowIso,
        }))
      );
      const incomingTimetableEntries: TimetableEntry[] = dedupeById(
        data.timetableEntries.map((entry) => ({
          ...entry,
          dayOfWeek: entry.dayOfWeek as WeekdayIndex,
          userId,
          createdAt: entry.createdAt ?? nowIso,
          updatedAt: entry.updatedAt ?? nowIso,
        }))
      );
      const incomingGoals: Goal[] = dedupeById(data.goals.map((g) => ({ ...g, userId })));
      const incomingTasks: Task[] = dedupeById(
        data.tasks.map((t) => ({
          ...t,
          userId,
          createdAt: t.createdAt ?? nowIso,
        }))
      );
      const incomingSchedules: ScheduleBlock[] = dedupeById(
        data.schedules.map((s) => ({ ...s, userId }))
      );
      const incomingHabits: Habit[] = dedupeById(data.habits.map((h) => ({ ...h, userId })));
      const incomingHabitLogs: HabitLog[] = dedupeById(
        data.habitLogs.map((l) => ({ ...l, userId }))
      );
      const incomingFocusSessions: FocusSession[] = dedupeById(
        data.focusSessions.map((f) => ({ ...f, userId }))
      );
      const incomingDailyReviews: DailyReview[] = dedupeById(
        data.dailyReviews.map((r) => ({ ...r, userId }))
      );

      if (mode === 'merge') {
        const existingCourseIds = new Set(ws.courses.map((c) => c.id));
        const mergedCourses = [
          ...ws.courses,
          ...incomingCourses.filter((c) => !existingCourseIds.has(c.id)),
        ];

        const existingExamIds = new Set(ws.exams.map((e) => e.id));
        const mergedExams = [
          ...ws.exams,
          ...incomingExams.filter((e) => !existingExamIds.has(e.id)),
        ];

        const existingTimetableIds = new Set(ws.timetableEntries.map((t) => t.id));
        const mergedTimetableEntries = [
          ...ws.timetableEntries,
          ...incomingTimetableEntries.filter((t) => !existingTimetableIds.has(t.id)),
        ];

        const existingGoalIds = new Set(ws.goals.map((g) => g.id));
        const mergedGoals = [
          ...ws.goals,
          ...incomingGoals.filter((g) => !existingGoalIds.has(g.id)),
        ];

        const existingTaskIds = new Set(ws.tasks.map((t) => t.id));
        const mergedTasks = [
          ...ws.tasks,
          ...incomingTasks.filter((t) => !existingTaskIds.has(t.id)),
        ];

        const existingScheduleIds = new Set(ws.schedules.map((s) => s.id));
        const mergedSchedules = [
          ...ws.schedules,
          ...incomingSchedules.filter((s) => !existingScheduleIds.has(s.id)),
        ];

        const existingHabitIds = new Set(ws.habits.map((h) => h.id));
        const mergedHabits = [
          ...ws.habits,
          ...incomingHabits.filter((h) => !existingHabitIds.has(h.id)),
        ];

        const existingLogKeys = new Set(ws.habitLogs.map((l) => `${l.habitId}:${l.logDate}`));
        const existingLogIds = new Set(ws.habitLogs.map((l) => l.id));
        const mergedHabitLogs = [
          ...ws.habitLogs,
          ...incomingHabitLogs.filter((l) => {
            const key = `${l.habitId}:${l.logDate}`;
            if (existingLogIds.has(l.id) || existingLogKeys.has(key)) return false;
            existingLogKeys.add(key);
            return true;
          }),
        ];

        const existingSessionIds = new Set(ws.focusSessions.map((f) => f.id));
        const mergedSessions = [
          ...ws.focusSessions,
          ...incomingFocusSessions.filter((f) => !existingSessionIds.has(f.id)),
        ];

        const existingReviewDates = new Set(ws.dailyReviews.map((r) => r.reviewDate));
        const existingReviewIds = new Set(ws.dailyReviews.map((r) => r.id));
        const mergedReviews = [
          ...ws.dailyReviews,
          ...incomingDailyReviews.filter((r) => {
            if (existingReviewIds.has(r.id) || existingReviewDates.has(r.reviewDate)) {
              return false;
            }
            existingReviewDates.add(r.reviewDate);
            return true;
          }),
        ];

        const sanitized = sanitizeRelationships({
          courses: mergedCourses,
          exams: mergedExams,
          timetableEntries: mergedTimetableEntries,
          goals: mergedGoals,
          tasks: mergedTasks,
          schedules: mergedSchedules,
          habits: mergedHabits,
          habitLogs: mergedHabitLogs,
          focusSessions: mergedSessions,
        });

        const nextWorkspace: WorkspaceBootstrap = {
          schemaVersion: DB_VERSION,
          profile: ws.profile,
          aiPreferences: ws.aiPreferences,
          courses: mergedCourses,
          exams: sanitized.exams,
          timetableEntries: sanitized.timetableEntries,
          goals: mergedGoals,
          tasks: sanitized.tasks,
          schedules: sanitized.schedules,
          habits: mergedHabits,
          habitLogs: sanitized.habitLogs,
          focusSessions: sanitized.focusSessions,
          dailyReviews: mergedReviews,
        };

        await writeWorkspace(owner.ownerKey, nextWorkspace);
        return nextWorkspace;
      }

      const ownerProfile = ws.profile;
      const importedProfile: Profile = {
        ...ownerProfile,
        fullName:
          data.profile?.fullName !== undefined ? data.profile.fullName : ownerProfile.fullName,
        language: data.profile?.language ?? ownerProfile.language,
        timezone: data.profile?.timezone ?? ownerProfile.timezone,
        workdayStart: data.profile?.workdayStart ?? ownerProfile.workdayStart,
        workdayEnd: data.profile?.workdayEnd ?? ownerProfile.workdayEnd,
        dailyFocusGoalMinutes:
          data.profile?.dailyFocusGoalMinutes ?? ownerProfile.dailyFocusGoalMinutes,
      };

      const sanitized = sanitizeRelationships({
        courses: incomingCourses,
        exams: incomingExams,
        timetableEntries: incomingTimetableEntries,
        goals: incomingGoals,
        tasks: incomingTasks,
        schedules: incomingSchedules,
        habits: incomingHabits,
        habitLogs: incomingHabitLogs,
        focusSessions: incomingFocusSessions,
      });

      const seenReviewDates = new Set<string>();
      const uniqueDailyReviews = incomingDailyReviews.filter((r) => {
        if (seenReviewDates.has(r.reviewDate)) return false;
        seenReviewDates.add(r.reviewDate);
        return true;
      });

      const nextWorkspace: WorkspaceBootstrap = {
        schemaVersion: DB_VERSION,
        profile: importedProfile,
        aiPreferences: data.aiPreferences
          ? {
              ...(ws.aiPreferences || {
                id: makeId(),
                userId,
                consentGranted: false,
                consentUpdatedAt: null,
                planningStyle: 'balanced' as const,
                preferredBreakMinutes: 15,
                includeHabitsInSchedule: true,
                includeGoalsInPriority: true,
              }),
              ...data.aiPreferences,
              userId,
            }
          : ws.aiPreferences,
        courses: incomingCourses,
        exams: sanitized.exams,
        timetableEntries: sanitized.timetableEntries,
        goals: incomingGoals,
        tasks: sanitized.tasks,
        schedules: sanitized.schedules,
        habits: incomingHabits,
        habitLogs: sanitized.habitLogs,
        focusSessions: sanitized.focusSessions,
        dailyReviews: uniqueDailyReviews,
      };

      await writeWorkspace(owner.ownerKey, nextWorkspace);
      return nextWorkspace;
    });
  },

  async deleteAccount() {
    const owner = activeOwner;
    return enqueueForOwner(owner.ownerKey, async () => {
      await removeWorkspace(owner.ownerKey);
      return { deleted: true };
    });
  },
};
