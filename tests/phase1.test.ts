/// <reference types="node" />

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  closeStorageConnection,
  localStore,
  resetMemoryStorageForTests,
  setActiveStorageOwner,
} from '../src/lib/storage.ts';
import {
  changeFocusTimerMode,
  createInitialFocusTimer,
  buildAutoCompletedSessionPayload,
  startOrPauseFocusTimer,
} from '../src/lib/focusTimer.ts';
import { calculateHabitStreak } from '../src/lib/habitStreak.ts';
import {
  copy,
  examTypeLabels,
  localizeError,
  taskSubmissionStatusLabels,
  taskWorkTypeLabels,
} from '../src/lib/i18n.ts';
import { MockIndexedDBFactory } from './helpers/mockIndexedDb.ts';

const DB_NAME = 'my_day_ai_db';

function makeV1Workspace(ownerUid: string, email: string) {
  const userId = `user-${ownerUid}`;
  return {
    profile: {
      id: userId,
      firebaseUid: ownerUid,
      email,
      fullName: `Student ${ownerUid}`,
      language: 'en',
      timezone: 'UTC',
      workdayStart: '09:00',
      workdayEnd: '17:00',
      dailyFocusGoalMinutes: 120,
    },
    aiPreferences: {
      id: `ai-${ownerUid}`,
      userId,
      consentGranted: false,
      consentUpdatedAt: null,
      planningStyle: 'balanced',
      preferredBreakMinutes: 15,
      includeHabitsInSchedule: true,
      includeGoalsInPriority: true,
    },
    tasks: [
      {
        id: 'legacy-task-1',
        userId,
        goalId: 'legacy-goal-1',
        title: 'Legacy Task Preserved',
        description: 'Existing v1 task',
        status: 'todo',
        priority: 'high',
        category: 'learning',
        dueDate: '2026-12-10',
        scheduledDate: null,
        scheduledStart: null,
        durationMinutes: 45,
        recurrence: 'none',
        completedAt: null,
        createdAt: '2026-11-01T10:00:00.000Z',
      },
    ],
    schedules: [
      {
        id: 'legacy-sched-1',
        userId,
        taskId: 'legacy-task-1',
        title: 'Legacy Study Block',
        blockType: 'focus',
        date: '2026-12-10',
        startTime: '10:00',
        endTime: '11:00',
        notes: null,
        isCompleted: false,
      },
    ],
    habits: [
      {
        id: 'legacy-habit-1',
        userId,
        name: 'Daily Reading',
        description: null,
        category: 'learning',
        targetDaysPerWeek: 5,
        color: '#3B82F6',
        archived: false,
      },
    ],
    habitLogs: [
      {
        id: 'legacy-log-1',
        userId,
        habitId: 'legacy-habit-1',
        logDate: '2026-12-01',
        completed: true,
        notes: null,
      },
    ],
    goals: [
      {
        id: 'legacy-goal-1',
        userId,
        title: 'Finish Semester Strong',
        description: null,
        timeframe: 'monthly',
        targetValue: 100,
        currentValue: 40,
        unit: '%',
        targetDate: '2026-12-30',
        status: 'active',
      },
    ],
    focusSessions: [],
    dailyReviews: [],
  };
}

async function installMockIdb(): Promise<MockIndexedDBFactory> {
  await closeStorageConnection();
  resetMemoryStorageForTests();
  const mock = new MockIndexedDBFactory();
  (globalThis as unknown as { indexedDB: unknown }).indexedDB = mock;
  return mock;
}

test('1. IndexedDB v1 -> v2 migration preserves all existing workspaces and records safely', async () => {
  const mock = await installMockIdb();
  const ownerA = makeV1Workspace('uid-a', 'a@university.edu');
  const ownerB = makeV1Workspace('uid-b', 'b@university.edu');

  mock.seedDatabase(DB_NAME, 1, {
    workspaces: {
      'firebase:uid-a': ownerA,
      'firebase:uid-b': ownerB,
    },
  });

  setActiveStorageOwner({
    ownerKey: 'firebase:uid-a',
    uid: 'uid-a',
    email: 'a@university.edu',
    fullName: 'Student A',
  });

  const wsA = await localStore.bootstrap();
  assert.equal(wsA.schemaVersion, 2);
  assert.equal(wsA.tasks.length, 1);
  assert.equal(wsA.tasks[0].title, 'Legacy Task Preserved');
  assert.equal(wsA.goals.length, 1);
  assert.equal(wsA.habits.length, 1);
  assert.equal(wsA.schedules.length, 1);
  assert.deepEqual(wsA.courses, []);
  assert.deepEqual(wsA.exams, []);

  // Verify owner B's v1 data was also migrated non-destructively and remains isolated
  setActiveStorageOwner({
    ownerKey: 'firebase:uid-b',
    uid: 'uid-b',
    email: 'b@university.edu',
    fullName: 'Student B',
  });
  const wsB = await localStore.bootstrap();
  assert.equal(wsB.schemaVersion, 2);
  assert.equal(wsB.profile.firebaseUid, 'uid-b');
  assert.equal(wsB.tasks[0].id, 'legacy-task-1');

  const rawSnap = mock.getRawSnapshot(DB_NAME);
  assert.equal(rawSnap?.version, 2);
  assert.ok(rawSnap?.stores.has('workspaces'));
  assert.ok(rawSnap?.stores.has('schema_meta'));
});

test('2. Failed or blocked v1 -> v2 upgrade preserves original v1 data and reports clear error', async () => {
  const mock = await installMockIdb();
  const ownerA = makeV1Workspace('uid-fail', 'fail@university.edu');
  mock.seedDatabase(DB_NAME, 1, {
    workspaces: {
      'firebase:uid-fail': ownerA,
    },
  });

  // Case A: Blocked upgrade
  mock.simulateBlocked = true;
  setActiveStorageOwner({
    ownerKey: 'firebase:uid-fail',
    uid: 'uid-fail',
    email: 'fail@university.edu',
    fullName: 'Student Fail',
  });

  await assert.rejects(() => localStore.bootstrap(), /Database upgrade is blocked/);
  assert.equal(mock.getRawSnapshot(DB_NAME)?.version, 1);
  assert.ok(mock.getRawSnapshot(DB_NAME)?.stores.get('workspaces')?.has('firebase:uid-fail'));

  // Case B: Migration failure inside versionchange transaction rolls back cleanly
  mock.simulateBlocked = false;
  mock.failOnMigration = true;
  await assert.rejects(() => localStore.bootstrap(), /Database migration to version 2 failed/);
  assert.equal(mock.getRawSnapshot(DB_NAME)?.version, 1);
  const preserved = mock
    .getRawSnapshot(DB_NAME)
    ?.stores.get('workspaces')
    ?.get('firebase:uid-fail') as { tasks: Array<{ title: string }> };
  assert.equal(preserved.tasks[0].title, 'Legacy Task Preserved');

  // Case C: Recovery once unblocked/fixed opens migrated data cleanly
  mock.failOnMigration = false;
  const recovered = await localStore.bootstrap();
  assert.equal(recovered.tasks[0].title, 'Legacy Task Preserved');
});

test('3. Course CRUD, owner isolation, and non-destructive course deletion', async () => {
  await installMockIdb();

  setActiveStorageOwner({
    ownerKey: 'firebase:student-1',
    uid: 'student-1',
    email: 's1@uni.edu',
    fullName: 'Student 1',
  });

  const cs101 = await localStore.createCourse({
    code: 'CS101',
    name: 'Data Structures & Algorithms',
    instructor: 'Dr. Nadia',
    credits: 4,
    semester: 'Fall 2026',
    color: '#2563EB',
    targetGrade: 'A',
    syllabusTopics: ['Arrays & Linked Lists', { title: 'Trees & Graphs', completed: true }],
  });
  assert.equal(cs101.code, 'CS101');
  assert.equal(cs101.syllabusTopics.length, 2);
  assert.equal(cs101.syllabusTopics[1].completed, true);

  const updated = await localStore.updateCourse(cs101.id, {
    targetGrade: 'A+',
    credits: 3,
  });
  assert.equal(updated.targetGrade, 'A+');
  assert.equal(updated.credits, 3);

  // Switch to Student 2 -> must not see Student 1's course or link to it
  setActiveStorageOwner({
    ownerKey: 'firebase:student-2',
    uid: 'student-2',
    email: 's2@uni.edu',
    fullName: 'Student 2',
  });
  const ws2 = await localStore.bootstrap();
  assert.equal(ws2.courses.length, 0);

  const crossOwnerExam = await localStore.createExam({
    courseId: cs101.id, // belongs to student-1, invalid for student-2
    title: 'Isolated Exam',
    examDate: '2026-12-20',
  });
  assert.equal(crossOwnerExam.courseId, null);

  // Switch back to Student 1, link task and exam, then delete course -> links cleared non-destructively
  setActiveStorageOwner({
    ownerKey: 'firebase:student-1',
    uid: 'student-1',
    email: 's1@uni.edu',
    fullName: 'Student 1',
  });

  const { task: assignment } = await localStore.createTask({
    title: 'Lab 3: Binary Trees',
    courseId: cs101.id,
    workType: 'lab',
    weightPercent: 10,
    submissionStatus: 'in_progress',
    earnedScore: 18,
    maxScore: 20,
  });
  const midterm = await localStore.createExam({
    courseId: cs101.id,
    title: 'CS101 Midterm',
    examType: 'midterm',
    examDate: '2026-12-18',
    startTime: '10:00',
    durationMinutes: 90,
    location: 'Hall B',
    weightPercent: 30,
    syllabusUnits: ['Unit 1', 'Unit 2'],
    readinessScore: 70,
  });
  assert.equal(midterm.courseId, cs101.id);
  assert.equal(assignment.courseId, cs101.id);

  await localStore.deleteCourse(cs101.id);
  const afterDelete = await localStore.bootstrap();
  assert.equal(afterDelete.courses.length, 0);
  assert.equal(afterDelete.tasks.length, 1);
  assert.equal(afterDelete.tasks[0].courseId, null);
  assert.equal(afterDelete.exams.length, 1);
  assert.equal(afterDelete.exams[0].courseId, null);
});

test('4. Exam CRUD and Task academic metadata persistence + recurring rollover', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:academic',
    uid: 'demo-academic',
    email: 'demo@local.device',
    fullName: 'Demo',
  });

  const math = await localStore.createCourse({ code: 'MATH201', name: 'Linear Algebra' });
  const exam = await localStore.createExam({
    courseId: math.id,
    title: 'Final Exam',
    examType: 'final',
    examDate: '2027-01-12',
    weightPercent: 50,
    readinessScore: 45,
  });
  assert.equal(exam.examType, 'final');

  const updatedExam = await localStore.updateExam(exam.id, {
    readinessScore: 85,
    location: 'Main Auditorium',
  });
  assert.equal(updatedExam.readinessScore, 85);
  assert.equal(updatedExam.location, 'Main Auditorium');

  const { task } = await localStore.createTask({
    title: 'Weekly Problem Set',
    courseId: math.id,
    workType: 'assignment',
    weightPercent: 5,
    submissionStatus: 'not_started',
    recurrence: 'weekly',
    dueDate: '2026-12-09',
  });
  assert.equal(task.workType, 'assignment');
  assert.equal(task.weightPercent, 5);

  const completed = await localStore.updateTask(task.id, {
    status: 'done',
    submissionStatus: 'graded',
    earnedScore: 95,
    maxScore: 100,
  });
  assert.equal(completed.task.submissionStatus, 'graded');
  assert.equal(completed.task.earnedScore, 95);
  assert.equal(completed.nextOccurrence?.courseId, math.id);
  assert.equal(completed.nextOccurrence?.submissionStatus, 'not_started');

  await localStore.deleteExam(exam.id);
  const ws = await localStore.bootstrap();
  assert.equal(ws.exams.length, 0);
});

test('5. Version 1 & Version 2 backup export/import, Zod sanitization, Merge & Replace compatibility', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:backup',
    uid: 'demo-backup',
    email: 'demo@local.device',
    fullName: 'Backup Tester',
  });

  // A. Import a pure v1 backup (no courses/exams/academic task fields)
  const v1Bundle = JSON.stringify({
    exportedAt: '2026-11-15T12:00:00.000Z',
    version: 1,
    goals: [
      {
        id: 'g-v1',
        title: 'V1 Goal',
        timeframe: 'weekly',
        targetValue: 10,
        currentValue: 4,
        unit: 'hrs',
        status: 'active',
      },
    ],
    tasks: [
      {
        id: 't-v1',
        goalId: 'g-v1',
        title: 'V1 Task',
        status: 'todo',
        priority: 'medium',
        category: 'learning',
        durationMinutes: 30,
        recurrence: 'none',
      },
    ],
    schedules: [],
    habits: [],
    habitLogs: [],
    focusSessions: [],
    dailyReviews: [],
  });

  const v1Preview = localStore.previewImport(v1Bundle);
  assert.equal(v1Preview.counts.courses, 0);
  assert.equal(v1Preview.counts.exams, 0);
  assert.equal(v1Preview.counts.tasks, 1);

  const afterV1Import = await localStore.importAccount(v1Bundle, 'replace');
  assert.equal(afterV1Import.tasks.length, 1);
  assert.equal(afterV1Import.tasks[0].title, 'V1 Task');
  assert.deepEqual(afterV1Import.courses, []);
  assert.deepEqual(afterV1Import.exams, []);

  // B. Create v2 academic entities, export JSON, and verify version: 2 bundle
  const course = await localStore.createCourse({
    code: 'BIO105',
    name: 'Molecular Biology',
    credits: 3,
    syllabusTopics: ['Cell Structure', 'DNA Replication'],
  });
  await localStore.createExam({
    courseId: course.id,
    title: 'BIO105 Quiz 1',
    examType: 'quiz',
    examDate: '2026-12-14',
    weightPercent: 15,
  });
  await localStore.createTask({
    title: 'Lab Report 1',
    courseId: course.id,
    workType: 'lab',
    weightPercent: 10,
    submissionStatus: 'submitted',
  });

  const exportedBlob = await localStore.exportAccount();
  const exportedText = await exportedBlob.text();
  const exportedObj = JSON.parse(exportedText) as {
    version: number;
    courses: unknown[];
    exams: unknown[];
    tasks: Array<{ workType?: string | null }>;
  };
  assert.equal(exportedObj.version, 2);
  assert.equal(exportedObj.courses.length, 1);
  assert.equal(exportedObj.exams.length, 1);
  assert.ok(exportedObj.tasks.some((t) => t.workType === 'lab'));

  // C. Invalid JSON / unsupported version does not alter existing data
  assert.throws(
    () => localStore.previewImport(JSON.stringify({ version: 99, tasks: [] })),
    /Unsupported backup version/
  );
  await assert.rejects(() => localStore.importAccount('not-json', 'replace'), /Invalid JSON/);
  assert.equal((await localStore.bootstrap()).courses.length, 1);

  // D. Merge v2 bundle with orphaned courseId + valid new course
  const v2MergeBundle = JSON.stringify({
    version: 2,
    courses: [
      {
        id: 'c-phys',
        code: 'PHYS101',
        name: 'Mechanics',
        credits: 4,
        syllabusTopics: ['Kinematics'],
      },
    ],
    exams: [
      {
        id: 'e-valid',
        courseId: 'c-phys',
        title: 'Mechanics Midterm',
        examType: 'midterm',
        examDate: '2026-12-22',
        weightPercent: 30,
      },
      {
        id: 'e-orphan',
        courseId: 'non-existent-course',
        title: 'Orphaned Exam Kept Safely',
        examType: 'quiz',
        examDate: '2026-12-23',
      },
    ],
    tasks: [
      {
        id: 't-orphan-course',
        courseId: 'non-existent-course',
        title: 'Task With Missing Course',
        workType: 'assignment',
      },
    ],
  });

  const mergePreview = localStore.previewImport(v2MergeBundle);
  assert.equal(mergePreview.counts.courses, 1);
  assert.equal(mergePreview.counts.exams, 2);
  assert.equal(mergePreview.sanitizedRefsCount, 2);

  const afterMerge = await localStore.importAccount(v2MergeBundle, 'merge');
  // Existing BIO105 + merged PHYS101
  assert.equal(afterMerge.courses.length, 2);
  // Existing Quiz + 2 imported exams (orphaned one kept with courseId: null)
  assert.equal(afterMerge.exams.length, 3);
  const orphanExam = afterMerge.exams.find((e) => e.id === 'e-orphan');
  assert.equal(orphanExam?.courseId, null);
  const orphanTask = afterMerge.tasks.find((t) => t.id === 't-orphan-course');
  assert.equal(orphanTask?.courseId, null);
  assert.equal(orphanTask?.workType, 'assignment');
});

test('6. Arabic and English localization & RTL-safe academic data compatibility', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:bilingual',
    uid: 'demo-bilingual',
    email: 'demo@local.device',
    fullName: 'طالب جامعي',
  });

  assert.equal(copy.en.navGroups.dailyHub, 'Daily Hub');
  assert.equal(copy.en.navGroups.academics, 'Academics');
  assert.equal(copy.en.navGroups.productivity, 'Productivity');
  assert.ok(copy.ar.navGroups.dailyHub.length > 0);
  assert.ok(copy.ar.navGroups.academics.length > 0);
  assert.ok(copy.ar.navGroups.productivity.length > 0);

  assert.equal(examTypeLabels.ar.final, 'اختبار نهائي');
  assert.equal(taskWorkTypeLabels.ar.assignment, 'واجب');
  assert.equal(taskSubmissionStatusLabels.ar.submitted, 'تم التسليم');
  assert.match(localizeError(new Error('Course not found.'), 'ar'), /المقرر/);
  assert.match(localizeError(new Error('Exam not found.'), 'ar'), /الاختبار/);

  const arCourse = await localStore.createCourse({
    code: 'عرب١٠١',
    name: 'الخوارزميات وهياكل البيانات',
    instructor: 'د. أحمد',
    semester: 'الفصل الأول ٢٠٢٦',
    syllabusTopics: ['المصفوفات', 'الأشجار الثنائية'],
  });
  const arExam = await localStore.createExam({
    courseId: arCourse.id,
    title: 'الاختبار النصفي',
    examType: 'midterm',
    examDate: '2026-12-28',
    location: 'مدرج ٢',
  });
  assert.equal(arCourse.name, 'الخوارزميات وهياكل البيانات');
  assert.equal(arExam.title, 'الاختبار النصفي');

  const exported = await (await localStore.exportAccount()).text();
  const reimported = await localStore.importAccount(exported, 'replace');
  assert.equal(reimported.courses[0].name, 'الخوارزميات وهياكل البيانات');
  assert.equal(reimported.exams[0].location, 'مدرج ٢');
});

test('7. Regression checks: Tasks, Goals, Habits, Focus Timer, and Planner', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:regression',
    uid: 'demo-regression',
    email: 'demo@local.device',
    fullName: 'Regression User',
  });

  // Goal auto-completion & reactivation
  const goal = await localStore.createGoal({
    title: 'Complete 4 Chapters',
    targetValue: 4,
    currentValue: 2,
    unit: 'ch',
  });
  const doneGoal = await localStore.updateGoal(goal.id, { currentValue: 4 });
  assert.equal(doneGoal.status, 'completed');
  const reopenedGoal = await localStore.updateGoal(goal.id, { currentValue: 3 });
  assert.equal(reopenedGoal.status, 'active');

  // Task + Planner scheduling & overlap guard + undo restore
  const { task } = await localStore.createTask({
    title: 'Read Chapter 3',
    durationMinutes: 60,
    goalId: goal.id,
  });
  const schedRes = await localStore.scheduleTaskToday(task.id, '2026-12-05');
  assert.equal(schedRes.schedule.date, '2026-12-05');

  await assert.rejects(
    () =>
      localStore.createSchedule({
        taskId: null,
        title: 'Conflicting Block',
        blockType: 'event',
        date: '2026-12-05',
        startTime: schedRes.schedule.startTime,
        endTime: schedRes.schedule.endTime,
        notes: null,
        isCompleted: false,
      }),
    /overlaps with an existing scheduled block/
  );

  // Habits & streaks
  const habit = await localStore.createHabit({ name: 'Review Flashcards', targetDaysPerWeek: 7 });
  await localStore.toggleHabit(habit.id, '2026-12-04');
  await localStore.toggleHabit(habit.id, '2026-12-05');
  const ws = await localStore.bootstrap();
  const streaks = calculateHabitStreak(
    ws.habitLogs.filter((l) => l.habitId === habit.id),
    '2026-12-05'
  );
  assert.equal(streaks.currentStreak, 2);
  assert.equal(streaks.bestStreak, 2);

  // Focus Timer state & session completion
  let timer = createInitialFocusTimer();
  timer = changeFocusTimerMode(timer, 'pomodoro', 25);
  const startMs = Date.UTC(2026, 11, 5, 10, 0, 0);
  timer = startOrPauseFocusTimer(timer, startMs);
  assert.equal(timer.running, true);
  const payload = buildAutoCompletedSessionPayload(timer, startMs + 25 * 60_000);
  assert.equal(payload.status, 'completed');
  assert.equal(payload.actualMinutes, 25);
  const logged = await localStore.createFocusSession({ ...payload, taskId: task.id });
  assert.equal(logged.taskId, task.id);
});
