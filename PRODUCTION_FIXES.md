# PRODUCTION_FIXES.md — MeetTrace AI

## 1. Root Cause Analysis

Inspection of the codebase and live diagnostic output from `https://meettrace-beryl.vercel.app/api/health` revealed three connected production issues:

1. **Production `403 PUBLIC_AI_RESTRICTED` on `POST /api/analyze` & `/api/transcribe`:**
   - Live `/api/health` on `https://meettrace-beryl.vercel.app/` reported:
     - `"geminiApiKeyConfigured": false`
     - `"accessProtectionActive": true`
     - `"accessTokenConfigured": false`
     - `"hostedDeployment": true`
     - `"publicAiDemoAllowed": false`
   - `checkEndpointGuard` (`src/lib/security/apiGuard.ts`) failed closed with HTTP `403 PUBLIC_AI_RESTRICTED` because neither `GEMINI_API_KEY` nor `MEETTRACE_ACCESS_TOKEN` was configured in Vercel's deployment environment.
   - Furthermore, before this update there was no `HttpOnly` server-signed presenter authentication endpoint, meaning hosted presenters had no way to unlock AI features cleanly without storing raw tokens in browser storage.

2. **Misleading `.env.local` Runtime Messages in Hosted UI:**
   - `WorkspaceShell.tsx`, `AppHeader.tsx`, `src/app/settings/page.tsx`, and `geminiProvider.ts` showed `"Not Set (.env.local)"` / `"not yet set in .env.local"` to end users visiting a hosted Vercel URL instead of understandable service status labels (`AI service available`, `AI service temporarily unavailable`, `Presenter access required`, `Recording processing unavailable`).

3. **Advertised `.vtt` / `.srt` Upload Mismatch & Decentralized Limits:**
   - The landing page (`src/app/page.tsx`) advertised `.txt`, `.vtt`, and `.srt` support, but `src/lib/validation/transcript.ts`, `src/app/analyze/page.tsx`, and `src/app/dashboard/page.tsx` only permitted `.txt` files.
   - Upload/character/line/rate limits were duplicated across multiple files rather than managed in a single centralized module.

---

## 2. Files Modified & Created

### Security & Presenter Authentication
- `src/app/api/auth/session/route.ts` *(Created)* — Server-side presenter session endpoint (`GET`, `POST`, `DELETE`) validating the submitted code with `crypto.timingSafeEqual`, rate-limiting brute-force attempts, and setting an **`HttpOnly`, `SameSite=Lax`, HMAC-SHA256 signed cookie (`meettrace_presenter_session`)** (`Secure` over HTTPS).
- `src/lib/security/apiGuard.ts` *(Modified)* — Validates either the signed `HttpOnly` session cookie OR explicit `x-meettrace-access-key` / `Authorization: Bearer` headers, retains fail-closed quota protection (`PUBLIC_AI_RESTRICTED`, `ACCESS_TOKEN_REQUIRED`, `INVALID_ACCESS_TOKEN`), enforces 5-minute IP rate limits, and adds a server-side daily AI request cap (`AI_DAILY_QUOTA_MAX`).
- `src/lib/security/clientAccessToken.ts` *(Modified)* — Calls `/api/auth/session` with `credentials: "include"` and triggers cross-component health refreshes without persisting raw secrets in browser storage.
- `src/components/security/AccessTokenGateNotice.tsx` *(Created & Updated)* — Clean **Presenter access required** / **AI service available** unlock UI supporting authorized hosted presenters on `/analyze`, `/evaluation`, and `/settings` without server file edits.

### Environment & Runtime Status UI
- `src/app/api/health/route.ts` *(Modified)* — Returns non-secret booleans (`aiServiceAvailable`, `audioProcessingAvailable`, `presenterSessionAuthenticated`, `statusSummary`, `statusMessage`) plus active non-secret `limits`.
- `src/types/meeting.ts` *(Modified)* — Extended `HealthResponse` cleanly.
- `src/hooks/useHealthStatus.ts` *(Modified)* — Sends `credentials: "include"` and automatically re-syncs across sidebar/header/pages on presenter login/logout.
- `src/components/layout/WorkspaceShell.tsx` *(Modified)* — Replaced `Not Set (.env.local)` with `AI Service: Available / Presenter access required / Unavailable` and `Audio Input: Ready / Locked / Unavailable`.
- `src/components/layout/AppHeader.tsx` *(Modified)* — Replaced `.env.local` tooltip/badge with clear AI availability statuses.
- `src/app/settings/page.tsx` *(Modified)* — Displays host-aware configuration diagnostics, recording readiness, and active safeguard limits.
- `src/lib/ai/geminiProvider.ts` *(Modified)* — Removed misleading `.env.local` text from server error responses.
- `src/proxy.ts` *(Modified)* — Added `Access-Control-Allow-Credentials: true` for exact `ALLOWED_ORIGIN` matches so cookie-backed sessions work across split Render + Vercel hosts too.

### Transcript Upload (`.txt`, `.vtt`, `.srt`) & Centralized Limits
- `src/lib/config/limits.ts` *(Created)* — Centralized, server-bounded limits configuration (`MAX_TRANSCRIPT_CHARS`, `MAX_TRANSCRIPT_NONEMPTY_LINES`, `MAX_UPLOAD_BYTES`, `maxAnalyzeBodyBytes`, `MAX_AUDIO_FILE_BYTES`, rate limits, and explicit video upload safeguard status).
- `src/lib/parsers/subtitles.ts` *(Created)* — Genuine WebVTT (`.vtt`) and SubRip (`.srt`) parsers extracting cue start timestamps (`[HH:MM:SS]`), WebVTT `<v Speaker>` tags and `Speaker:` prefixes, stripping styling markup, and returning `MALFORMED_SUBTITLE` on broken headers or invalid timecodes.
- `src/lib/validation/transcript.ts` & `src/lib/validation/audio.ts` *(Modified)* — Consumed `getAppLimits()`, added `.txt`, `.vtt`, `.srt` support, and implemented `decodeAndNormalizeTranscriptFileBytes`.
- `src/app/api/ingest/route.ts`, `src/app/api/analyze/route.ts`, `src/app/api/transcribe/route.ts` *(Modified)* — Enforced `.txt`/`.vtt`/`.srt` normalization and centralized limits on the backend.
- `src/app/analyze/page.tsx`, `src/app/dashboard/page.tsx`, `src/components/meetings/AudioUploadSection.tsx`, `src/app/evaluation/page.tsx` *(Modified)* — Enabled `.txt,.vtt,.srt` file selection/drop, passed `credentials: "include"`, and showed clean recording-availability notices.
- `DEPLOYMENT.md` & `.env.example` *(Modified)* — Documented presenter authentication setup and centralized safeguard env variables.

### Verification Tests Added
- `tests/productionHardening.test.ts` *(Created)* — Tests `/api/auth/session` `HttpOnly` cookie auth (wrong, missing, valid, sign-out), `.vtt`/`.srt` parsing & malformed rejection, `/api/ingest` subtitle upload, and clamped limits.

---

## 3. Required Environment Variable Names (No Secret Values Exposed)

| Variable Name | Required For | Scope | Notes |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Live analysis & audio transcription | **Server only** | Never prefix with `NEXT_PUBLIC_` |
| `GEMINI_MODEL` | Model selection | **Server only** | Recommended: `gemini-3.5-flash-lite` |
| `GEMINI_AUDIO_MODEL` | Optional audio model override | **Server only** | Defaults to `GEMINI_MODEL` / `gemini-3.5-flash-lite` |
| `MEETTRACE_ACCESS_TOKEN` | Hosted presenter authentication | **Server only** | Passphrase entered in UI to mint `HttpOnly` session cookie |
| `ALLOW_PUBLIC_AI_DEMO` | Optional open unauthenticated demo | **Server only** | Leave `false` when using `MEETTRACE_ACCESS_TOKEN` |
| `AI_RATE_LIMIT_MAX` | Optional per-5-min IP limit | **Server only** | Default `25` |
| `AI_DAILY_QUOTA_MAX` | Optional daily AI cap | **Server only** | Default `250` |
| `MEETTRACE_MAX_TRANSCRIPT_CHARS` | Optional character limit override | **Server only** | Default `20000`, clamped max `60000` |
| `MEETTRACE_MAX_TRANSCRIPT_LINES` | Optional line limit override | **Server only** | Default `300`, clamped max `1000` |
| `MEETTRACE_MAX_UPLOAD_BYTES` | Optional transcript file byte limit | **Server only** | Default `262144` (256 KB), clamped max `524288` |
| `MEETTRACE_MAX_AUDIO_BYTES` | Optional audio file byte limit | **Server only** | Default `3145728` (3 MB), clamped max `4194304` (4 MB) |
| `ALLOWED_ORIGIN` | Split Render API + Vercel UI only | **Server only** | Comma-separated frontend origins |
| `NEXT_PUBLIC_API_BASE_URL` | Split Render API + Vercel UI only | **Client + Server** | Leave unset on single-host Vercel |

---

## 4. Vercel & Render Configuration

- **Vercel (Recommended Single-Host):** Framework `Next.js`, Root `./`, Build `npm run build`, Output `.next`. Add `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and `MEETTRACE_ACCESS_TOKEN` under **Settings → Environment Variables**, then redeploy.
- **Render (Optional Web Service):** Runtime `Node`, Root `.`, Build `npm install && npm run build`, Start `npm run start:render`, Health Check `/api/health`. Add the server env vars above plus `ALLOWED_ORIGIN`. See `DEPLOYMENT.md` for full tables.

---

## 5. Actual Testing Results

- **TypeScript (`npm.cmd run typecheck`):** Passed (`0` errors).
- **ESLint (`npm.cmd run lint`):** Passed (`0` errors).
- **Unit & Integration Tests (`npm.cmd run test`):** `17` test files, `76/76` tests passed (after code changes).
- **Production Build (`npm.cmd run build`):** Passed cleanly (`18/18` routes built including `/api/auth/session`).
- **Static Bundle Secret Check (`.next/static/*.js`):** `0` leaked secret references.
- **Full 10-Step Production E2E Browser Test (`http://localhost:3006` with `VERCEL=1`, `MEETTRACE_ACCESS_TOKEN`, and live `.env.local` Gemini API):**
  1. `/analyze` initially showed sidebar `AI Service: Presenter access required` / `Audio Input: Locked` (no `.env.local` wording).
  2. Entered presenter access code → `POST /api/auth/session` returned `200 OK`, updating status to `AI service available` / `Authenticated Session`.
  3. Loaded Sample Meeting (`Product Launch Planning`, `407` chars / `11` non-empty lines).
  4. Validated via `POST /api/ingest` (`200 OK`, `7` segments `L001`–`L007`, speakers `Maya`, `Ravi`, `Dev`).
  5. Ran real Gemini extraction via `POST /api/analyze` (`200 OK`, `gemini-3.5-flash-lite`) → navigated to `/workspace`.
  6. Verified extracted findings: `1` Explicit Decision, `2` Action Items, `1` Open Question, `2` Suggestions, `1` Missing Information (`Needs deadline`).
  7. Clicked `Show Evidence` (`[L004]`) and `Return to item`.
  8. Edited `Update the help page.` (`[L006]`) to add deadline `22 January 2027` + reviewer notes; saved edit.
  9. Confirmed Decision `D1` and Action Item `A2` (`100%` accountability coverage).
  10. Opened `/reports`, regenerated report (`v2` from `2` confirmed findings, unconfirmed/rejected excluded), and verified Print/Markdown/JSON exports unlocked with `0` console errors or HTTP failures.

---

## 6. Remaining Issues

1. **Live Production Site (`https://meettrace-beryl.vercel.app/`):** This repository fix has not yet been pushed to GitHub (`main`), and Vercel's Environment Variables (`GEMINI_API_KEY`, `GEMINI_MODEL`, `MEETTRACE_ACCESS_TOKEN`) for `meettrace-beryl.vercel.app` must be saved and redeployed in the Vercel Dashboard before the public URL unlocks AI processing.
2. **External URL Live Verification:** Live AI execution against `https://meettrace-beryl.vercel.app/` itself will succeed only after pushing these commits and configuring the Vercel environment variables above.
