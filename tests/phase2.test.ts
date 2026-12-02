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
  getTimetableEntriesForDate,
  getWeekDatesFromAnchor,
  getWeekdayFromIsoDate,
} from '../src/lib/timetable.ts';
import { api } from '../src/lib/api.ts';
import { copy, localizeError, timetableSessionTypeLabels } from '../src/lib/i18n.ts';
import { MockIndexedDBFactory } from './helpers/mockIndexedDb.ts';

async function installMockIdb(): Promise<MockIndexedDBFactory> {
  await closeStorageConnection();
  resetMemoryStorageForTests();
  const mock = new MockIndexedDBFactory();
  (globalThis as unknown as { indexedDB: unknown }).indexedDB = mock;
  return mock;
}

test('1. Timetable CRUD (lecture/section/lab), recurring vs specificDate matching, and week helpers', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'firebase:tt-student',
    uid: 'tt-student',
    email: 'tt@uni.edu',
    fullName: 'Timetable Student',
  });

  const cs201 = await localStore.createCourse({
    code: 'CS201',
    name: 'Algorithms',
    instructor: 'Dr. Omar',
    credits: 3,
    color: '#2563EB',
  });

  // 2026-12-07 is Monday (dayOfWeek = 1)
  assert.equal(getWeekdayFromIsoDate('2026-12-07'), 1);
  const weekDates = getWeekDatesFromAnchor('2026-12-07');
  assert.equal(weekDates.length, 7);
  assert.equal(weekDates[0], '2026-12-06'); // Sunday
  assert.equal(weekDates[1], '2026-12-07'); // Monday

  const lecture = await localStore.createTimetableEntry({
    courseId: cs201.id,
    title: 'Algorithms Lecture',
    sessionType: 'lecture',
    dayOfWeek: 1,
    isRecurringWeekly: true,
    startTime: '09:00',
    endTime: '10:30',
    location: 'Hall 101',
  });
  assert.equal(lecture.sessionType, 'lecture');
  assert.equal(lecture.isRecurringWeekly, true);

  const lab = await localStore.createTimetableEntry({
    courseId: cs201.id,
    title: 'Makeup Lab Session',
    sessionType: 'lab',
    isRecurringWeekly: false,
    specificDate: '2026-12-07',
    startTime: '13:00',
    endTime: '14:30',
    location: 'Lab B',
  });
  assert.equal(lab.dayOfWeek, 1);
  assert.equal(lab.specificDate, '2026-12-07');

  const section = await localStore.createTimetableEntry({
    courseId: cs201.id,
    title: 'Weekly Section',
    sessionType: 'section',
    dayOfWeek: 3, // Wednesday
    isRecurringWeekly: true,
    startTime: '11:00',
    endTime: '12:00',
  });
  assert.equal(section.sessionType, 'section');

  const ws = await localStore.bootstrap();
  const mondayClasses = getTimetableEntriesForDate(ws.timetableEntries, '2026-12-07');
  assert.equal(mondayClasses.length, 2);
  assert.equal(mondayClasses[0].id, lecture.id);
  assert.equal(mondayClasses[1].id, lab.id);

  // Next Monday (2026-12-14): recurring lecture appears, one-time lab does not
  const nextMondayClasses = getTimetableEntriesForDate(ws.timetableEntries, '2026-12-14');
  assert.equal(nextMondayClasses.length, 1);
  assert.equal(nextMondayClasses[0].id, lecture.id);

  const updated = await localStore.updateTimetableEntry(section.id, {
    location: 'Room 202',
    startTime: '11:30',
    endTime: '12:30',
  });
  assert.equal(updated.location, 'Room 202');
  assert.equal(updated.startTime, '11:30');
});

test('2. Timetable overlap detection on create & update + owner isolation', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'firebase:tt-owner-1',
    uid: 'tt-owner-1',
    email: 'o1@uni.edu',
    fullName: 'Owner 1',
  });

  const c1 = await localStore.createCourse({ code: 'MATH101', name: 'Calculus' });

  const first = await localStore.createTimetableEntry({
    courseId: c1.id,
    title: 'Calculus Lecture',
    sessionType: 'lecture',
    dayOfWeek: 2,
    isRecurringWeekly: true,
    startTime: '10:00',
    endTime: '11:30',
  });

  // Invalid time range rejected
  await assert.rejects(
    () =>
      localStore.createTimetableEntry({
        title: 'Invalid Range',
        sessionType: 'section',
        dayOfWeek: 2,
        isRecurringWeekly: true,
        startTime: '12:00',
        endTime: '11:00',
      }),
    /End time must be later than start time/
  );

  // Overlapping recurring class on Tuesday rejected
  await assert.rejects(
    () =>
      localStore.createTimetableEntry({
        title: 'Overlapping Section',
        sessionType: 'section',
        dayOfWeek: 2,
        isRecurringWeekly: true,
        startTime: '11:00',
        endTime: '12:00',
      }),
    /overlaps with an existing class/
  );

  // Specific-date class on a Tuesday (2026-12-08) overlapping recurring Tuesday class rejected
  await assert.rejects(
    () =>
      localStore.createTimetableEntry({
        title: 'Overlapping One-Time Lab',
        sessionType: 'lab',
        isRecurringWeekly: false,
        specificDate: '2026-12-08',
        startTime: '09:30',
        endTime: '10:30',
      }),
    /overlaps with an existing class/
  );

  // Non-overlapping class succeeds, then updating it into conflict fails
  const second = await localStore.createTimetableEntry({
    title: 'Afternoon Lab',
    sessionType: 'lab',
    dayOfWeek: 2,
    isRecurringWeekly: true,
    startTime: '14:00',
    endTime: '15:30',
  });
  await assert.rejects(
    () =>
      localStore.updateTimetableEntry(second.id, {
        startTime: '10:30',
        endTime: '12:00',
      }),
    /overlaps with an existing class/
  );

  // Updating self within same slot succeeds
  const selfUpdated = await localStore.updateTimetableEntry(first.id, {
    location: 'Hall A',
  });
  assert.equal(selfUpdated.location, 'Hall A');

  // Switch owner -> completely isolated & cross-owner courseId cleared safely
  setActiveStorageOwner({
    ownerKey: 'firebase:tt-owner-2',
    uid: 'tt-owner-2',
    email: 'o2@uni.edu',
    fullName: 'Owner 2',
  });
  const ws2 = await localStore.bootstrap();
  assert.equal(ws2.timetableEntries.length, 0);

  const isolatedEntry = await localStore.createTimetableEntry({
    courseId: c1.id, // belongs to owner 1
    title: 'Owner 2 Class',
    sessionType: 'lecture',
    dayOfWeek: 2,
    isRecurringWeekly: true,
    startTime: '10:00',
    endTime: '11:30',
  });
  assert.equal(isolatedEntry.courseId, null);
});

test('3. Sync timetable to Planner prevents duplicates & respects AI schedule avoidance', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:sync-test',
    uid: 'demo-sync',
    email: 'sync@local.device',
    fullName: 'Sync Tester',
  });

  await localStore.updateAiPreferences({ consentGranted: true });
  const course = await localStore.createCourse({
    code: 'PHY102',
    name: 'Electromagnetism',
    instructor: 'Prof. Huda',
  });

  // 2026-12-09 is Wednesday (dayOfWeek = 3)
  const wedLecture = await localStore.createTimetableEntry({
    courseId: course.id,
    title: 'Electromagnetism Lecture',
    sessionType: 'lecture',
    dayOfWeek: 3,
    isRecurringWeekly: true,
    startTime: '09:00',
    endTime: '11:00',
    location: 'Hall C',
  });

  // AI schedule generation must treat unsynced timetable classes as occupied
  await localStore.createTask({
    title: 'Solve Physics Sheet',
    courseId: course.id,
    durationMinutes: 60,
    priority: 'high',
  });
  const aiPlan = await api.aiGenerateSchedule('2026-12-09', 'en');
  for (const blk of aiPlan.blocks) {
    const overlapsLecture = !(blk.endTime <= '09:00' || blk.startTime >= '11:00');
    assert.equal(overlapsLecture, false, `AI block ${blk.startTime}-${blk.endTime} overlapped lecture`);
  }

  // First sync adds 1 block
  const sync1 = await api.syncTimetableToDate('2026-12-09');
  assert.equal(sync1.added.length, 1);
  assert.equal(sync1.added[0].timetableEntryId, wedLecture.id);
  assert.equal(sync1.added[0].courseId, course.id);
  assert.equal(sync1.skippedDuplicates, 0);

  // Second sync does NOT create a duplicate
  const sync2 = await api.syncTimetableToDate('2026-12-09');
  assert.equal(sync2.added.length, 0);
  assert.equal(sync2.skippedDuplicates, 1);

  // Deleting timetable entry unlinks schedule block cleanly without deleting the schedule block
  await api.deleteTimetableEntry(wedLecture.id);
  const wsAfterEntryDelete = await localStore.bootstrap();
  assert.equal(wsAfterEntryDelete.timetableEntries.length, 0);
  assert.equal(wsAfterEntryDelete.schedules.length, 1);
  assert.equal(wsAfterEntryDelete.schedules[0].timetableEntryId, null);
});

test('4. Non-destructive deleteCourse preserves timetableEntries & schedules and sets courseId to null', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:non-destructive',
    uid: 'demo-nd',
    email: 'nd@local.device',
    fullName: 'ND User',
  });

  const chem = await localStore.createCourse({ code: 'CHEM110', name: 'Organic Chemistry' });
  await localStore.createTimetableEntry({
    courseId: chem.id,
    title: 'Chemistry Lab',
    sessionType: 'lab',
    dayOfWeek: 4,
    isRecurringWeekly: true,
    startTime: '12:00',
    endTime: '14:00',
  });
  await localStore.syncTimetableToDate('2026-12-10'); // Thursday

  await localStore.deleteCourse(chem.id);
  const ws = await localStore.bootstrap();
  assert.equal(ws.courses.length, 0);
  assert.equal(ws.timetableEntries.length, 1);
  assert.equal(ws.timetableEntries[0].courseId, null);
  assert.equal(ws.schedules.length, 1);
  assert.equal(ws.schedules[0].courseId, null);
});

test('5. Backup export/import v1 & v2 compatibility for timetableEntries & ScheduleBlock links', async () => {
  await installMockIdb();
  setActiveStorageOwner({
    ownerKey: 'demo:tt-backup',
    uid: 'demo-tt-backup',
    email: 'backup@local.device',
    fullName: 'Backup Student',
  });

  const course = await localStore.createCourse({ code: 'ENG202', name: 'Technical Writing' });
  const entry = await localStore.createTimetableEntry({
    courseId: course.id,
    title: 'Writing Seminar',
    sessionType: 'section',
    dayOfWeek: 1,
    isRecurringWeekly: true,
    startTime: '10:00',
    endTime: '11:00',
    location: 'Room 12',
  });
  await localStore.syncTimetableToDate('2026-12-07');

  const rawExport = await (await localStore.exportAccount()).text();
  const parsedExport = JSON.parse(rawExport) as {
    version: number;
    timetableEntries: Array<{ id: string }>;
    schedules: Array<{ timetableEntryId?: string | null }>;
  };
  assert.equal(parsedExport.version, 2);
  assert.equal(parsedExport.timetableEntries.length, 1);
  assert.equal(parsedExport.schedules[0].timetableEntryId, entry.id);

  const preview = localStore.previewImport(rawExport);
  assert.equal(preview.counts.timetableEntries, 1);
  assert.equal(preview.sanitizedRefsCount, 0);

  // Merge an external bundle with an orphaned timetable courseId & orphaned schedule timetableEntryId
  const mergeBundle = JSON.stringify({
    version: 2,
    courses: [],
    timetableEntries: [
      {
        id: 'tt-orphan-course',
        courseId: 'missing-course',
        title: 'Guest Lecture',
        sessionType: 'lecture',
        dayOfWeek: 5,
        startTime: '15:00',
        endTime: '16:00',
        isRecurringWeekly: true,
      },
    ],
    schedules: [
      {
        id: 'sched-orphan-tt',
        timetableEntryId: 'missing-tt',
        title: 'Orphaned Synced Block',
        blockType: 'event',
        date: '2026-12-11',
        startTime: '15:00',
        endTime: '16:00',
      },
    ],
  });

  const mergePreview = localStore.previewImport(mergeBundle);
  assert.equal(mergePreview.counts.timetableEntries, 1);
  assert.equal(mergePreview.sanitizedRefsCount, 2);

  const merged = await localStore.importAccount(mergeBundle, 'merge');
  assert.equal(merged.timetableEntries.length, 2);
  const importedTt = merged.timetableEntries.find((x) => x.id === 'tt-orphan-course');
  assert.equal(importedTt?.courseId, null);
  const importedSched = merged.schedules.find((x) => x.id === 'sched-orphan-tt');
  assert.equal(importedSched?.timetableEntryId, null);
});

test('6. Phase 2 Arabic & English localization for courses and timetable errors', () => {
  assert.equal(copy.en.nav.courses, 'Courses');
  assert.equal(copy.en.nav.timetable, 'Timetable');
  assert.equal(copy.ar.nav.courses, 'المقررات');
  assert.equal(copy.ar.nav.timetable, 'الجدول الدراسي');

  assert.equal(timetableSessionTypeLabels.en.lecture, 'Lecture');
  assert.equal(timetableSessionTypeLabels.en.section, 'Section');
  assert.equal(timetableSessionTypeLabels.en.lab, 'Lab');
  assert.equal(timetableSessionTypeLabels.ar.lecture, 'محاضرة');
  assert.equal(timetableSessionTypeLabels.ar.section, 'سكشن / تمرين');
  assert.equal(timetableSessionTypeLabels.ar.lab, 'معمل');

  assert.match(
    localizeError(new Error('Timetable entry overlaps with an existing class on this day.'), 'ar'),
    /تتعارض/
  );
  assert.match(localizeError(new Error('Timetable title is required.'), 'ar'), /عنوان/);
});
