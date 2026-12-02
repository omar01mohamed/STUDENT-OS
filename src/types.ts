export type Language = 'en' | 'ar';
export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskCategory = 'work' | 'personal' | 'health' | 'learning' | 'finance' | 'general';
export type RecurrenceType = 'none' | 'daily' | 'weekly' | 'monthly';
export type BlockType = 'task' | 'event' | 'break' | 'focus';
export type PlanningStyle = 'deep_work' | 'balanced' | 'sprint';
export type GoalTimeframe = 'daily' | 'weekly' | 'monthly';
export type GoalStatus = 'active' | 'completed' | 'paused';
export type FocusMode = 'pomodoro' | 'deep_work' | 'short_break' | 'long_break';
export type ExamType = 'quiz' | 'midterm' | 'final' | 'practical';
export type TaskWorkType = 'assignment' | 'lab' | 'project' | 'reading' | 'exam_prep' | 'general';
export type TaskSubmissionStatus = 'not_started' | 'in_progress' | 'submitted' | 'graded';
export type TimetableSessionType = 'lecture' | 'section' | 'lab';
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Profile {
  id: string;
  firebaseUid: string;
  email: string;
  fullName: string | null;
  language: Language;
  timezone: string;
  workdayStart: string;
  workdayEnd: string;
  dailyFocusGoalMinutes: number;
}

export interface AiPreferences {
  id: string;
  userId: string;
  consentGranted: boolean;
  consentUpdatedAt: string | null;
  planningStyle: PlanningStyle;
  preferredBreakMinutes: number;
  includeHabitsInSchedule: boolean;
  includeGoalsInPriority: boolean;
}

export interface SyllabusTopic {
  id: string;
  title: string;
  completed: boolean;
  notes?: string | null;
}

export interface Course {
  id: string;
  userId: string;
  code: string;
  name: string;
  instructor: string | null;
  credits: number;
  semester: string | null;
  color: string;
  targetGrade: string | null;
  syllabusTopics: SyllabusTopic[];
  createdAt: string;
  updatedAt: string;
}

export interface Exam {
  id: string;
  userId: string;
  courseId: string | null;
  title: string;
  examType: ExamType;
  examDate: string;
  startTime: string | null;
  durationMinutes: number;
  location: string | null;
  weightPercent: number | null;
  syllabusUnits: string[];
  readinessScore: number;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  userId: string;
  goalId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  category: TaskCategory;
  dueDate: string | null;
  scheduledDate: string | null;
  scheduledStart: string | null;
  durationMinutes: number;
  recurrence: RecurrenceType;
  completedAt: string | null;
  createdAt: string;
  courseId?: string | null;
  workType?: TaskWorkType | null;
  weightPercent?: number | null;
  submissionStatus?: TaskSubmissionStatus | null;
  earnedScore?: number | null;
  maxScore?: number | null;
}

export interface TimetableEntry {
  id: string;
  userId: string;
  courseId: string | null;
  title: string;
  sessionType: TimetableSessionType;
  dayOfWeek: WeekdayIndex;
  startTime: string;
  endTime: string;
  location: string | null;
  instructor: string | null;
  isRecurringWeekly: boolean;
  specificDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ScheduleBlock {
  id: string;
  userId: string;
  taskId: string | null;
  timetableEntryId?: string | null;
  courseId?: string | null;
  title: string;
  blockType: BlockType;
  date: string;
  startTime: string;
  endTime: string;
  notes: string | null;
  isCompleted: boolean;
}

export interface Habit {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  category: string;
  targetDaysPerWeek: number;
  color: string;
  archived: boolean;
}

export interface HabitLog {
  id: string;
  userId: string;
  habitId: string;
  logDate: string;
  completed: boolean;
  notes: string | null;
}

export interface Goal {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  timeframe: GoalTimeframe;
  targetValue: number;
  currentValue: number;
  unit: string;
  targetDate: string | null;
  status: GoalStatus;
}

export interface FocusSession {
  id: string;
  userId: string;
  taskId: string | null;
  mode: FocusMode;
  durationMinutes: number;
  actualMinutes: number;
  status: 'completed' | 'interrupted';
  startedAt: string;
  endedAt: string;
  notes: string | null;
}

export interface DailyReview {
  id: string;
  userId: string;
  reviewDate: string;
  mood: number;
  energy: number;
  wins: string | null;
  blockers: string | null;
  tomorrowFocus: string | null;
}

export interface WorkspaceBootstrap {
  schemaVersion?: number;
  profile: Profile;
  aiPreferences: AiPreferences | null;
  courses: Course[];
  exams: Exam[];
  timetableEntries: TimetableEntry[];
  tasks: Task[];
  schedules: ScheduleBlock[];
  habits: Habit[];
  habitLogs: HabitLog[];
  goals: Goal[];
  focusSessions: FocusSession[];
  dailyReviews: DailyReview[];
}

export type AiSuggestionSource = 'gemini' | 'local';

export interface AiScheduleSuggestion {
  summary: string;
  source?: AiSuggestionSource;
  blocks: Array<{
    taskId?: string | null;
    title: string;
    blockType: BlockType;
    startTime: string;
    endTime: string;
    notes?: string | null;
  }>;
}

export interface AiPrioritySuggestion {
  summary: string;
  source?: AiSuggestionSource;
  recommendations: Array<{
    taskId: string;
    title: string;
    suggestedPriority: TaskPriority;
    reason: string;
  }>;
}

export interface FocusTimerState {
  mode: FocusMode;
  selectedTaskId: string;
  durationMinutes: number;
  running: boolean;
  endTimeMs: number | null;
  remainingMs: number;
  startedAt: string | null;
  sessionKey: string | null;
}

export type ImportMode = 'replace' | 'merge';

export interface ImportPreview {
  exportedAt: string | null;
  counts: {
    courses: number;
    exams: number;
    timetableEntries: number;
    tasks: number;
    schedules: number;
    habits: number;
    habitLogs: number;
    goals: number;
    focusSessions: number;
    dailyReviews: number;
  };
  sanitizedRefsCount: number;
}
