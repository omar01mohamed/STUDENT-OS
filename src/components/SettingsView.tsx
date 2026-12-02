import React, { useEffect, useRef, useState } from 'react';
import { Download, LogOut, Plus, ShieldCheck, Trash2, Upload } from 'lucide-react';
import type {
  AiPreferences,
  ImportMode,
  ImportPreview,
  Language,
  PlanningStyle,
  Profile,
} from '../types';
import {
  copy,
  formatDateTime,
  formatNumber,
  localizeError,
  planningStyleLabels,
} from '../lib/i18n';

interface SettingsViewProps {
  lang: Language;
  profile: Profile;
  aiPreferences: AiPreferences | null;
  onUpdateProfile: (payload: Partial<Profile>) => Promise<void>;
  onUpdateAiPrefs: (payload: Partial<AiPreferences>) => Promise<void>;
  onSeedDemo: () => Promise<void>;
  onExportData: () => Promise<void>;
  onPreviewImport: (rawJson: string) => ImportPreview;
  onImportData: (rawJson: string, mode: ImportMode) => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  profile,
  aiPreferences,
  onUpdateProfile,
  onUpdateAiPrefs,
  onSeedDemo,
  onExportData,
  onPreviewImport,
  onImportData,
  onDeleteAccount,
  onSignOut,
}) => {
  const t = copy[lang];
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fullName, setFullName] = useState(profile.fullName ?? '');
  const [language, setLanguage] = useState<Language>(profile.language);
  const [workdayStart, setWorkdayStart] = useState(profile.workdayStart);
  const [workdayEnd, setWorkdayEnd] = useState(profile.workdayEnd);
  const [dailyFocusGoalMinutes, setDailyFocusGoalMinutes] = useState(
    profile.dailyFocusGoalMinutes
  );
  const [planningStyle, setPlanningStyle] = useState<PlanningStyle>(
    aiPreferences?.planningStyle ?? 'balanced'
  );
  const [preferredBreakMinutes, setPreferredBreakMinutes] = useState(
    aiPreferences?.preferredBreakMinutes ?? 15
  );
  const [consentGranted, setConsentGranted] = useState(
    aiPreferences?.consentGranted ?? false
  );
  const [includeHabitsInSchedule, setIncludeHabitsInSchedule] = useState(
    aiPreferences?.includeHabitsInSchedule ?? true
  );
  const [includeGoalsInPriority, setIncludeGoalsInPriority] = useState(
    aiPreferences?.includeGoalsInPriority ?? true
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    rawJson: string;
    preview: ImportPreview;
  } | null>(null);

  useEffect(() => {
    setFullName(profile.fullName ?? '');
    setLanguage(profile.language);
    setWorkdayStart(profile.workdayStart);
    setWorkdayEnd(profile.workdayEnd);
    setDailyFocusGoalMinutes(profile.dailyFocusGoalMinutes);
  }, [
    profile.fullName,
    profile.language,
    profile.workdayStart,
    profile.workdayEnd,
    profile.dailyFocusGoalMinutes,
  ]);

  useEffect(() => {
    setPlanningStyle(aiPreferences?.planningStyle ?? 'balanced');
    setPreferredBreakMinutes(aiPreferences?.preferredBreakMinutes ?? 15);
    setConsentGranted(aiPreferences?.consentGranted ?? false);
    setIncludeHabitsInSchedule(aiPreferences?.includeHabitsInSchedule ?? true);
    setIncludeGoalsInPriority(aiPreferences?.includeGoalsInPriority ?? true);
  }, [
    aiPreferences?.planningStyle,
    aiPreferences?.preferredBreakMinutes,
    aiPreferences?.consentGranted,
    aiPreferences?.includeHabitsInSchedule,
    aiPreferences?.includeGoalsInPriority,
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      await Promise.all([
        onUpdateProfile({
          fullName: fullName.trim() || null,
          language,
          workdayStart,
          workdayEnd,
          dailyFocusGoalMinutes,
        }),
        onUpdateAiPrefs({
          consentGranted,
          planningStyle,
          preferredBreakMinutes,
          includeHabitsInSchedule,
          includeGoalsInPriority,
        }),
      ]);
      setSavedMsg(t.saved);
      setTimeout(() => setSavedMsg(null), 2500);
    } catch (err) {
      setErrorMsg(localizeError(err, lang));
    } finally {
      setSaving(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSavedMsg(null);
    try {
      const text = await file.text();
      const preview = onPreviewImport(text);
      setPendingImport({ fileName: file.name, rawJson: text, preview });
    } catch (err) {
      setErrorMsg(localizeError(err, lang));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmImport = async (mode: ImportMode) => {
    if (!pendingImport || importing) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      await onImportData(pendingImport.rawJson, mode);
      setPendingImport(null);
      setSavedMsg(
        lang === 'ar'
          ? mode === 'merge'
            ? 'تم دمج النسخة الاحتياطية بنجاح'
            : 'تم استبدال البيانات بنجاح'
          : mode === 'merge'
            ? 'Backup merged'
            : 'Backup replaced workspace'
      );
      setTimeout(() => setSavedMsg(null), 3000);
    } catch (err) {
      setErrorMsg(localizeError(err, lang));
      setPendingImport(null);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="space-y-6 rounded-xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-100">
            {lang === 'ar' ? 'إعدادات الملف الشخصي والعمل' : 'Profile & Workday Settings'}
          </h3>
          <div className="flex items-center gap-3">
            {errorMsg && <span className="text-xs font-medium text-rose-400">{errorMsg}</span>}
            {savedMsg && <span className="text-xs font-medium text-emerald-400">{savedMsg}</span>}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">
              {lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              {lang === 'ar' ? 'اللغة' : 'Language'}
            </label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            >
              <option value="en">English (LTR)</option>
              <option value="ar">العربية (RTL)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              {lang === 'ar' ? 'هدف التركيز اليومي (دقائق)' : 'Daily Focus Goal (min)'}
            </label>
            <input
              type="number"
              min={15}
              max={720}
              value={dailyFocusGoalMinutes}
              onChange={(e) => setDailyFocusGoalMinutes(Number(e.target.value) || 120)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              {lang === 'ar' ? 'بداية يوم العمل' : 'Workday Start'}
            </label>
            <input
              type="time"
              value={workdayStart}
              onChange={(e) => setWorkdayStart(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs text-slate-400">
              {lang === 'ar' ? 'نهاية يوم العمل' : 'Workday End'}
            </label>
            <input
              type="time"
              value={workdayEnd}
              onChange={(e) => setWorkdayEnd(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-slate-100"
            />
          </div>
        </div>

        <hr className="border-slate-800" />

        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-blue-400" />
            <h3 className="text-base font-semibold text-slate-100">{t.aiConsentTitle}</h3>
          </div>

          <label className="flex items-start gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={consentGranted}
              onChange={(e) => setConsentGranted(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-slate-600"
            />
            <span>{t.aiConsentDesc}</span>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'أسلوب التخطيط' : 'AI Planning Style'}
              </label>
              <select
                value={planningStyle}
                onChange={(e) => setPlanningStyle(e.target.value as PlanningStyle)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              >
                <option value="deep_work">{planningStyleLabels[lang].deep_work}</option>
                <option value="balanced">{planningStyleLabels[lang].balanced}</option>
                <option value="sprint">{planningStyleLabels[lang].sprint}</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">
                {lang === 'ar' ? 'مدة الاستراحة (دقائق)' : 'Preferred Break (min)'}
              </label>
              <input
                type="number"
                min={5}
                max={60}
                value={preferredBreakMinutes}
                onChange={(e) => setPreferredBreakMinutes(Number(e.target.value) || 15)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-sm text-slate-300">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeHabitsInSchedule}
                onChange={(e) => setIncludeHabitsInSchedule(e.target.checked)}
              />
              <span>
                {lang === 'ar' ? 'تضمين العادات في الجدول' : 'Include habits in AI schedule'}
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeGoalsInPriority}
                onChange={(e) => setIncludeGoalsInPriority(e.target.checked)}
              />
              <span>
                {lang === 'ar' ? 'مراعاة الأهداف في الأولويات' : 'Include goals in AI priorities'}
              </span>
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {saving ? t.savingSettings : t.saveSettings}
        </button>
      </form>

      {/* Workspace Data & Account Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="flex flex-wrap gap-3">
          <button
            onClick={onSeedDemo}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-slate-200 hover:border-slate-600"
          >
            <Plus className="h-4 w-4" />
            {t.loadSampleDay}
          </button>
          <button
            onClick={onExportData}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-slate-200 hover:border-slate-600"
          >
            <Download className="h-4 w-4" />
            {t.exportData}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-slate-200 hover:border-slate-600"
          >
            <Upload className="h-4 w-4" />
            {t.importData}
          </button>
          <button
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-slate-200 hover:border-slate-600"
          >
            <LogOut className="h-4 w-4" />
            {t.signOut}
          </button>
        </div>

        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-sm text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 className="h-4 w-4" />
            {t.deleteAccount}
          </button>
        ) : (
          <div className="flex items-center gap-2">
            <button
              onClick={onDeleteAccount}
              className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500"
            >
              {lang === 'ar' ? 'تأكيد الحذف النهائي' : 'Confirm Permanent Delete'}
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        )}
      </div>

      {/* Import Confirmation Modal */}
      {pendingImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-base font-semibold text-slate-100">{t.importConfirmTitle}</h3>
            <p dir="ltr" className="mt-2 truncate text-start text-xs text-slate-400">
              {pendingImport.fileName}
            </p>
            {pendingImport.preview.exportedAt && (
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'ar' ? 'تاريخ التصدير:' : 'Exported:'}{' '}
                {formatDateTime(pendingImport.preview.exportedAt, lang)}
              </p>
            )}
            <p className="mt-2 text-sm leading-relaxed text-slate-300">{t.importConfirmDesc}</p>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
              <span>
                {lang === 'ar' ? 'المقررات:' : 'Courses:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.courses, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'الاختبارات:' : 'Exams:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.exams, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'الجدول الدراسي:' : 'Timetable:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.timetableEntries, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'المهام:' : 'Tasks:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.tasks, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'الجدول:' : 'Blocks:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.schedules, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'العادات:' : 'Habits:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.habits, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'الأهداف:' : 'Goals:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.goals, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'التركيز:' : 'Sessions:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.focusSessions, lang)}
                </strong>
              </span>
              <span>
                {lang === 'ar' ? 'المراجعات:' : 'Reviews:'}{' '}
                <strong className="font-mono text-slate-100">
                  {formatNumber(pendingImport.preview.counts.dailyReviews, lang)}
                </strong>
              </span>
            </div>

            {pendingImport.preview.sanitizedRefsCount > 0 && (
              <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                {lang === 'ar'
                  ? `سيتم تنظيف ${formatNumber(pendingImport.preview.sanitizedRefsCount, lang)} من الروابط المفقودة تلقائياً لضمان سلامة البيانات.`
                  : `${pendingImport.preview.sanitizedRefsCount} missing/orphaned reference(s) will be safely cleared on import.`}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={importing}
                onClick={() => setPendingImport(null)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white disabled:opacity-50"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => confirmImport('merge')}
                className="rounded-lg border border-blue-500/40 bg-blue-500/15 px-3.5 py-2 text-xs font-medium text-blue-200 hover:bg-blue-500/25 disabled:opacity-50"
              >
                {t.importMerge}
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => confirmImport('replace')}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {t.importReplace}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
