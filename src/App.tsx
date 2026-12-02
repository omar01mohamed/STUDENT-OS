import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  BookOpen,
  Calendar,
  CalendarDays,
  CalendarRange,
  CheckSquare,
  Clock,
  Flame,
  Globe,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
} from 'lucide-react';
import { auth, firebaseProjectId, googleProvider } from './lib/firebase';
import { api, setAuthTokenProvider } from './lib/api';
import {
  buildAutoCompletedSessionPayload,
  buildManualFocusSessionPayload,
  changeFocusTimerMode,
  createInitialFocusTimer,
  getRemainingMs,
  resetFocusTimer,
  startOrPauseFocusTimer,
} from './lib/focusTimer';
import { setActiveStorageOwner } from './lib/storage';
import { copy, getLocalCalendarDateStr, localizeError } from './lib/i18n';
import type {
  AiPrioritySuggestion,
  AiScheduleSuggestion,
  FocusMode,
  FocusTimerState,
  Language,
  ScheduleBlock,
  WorkspaceBootstrap,
} from './types';
import { TodayView } from './components/TodayView';
import { CoursesView } from './components/CoursesView';
import { TimetableView } from './components/TimetableView';
import { TasksView } from './components/TasksView';
import { ScheduleView } from './components/ScheduleView';
import { CalendarView } from './components/CalendarView';
import { HabitsView } from './components/HabitsView';
import { FocusView } from './components/FocusView';
import { GoalsView } from './components/GoalsView';
import { AnalyticsReviewView } from './components/AnalyticsReviewView';
import { SettingsView } from './components/SettingsView';

type TabId =
  | 'today'
  | 'courses'
  | 'timetable'
  | 'tasks'
  | 'schedule'
  | 'calendar'
  | 'habits'
  | 'focus'
  | 'goals'
  | 'analytics'
  | 'settings';

const DEMO_SESSION_KEY = 'myday_demo_token';

function getOrCreateDemoToken(): string {
  const existing = window.sessionStorage.getItem(DEMO_SESSION_KEY);
  if (existing && existing.startsWith('demo-preview-')) return existing;
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const token = `demo-preview-${id}`;
  window.sessionStorage.setItem(DEMO_SESSION_KEY, token);
  return token;
}

function getLocalDateStr(date = new Date()): string {
  return getLocalCalendarDateStr(date);
}

export function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [demoToken, setDemoToken] = useState<string | null>(() => {
    const saved = window.sessionStorage.getItem(DEMO_SESSION_KEY);
    return saved && saved.startsWith('demo-preview-') ? saved : null;
  });
  const [authReady, setAuthReady] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceBootstrap | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateStr());
  const [aiBusy, setAiBusy] = useState(false);
  const [consentPromptOpen, setConsentPromptOpen] = useState(false);
  const [pendingAiAction, setPendingAiAction] = useState<(() => Promise<void>) | null>(null);
  const [prioritySuggestion, setPrioritySuggestion] = useState<AiPrioritySuggestion | null>(null);
  const [aiScheduleDraft, setAiScheduleDraft] = useState<AiScheduleSuggestion | null>(null);
  const [scheduleUndoState, setScheduleUndoState] = useState<{
    date: string;
    blocks: ScheduleBlock[];
  } | null>(null);
  const [authLanguage, setAuthLanguage] = useState<Language>('en');
  const [focusTimer, setFocusTimer] = useState<FocusTimerState>(() => createInitialFocusTimer());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const completedSessionKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setAuthTokenProvider(async () => {
      if (auth.currentUser) {
        return auth.currentUser.getIdToken();
      }
      if (demoToken) {
        return demoToken;
      }
      return null;
    });
  }, [demoToken, firebaseUser]);

  const syncStorageOwner = useCallback((user: User | null, demo: string | null) => {
    if (user) {
      setActiveStorageOwner({
        ownerKey: `firebase:${user.uid}`,
        uid: user.uid,
        email: user.email || `${user.uid}@firebase.local`,
        fullName: user.displayName || null,
      });
    } else if (demo) {
      setActiveStorageOwner({
        ownerKey: `demo:${demo}`,
        uid: demo,
        email: 'demo@local.device',
        fullName: 'Demo Workspace',
      });
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        window.sessionStorage.removeItem(DEMO_SESSION_KEY);
        setDemoToken(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.bootstrap();
      setWorkspace(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && (firebaseUser || demoToken)) {
      syncStorageOwner(firebaseUser, demoToken);
      loadWorkspace();
    } else if (authReady) {
      setWorkspace(null);
    }
  }, [authReady, firebaseUser, demoToken, syncStorageOwner, loadWorkspace]);

  const lang: Language = workspace?.profile.language ?? authLanguage;
  const t = copy[lang];
  const todayDate = getLocalDateStr();

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
    document.title =
      lang === 'ar'
        ? 'MY DAY AI — مخطط يومي شخصي ذكي'
        : 'MY DAY AI — Intelligent Daily Planner';
  }, [lang]);

  const handleGoogleSignIn = async () => {
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      window.sessionStorage.removeItem(DEMO_SESSION_KEY);
      setDemoToken(null);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        setError(
          lang === 'ar'
            ? `النطاق (${host}) غير مصرح به في مشروع Firebase (${firebaseProjectId}). أضفه في Firebase Console -> Authentication -> Settings -> Authorized domains.`
            : `Domain "${host}" is not authorized in Firebase project "${firebaseProjectId}". Add this exact hostname under Firebase Console -> Authentication -> Settings -> Authorized domains, or use Demo Workspace below.`
        );
      } else if (code === 'auth/popup-blocked') {
        setError(
          lang === 'ar'
            ? 'تم حظر نافذة تسجيل الدخول المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.'
            : 'Sign-in popup was blocked by the browser. Please allow popups for this site or use Demo Workspace.'
        );
      } else {
        setError(
          err instanceof Error
            ? lang === 'ar'
              ? `${err.message} — يمكنك أيضاً استخدام مساحة العرض التجريبية أدناه.`
              : `${err.message} — You can also use Demo Workspace below.`
            : lang === 'ar'
              ? 'فشل تسجيل الدخول. جرّب مساحة العرض التجريبية أدناه.'
              : 'Sign-in failed. Try Demo Workspace below.'
        );
      }
    }
  };

  const handleDemoSignIn = () => {
    setError(null);
    const token = getOrCreateDemoToken();
    syncStorageOwner(null, token);
    setDemoToken(token);
  };

  const handleSignOut = async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    window.sessionStorage.removeItem(DEMO_SESSION_KEY);
    setDemoToken(null);
    setWorkspace(null);
    setFocusTimer(createInitialFocusTimer());
  };

  const focusRemainingMs = getRemainingMs(focusTimer, nowMs);

  useEffect(() => {
    if (!focusTimer.running || focusTimer.endTimeMs === null) return;
    setNowMs(Date.now());
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => window.clearInterval(intervalId);
  }, [focusTimer.running, focusTimer.endTimeMs]);

  useEffect(() => {
    if (!focusTimer.running || focusTimer.endTimeMs === null) return;
    if (focusRemainingMs > 0) return;

    const guardKey =
      focusTimer.sessionKey || focusTimer.startedAt || String(focusTimer.endTimeMs);
    if (completedSessionKeysRef.current.has(guardKey)) return;
    completedSessionKeysRef.current.add(guardKey);

    const payload = buildAutoCompletedSessionPayload(focusTimer, Date.now());
    setFocusTimer((prev) => resetFocusTimer(prev));

    void (async () => {
      try {
        await api.createFocusSession(payload);
        await loadWorkspace();
      } catch (err) {
        setError(localizeError(err, lang));
      }
    })();
  }, [focusTimer, focusRemainingMs, loadWorkspace, lang]);

  const handleFocusModeChange = (mode: FocusMode, minutes: number) => {
    setFocusTimer((prev) => changeFocusTimerMode(prev, mode, minutes));
  };

  const handleFocusSelectTask = (taskId: string) => {
    setFocusTimer((prev) => ({ ...prev, selectedTaskId: taskId }));
  };

  const handleFocusStartPause = () => {
    const ts = Date.now();
    setNowMs(ts);
    setFocusTimer((prev) => startOrPauseFocusTimer(prev, ts));
  };

  const handleFocusReset = () => {
    setFocusTimer((prev) => resetFocusTimer(prev));
  };

  const handleFocusCompleteNow = async () => {
    const ts = Date.now();
    const guardKey = focusTimer.sessionKey;
    if (guardKey) {
      if (completedSessionKeysRef.current.has(guardKey)) return;
      completedSessionKeysRef.current.add(guardKey);
    }

    const payload = buildManualFocusSessionPayload(focusTimer, ts);
    setFocusTimer((prev) => resetFocusTimer(prev));
    await api.createFocusSession(payload);
    await loadWorkspace();
  };

  const runWithAiConsent = async (action: () => Promise<void>) => {
    if (!workspace?.aiPreferences?.consentGranted) {
      setPendingAiAction(() => action);
      setConsentPromptOpen(true);
      return;
    }
    setAiBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(localizeError(err, lang));
    } finally {
      setAiBusy(false);
    }
  };

  const handleGrantConsent = async () => {
    try {
      const updated = await api.updateAiPreferences({ consentGranted: true });
      setWorkspace((prev) => (prev ? { ...prev, aiPreferences: updated } : prev));
      setConsentPromptOpen(false);
      if (pendingAiAction) {
        const fn = pendingAiAction;
        setPendingAiAction(null);
        setAiBusy(true);
        try {
          await fn();
        } finally {
          setAiBusy(false);
        }
      }
    } catch (err) {
      setError(localizeError(err, lang));
    }
  };

  const handleAiSmartAdd = async (input: string) => {
    await runWithAiConsent(async () => {
      const parsed = await api.aiParseTask(input, todayDate, lang);
      await api.createTask(parsed);
      await loadWorkspace();
    });
  };

  const handleAiPrioritize = async () => {
    await runWithAiConsent(async () => {
      const res = await api.aiPrioritize(todayDate, lang);
      setPrioritySuggestion(res);
    });
  };

  const handleAiGenerateSchedule = async (date: string) => {
    await runWithAiConsent(async () => {
      const res = await api.aiGenerateSchedule(date, lang);
      setAiScheduleDraft(res);
    });
  };

  const handleAiAdjustSchedule = async (date: string, instruction: string) => {
    await runWithAiConsent(async () => {
      const res = await api.aiAdjustSchedule(date, instruction, lang);
      setAiScheduleDraft(res);
    });
  };

  if (!authReady) {
    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-[#080D1A] text-slate-400"
      >
        {t.loadingApp}
      </div>
    );
  }

  if (!firebaseUser && !demoToken) {
    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="flex min-h-screen flex-col items-center justify-center bg-[#080D1A] px-4"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-8 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/20 text-blue-400">
                <Clock className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-slate-100">{t.appName}</h1>
                <p className="text-xs text-slate-400">{t.tagline}</p>
              </div>
            </div>
            <button
              onClick={() => setAuthLanguage((l) => (l === 'en' ? 'ar' : 'en'))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-300"
            >
              <Globe className="h-3.5 w-3.5" />
              {authLanguage === 'en' ? 'AR' : 'EN'}
            </button>
          </div>

          <p className="mt-6 text-sm leading-relaxed text-slate-300">
            {authLanguage === 'ar'
              ? 'اجمع مهامك، جدولة يومك بالساعة، متابعة العادات، جلسات التركيز، والأهداف مع مساعد تخطيط ذكي.'
              : 'Unify your tasks, hourly timeblocking, calendar views, habit streaks, focus timers, goals, and consent-gated AI planning in one place.'}
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
              {error}
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              onClick={handleGoogleSignIn}
              className="w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
            >
              {t.signInGoogle}
            </button>
            <button
              onClick={handleDemoSignIn}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm font-medium text-slate-200 transition-colors hover:border-slate-600"
            >
              {t.continueDemo}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading && !workspace) {
    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="flex min-h-screen items-center justify-center bg-[#080D1A] text-slate-400"
      >
        {t.loadingWorkspace}
      </div>
    );
  }

  if (!workspace) {
    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#080D1A] px-4 text-center"
      >
        <p className="text-sm text-rose-300">
          {error ? localizeError(error, lang) : t.unableLoadWorkspace}
        </p>
        <div className="flex gap-3">
          <button
            onClick={loadWorkspace}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white"
          >
            {t.retry}
          </button>
          <button
            onClick={handleSignOut}
            className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300"
          >
            {t.signOut}
          </button>
        </div>
      </div>
    );
  }

  const navGroups: Array<{
    id: 'dailyHub' | 'academics' | 'productivity';
    label: string;
    items: Array<{ id: TabId; label: string; icon: React.ReactNode }>;
  }> = [
    {
      id: 'dailyHub',
      label: t.navGroups.dailyHub,
      items: [
        { id: 'today', label: t.nav.today, icon: <LayoutDashboard className="h-4 w-4" /> },
        { id: 'schedule', label: t.nav.schedule, icon: <Calendar className="h-4 w-4" /> },
        { id: 'calendar', label: t.nav.calendar, icon: <CalendarDays className="h-4 w-4" /> },
      ],
    },
    {
      id: 'academics',
      label: t.navGroups.academics,
      items: [
        { id: 'courses', label: t.nav.courses, icon: <BookOpen className="h-4 w-4" /> },
        { id: 'timetable', label: t.nav.timetable, icon: <CalendarRange className="h-4 w-4" /> },
        { id: 'tasks', label: t.nav.tasks, icon: <CheckSquare className="h-4 w-4" /> },
        { id: 'focus', label: t.nav.focus, icon: <Clock className="h-4 w-4" /> },
      ],
    },
    {
      id: 'productivity',
      label: t.navGroups.productivity,
      items: [
        { id: 'habits', label: t.nav.habits, icon: <Flame className="h-4 w-4" /> },
        { id: 'goals', label: t.nav.goals, icon: <Target className="h-4 w-4" /> },
        { id: 'analytics', label: t.nav.analytics, icon: <BarChart3 className="h-4 w-4" /> },
      ],
    },
  ];

  const settingsNavItem: { id: TabId; label: string; icon: React.ReactNode } = {
    id: 'settings',
    label: t.nav.settings,
    icon: <Settings className="h-4 w-4" />,
  };

  const focusMinutesToday = workspace.focusSessions
    .filter((s) => getLocalDateStr(new Date(s.startedAt)) === todayDate)
    .reduce((sum, s) => sum + s.actualMinutes, 0);

  const displayIdentity =
    demoToken && (!workspace.profile.fullName || workspace.profile.fullName === 'Demo Workspace')
      ? t.demoWorkspaceName
      : workspace.profile.fullName || workspace.profile.email;

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-[#080D1A] text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-[#080D1A]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600/20 text-blue-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-100">
                {t.appName}
              </span>
              <p className="text-xs text-slate-400">{displayIdentity}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {demoToken && (
              <button
                onClick={handleGoogleSignIn}
                className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-300 hover:bg-blue-500/20"
              >
                {t.signInGoogle}
              </button>
            )}
            <button
              onClick={async () => {
                const nextLang: Language = lang === 'en' ? 'ar' : 'en';
                setWorkspace((prev) =>
                  prev ? { ...prev, profile: { ...prev.profile, language: nextLang } } : prev
                );
                try {
                  const updated = await api.updateProfile({ language: nextLang });
                  setWorkspace((prev) => (prev ? { ...prev, profile: updated } : prev));
                } catch (err) {
                  setError(localizeError(err, nextLang));
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-700"
            >
              <Globe className="h-3.5 w-3.5" />
              {lang === 'en' ? 'العربية' : 'English'}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:flex-row">
        {/* Sidebar Navigation */}
        <nav
          aria-label="Primary Navigation"
          className="flex items-center gap-1.5 overflow-x-auto pb-2 lg:w-56 lg:shrink-0 lg:flex-col lg:items-stretch lg:gap-4 lg:pb-0"
        >
          {navGroups.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-label={group.label}
              className="flex shrink-0 items-center gap-1.5 lg:flex-col lg:items-stretch lg:gap-1"
            >
              <span className="hidden px-3.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 lg:block">
                {group.label}
              </span>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-start text-sm font-medium transition-colors ${
                    activeTab === item.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          ))}

          <div className="hidden border-t border-slate-800/80 lg:block" />

          <button
            key={settingsNavItem.id}
            onClick={() => setActiveTab(settingsNavItem.id)}
            className={`inline-flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-start text-sm font-medium transition-colors ${
              activeTab === settingsNavItem.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:bg-slate-900 hover:text-slate-100'
            }`}
          >
            {settingsNavItem.icon}
            <span>{settingsNavItem.label}</span>
          </button>
        </nav>

        {/* Main Content */}
        <main className="min-w-0 flex-1 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
              {localizeError(error, lang)}
            </div>
          )}

          {activeTab === 'today' && (
            <TodayView
              lang={lang}
              todayDate={todayDate}
              profile={workspace.profile}
              courses={workspace.courses}
              timetableEntries={workspace.timetableEntries}
              tasks={workspace.tasks}
              schedules={workspace.schedules}
              habits={workspace.habits}
              habitLogs={workspace.habitLogs}
              goals={workspace.goals}
              focusMinutesToday={focusMinutesToday}
              aiBusy={aiBusy}
              onAiSmartAdd={handleAiSmartAdd}
              onToggleTask={async (task) => {
                await api.updateTask(task.id, {
                  status: task.status === 'done' ? 'todo' : 'done',
                });
                await loadWorkspace();
              }}
              onToggleSchedule={async (block) => {
                await api.updateSchedule(block.id, { isCompleted: !block.isCompleted });
                await loadWorkspace();
              }}
              onToggleHabit={async (habitId, date) => {
                await api.toggleHabit(habitId, date);
                await loadWorkspace();
              }}
              onSeedDemo={async () => {
                await api.seedDemo(todayDate, lang);
                await loadWorkspace();
              }}
              onNavigate={(tab) => setActiveTab(tab as TabId)}
            />
          )}

          {activeTab === 'courses' && (
            <CoursesView
              lang={lang}
              todayDate={todayDate}
              courses={workspace.courses}
              exams={workspace.exams}
              timetableEntries={workspace.timetableEntries}
              tasks={workspace.tasks}
              focusSessions={workspace.focusSessions}
              goals={workspace.goals}
              onCreateCourse={async (payload) => {
                await api.createCourse(payload);
                await loadWorkspace();
              }}
              onUpdateCourse={async (id, payload) => {
                await api.updateCourse(id, payload);
                await loadWorkspace();
              }}
              onDeleteCourse={async (id) => {
                await api.deleteCourse(id);
                await loadWorkspace();
              }}
              onCreateTask={async (payload) => {
                await api.createTask(payload);
                await loadWorkspace();
              }}
              onUpdateTask={async (id, payload) => {
                await api.updateTask(id, payload);
                await loadWorkspace();
              }}
              onNavigateToTimetable={() => setActiveTab('timetable')}
            />
          )}

          {activeTab === 'timetable' && (
            <TimetableView
              lang={lang}
              todayDate={todayDate}
              selectedDate={selectedDate}
              courses={workspace.courses}
              timetableEntries={workspace.timetableEntries}
              schedules={workspace.schedules}
              onCreateEntry={async (payload) => {
                await api.createTimetableEntry(payload);
                await loadWorkspace();
              }}
              onUpdateEntry={async (id, payload) => {
                await api.updateTimetableEntry(id, payload);
                await loadWorkspace();
              }}
              onDeleteEntry={async (id) => {
                await api.deleteTimetableEntry(id);
                await loadWorkspace();
              }}
              onSyncDateToSchedule={async (dateIso) => {
                const res = await api.syncTimetableToDate(dateIso);
                await loadWorkspace();
                return res;
              }}
              onSelectDateForPlanner={(date) => {
                setSelectedDate(date);
                setActiveTab('schedule');
              }}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksView
              lang={lang}
              todayDate={todayDate}
              courses={workspace.courses}
              tasks={workspace.tasks}
              goals={workspace.goals}
              aiBusy={aiBusy}
              prioritySuggestion={prioritySuggestion}
              onCreateTask={async (payload) => {
                await api.createTask(payload);
                await loadWorkspace();
              }}
              onUpdateTask={async (id, payload) => {
                await api.updateTask(id, payload);
                await loadWorkspace();
              }}
              onScheduleToday={async (taskId) => {
                await api.scheduleTaskToday(taskId, todayDate);
                await loadWorkspace();
              }}
              onDeleteTask={async (id) => {
                await api.deleteTask(id);
                await loadWorkspace();
              }}
              onAiSmartAdd={handleAiSmartAdd}
              onAiPrioritize={handleAiPrioritize}
            />
          )}

          {activeTab === 'schedule' && (
            <ScheduleView
              lang={lang}
              selectedDate={selectedDate}
              onDateChange={setSelectedDate}
              courses={workspace.courses}
              timetableEntries={workspace.timetableEntries}
              schedules={workspace.schedules}
              tasks={workspace.tasks}
              aiBusy={aiBusy}
              aiDraft={aiScheduleDraft}
              undoAvailable={Boolean(scheduleUndoState)}
              onDiscardDraft={() => setAiScheduleDraft(null)}
              onUndo={async () => {
                if (!scheduleUndoState) return;
                await api.restoreDaySchedules(scheduleUndoState.date, scheduleUndoState.blocks);
                setScheduleUndoState(null);
                await loadWorkspace();
              }}
              onSyncTimetableToDate={async (dateIso) => {
                const res = await api.syncTimetableToDate(dateIso);
                await loadWorkspace();
                return res;
              }}
              onCreateBlock={async (payload) => {
                await api.createSchedule(payload);
                await loadWorkspace();
              }}
              onUpdateBlock={async (id, payload) => {
                await api.updateSchedule(id, payload);
                await loadWorkspace();
              }}
              onDeleteBlock={async (id) => {
                const target = workspace.schedules.find((s) => s.id === id);
                if (target) {
                  setScheduleUndoState({
                    date: target.date,
                    blocks: workspace.schedules.filter((s) => s.date === target.date),
                  });
                }
                await api.deleteSchedule(id);
                await loadWorkspace();
              }}
              onAiGenerate={handleAiGenerateSchedule}
              onAiAdjust={handleAiAdjustSchedule}
              onApplyDraft={async (date, draft) => {
                setScheduleUndoState({
                  date,
                  blocks: workspace.schedules.filter((s) => s.date === date),
                });
                await api.batchSchedule({
                  date,
                  replacePending: true,
                  blocks: draft.blocks,
                });
                setAiScheduleDraft(null);
                await loadWorkspace();
              }}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              lang={lang}
              todayDate={todayDate}
              selectedDate={selectedDate}
              courses={workspace.courses}
              timetableEntries={workspace.timetableEntries}
              tasks={workspace.tasks}
              schedules={workspace.schedules}
              onSelectDateForPlanner={(date) => {
                setSelectedDate(date);
                setActiveTab('schedule');
              }}
            />
          )}

          {activeTab === 'habits' && (
            <HabitsView
              lang={lang}
              todayDate={todayDate}
              habits={workspace.habits}
              habitLogs={workspace.habitLogs}
              onCreateHabit={async (payload) => {
                await api.createHabit(payload);
                await loadWorkspace();
              }}
              onUpdateHabit={async (id, payload) => {
                await api.updateHabit(id, payload);
                await loadWorkspace();
              }}
              onToggleHabit={async (habitId, date) => {
                await api.toggleHabit(habitId, date);
                await loadWorkspace();
              }}
              onDeleteHabit={async (id) => {
                await api.deleteHabit(id);
                await loadWorkspace();
              }}
            />
          )}

          {activeTab === 'focus' && (
            <FocusView
              lang={lang}
              tasks={workspace.tasks}
              sessions={workspace.focusSessions}
              timer={focusTimer}
              remainingMs={focusRemainingMs}
              onModeChange={handleFocusModeChange}
              onSelectTask={handleFocusSelectTask}
              onStartPause={handleFocusStartPause}
              onReset={handleFocusReset}
              onCompleteNow={handleFocusCompleteNow}
              onDeleteSession={async (id) => {
                await api.deleteFocusSession(id);
                await loadWorkspace();
              }}
            />
          )}

          {activeTab === 'goals' && (
            <GoalsView
              lang={lang}
              goals={workspace.goals}
              onCreateGoal={async (payload) => {
                await api.createGoal(payload);
                await loadWorkspace();
              }}
              onUpdateGoal={async (id, payload) => {
                await api.updateGoal(id, payload);
                await loadWorkspace();
              }}
              onDeleteGoal={async (id) => {
                await api.deleteGoal(id);
                await loadWorkspace();
              }}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsReviewView
              lang={lang}
              todayDate={todayDate}
              tasks={workspace.tasks}
              habits={workspace.habits}
              habitLogs={workspace.habitLogs}
              focusSessions={workspace.focusSessions}
              dailyReviews={workspace.dailyReviews}
              onSaveReview={async (date, payload) => {
                await api.upsertDailyReview(date, payload);
                await loadWorkspace();
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              lang={lang}
              profile={workspace.profile}
              aiPreferences={workspace.aiPreferences}
              onUpdateProfile={async (payload) => {
                const updated = await api.updateProfile(payload);
                setWorkspace((prev) => (prev ? { ...prev, profile: updated } : prev));
              }}
              onUpdateAiPrefs={async (payload) => {
                const updated = await api.updateAiPreferences(payload);
                setWorkspace((prev) => (prev ? { ...prev, aiPreferences: updated } : prev));
              }}
              onSeedDemo={async () => {
                await api.seedDemo(todayDate, lang);
                await loadWorkspace();
              }}
              onExportData={async () => {
                const blob = await api.exportAccount();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `my-day-ai-export-${todayDate}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              onPreviewImport={(rawJson) => api.previewImport(rawJson)}
              onImportData={async (rawJson, mode) => {
                setError(null);
                const imported = await api.importAccount(rawJson, mode);
                setWorkspace(imported);
              }}
              onDeleteAccount={async () => {
                await api.deleteAccount();
                await handleSignOut();
              }}
              onSignOut={handleSignOut}
            />
          )}
        </main>
      </div>

      {/* Consent Modal */}
      {consentPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <div className="flex items-center gap-2.5 text-blue-400">
              <ShieldCheck className="h-5 w-5" />
              <h3 className="text-base font-semibold text-slate-100">{t.aiConsentTitle}</h3>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">{t.aiConsentDesc}</p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => {
                  setConsentPromptOpen(false);
                  setPendingAiAction(null);
                }}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:text-white"
              >
                {t.cancel}
              </button>
              <button
                onClick={handleGrantConsent}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
              >
                {t.grantConsent}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
