# MY DAY AI

An AI-powered personal daily planner combining task management, hourly timeblocking, calendar views, habit tracking, Pomodoro focus timers, goals, productivity analytics, and a consent-gated AI assistant — built for **zero-cost ($0) local-first operation**.

## Architecture & Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, `vite-plugin-pwa`
- **Local Storage**: Browser **IndexedDB** (`my_day_ai_db` / `workspaces` store, isolated per Firebase `uid` or Demo session token) with automatic in-memory fallback
- **Backend**: Lightweight Express + TypeScript server (`server.ts`) for serving the app and optional free-tier Gemini AI endpoints
- **Authentication**: Optional Firebase Authentication (Google Sign-In on the free Spark tier, verified server-side via `firebase-admin`) + offline-friendly **Demo Workspace** mode
- **AI**: Optional server-side `@google/genai` (`gemini-4-hydrogen` free tier when `GEMINI_API_KEY` is configured) with automatic deterministic local heuristic fallback (`src/lib/localAi.ts`), guarded by explicit user consent (`aiPreferences.consentGranted`)
- **Localization**: Full English (LTR) and Arabic (RTL) support

## Local Workspace Data & Backups

All user data (`profile`, `aiPreferences`, `tasks`, `schedules`, `habits`, `habitLogs`, `goals`, `focusSessions`, `dailyReviews`) is persisted locally in browser IndexedDB, scoped to each signed-in user or Demo session:

- **JSON Export** and **JSON Import** are available in **Settings** for portable backups and device transfers.
- **Delete Account / Workspace** removes all local IndexedDB records for the active owner.

## Security Safeguards

- All `/api/ai/*` routes require a verified Firebase ID Token (or active `demo-preview-*` session token) in `Authorization: Bearer <token>`.
- `GEMINI_API_KEY` remains strictly server-side; when absent or unavailable, planning features fall back cleanly to local deterministic rules on the client.
- AI Personal Assistant endpoints enforce explicit user consent before sending workspace context to Gemini.

## Running & Building

```bash
npm install
npm run dev      # Starts Express + Vite dev server on port 3000
npm run lint     # TypeScript check
npm run build    # Production bundle + PWA service worker
npm run start    # Production server
```
