import type { FocusMode, FocusSession, FocusTimerState } from '../types';

export function createInitialFocusTimer(
  mode: FocusMode = 'pomodoro',
  minutes = 25,
  selectedTaskId = ''
): FocusTimerState {
  return {
    mode,
    selectedTaskId,
    durationMinutes: minutes,
    running: false,
    endTimeMs: null,
    remainingMs: minutes * 60 * 1000,
    startedAt: null,
    sessionKey: null,
  };
}

export function getRemainingMs(timer: FocusTimerState, nowMs: number): number {
  if (timer.running && timer.endTimeMs !== null) {
    return Math.max(0, timer.endTimeMs - nowMs);
  }
  return Math.max(0, timer.remainingMs);
}

function createSessionKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `session-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function startOrPauseFocusTimer(
  timer: FocusTimerState,
  nowMs: number
): FocusTimerState {
  if (timer.running) {
    return {
      ...timer,
      running: false,
      endTimeMs: null,
      remainingMs: getRemainingMs(timer, nowMs),
    };
  }

  const baseRemaining =
    timer.remainingMs > 0 ? timer.remainingMs : timer.durationMinutes * 60 * 1000;
  return {
    ...timer,
    running: true,
    endTimeMs: nowMs + baseRemaining,
    remainingMs: baseRemaining,
    startedAt: timer.startedAt ?? new Date(nowMs).toISOString(),
    sessionKey: timer.sessionKey ?? createSessionKey(),
  };
}

export function resetFocusTimer(timer: FocusTimerState): FocusTimerState {
  return {
    ...timer,
    running: false,
    endTimeMs: null,
    remainingMs: timer.durationMinutes * 60 * 1000,
    startedAt: null,
    sessionKey: null,
  };
}

export function changeFocusTimerMode(
  timer: FocusTimerState,
  mode: FocusMode,
  minutes: number
): FocusTimerState {
  return createInitialFocusTimer(mode, minutes, timer.selectedTaskId);
}

export function buildAutoCompletedSessionPayload(
  timer: FocusTimerState,
  nowMs = Date.now()
): Omit<FocusSession, 'id' | 'userId'> {
  const endMs = timer.endTimeMs ?? nowMs;
  const durationMs = timer.durationMinutes * 60 * 1000;
  return {
    taskId: timer.selectedTaskId || null,
    mode: timer.mode,
    durationMinutes: timer.durationMinutes,
    actualMinutes: timer.durationMinutes,
    status: 'completed',
    startedAt: timer.startedAt ?? new Date(endMs - durationMs).toISOString(),
    endedAt: new Date(endMs).toISOString(),
    notes: null,
  };
}

export function buildManualFocusSessionPayload(
  timer: FocusTimerState,
  nowMs: number
): Omit<FocusSession, 'id' | 'userId'> {
  const durationMs = timer.durationMinutes * 60 * 1000;
  const remainingMs = getRemainingMs(timer, nowMs);
  const elapsedMs = Math.max(0, durationMs - remainingMs);

  // Retroactive manual log when timer has not been started yet
  if (!timer.startedAt && elapsedMs === 0) {
    return {
      taskId: timer.selectedTaskId || null,
      mode: timer.mode,
      durationMinutes: timer.durationMinutes,
      actualMinutes: timer.durationMinutes,
      status: 'completed',
      startedAt: new Date(nowMs - durationMs).toISOString(),
      endedAt: new Date(nowMs).toISOString(),
      notes: null,
    };
  }

  const elapsedSeconds = Math.round(elapsedMs / 1000);
  const actualMinutes = Math.max(
    1,
    Math.min(timer.durationMinutes, Math.round(elapsedSeconds / 60))
  );
  const isCompleted = remainingMs <= 0;

  return {
    taskId: timer.selectedTaskId || null,
    mode: timer.mode,
    durationMinutes: timer.durationMinutes,
    actualMinutes: isCompleted ? timer.durationMinutes : actualMinutes,
    status: isCompleted ? 'completed' : 'interrupted',
    startedAt: timer.startedAt ?? new Date(nowMs - elapsedMs).toISOString(),
    endedAt: new Date(nowMs).toISOString(),
    notes: null,
  };
}
