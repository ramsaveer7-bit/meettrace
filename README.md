# MeetTrace AI

**Every decision backed by evidence. Every task accounted for.**

MeetTrace AI is an enterprise-grade, evidence-backed meeting conversation analyzer and action-item extraction platform built with Next.js App Router, TypeScript, Tailwind CSS, Zod, Recharts, and the Google Gemini API.

---

## Problem Statement

Teams frequently leave meetings with unclear responsibilities, missing deadlines, lost context, and blurred boundaries between firm decisions and tentative ideas. Generic AI summarizers often hallucinate assignees, invent dates, or produce fluent bullet points that cannot be traced back to what participants actually said.

## Proposed Solution

MeetTrace AI ingests meeting transcripts or short audio recordings, segments conversations into addressable evidence turns (`L001`, `L002`, ...), extracts structured decisions, action items, open questions, and suggestions using server-side Google Gemini inference, validates every citation deterministically against the source transcript, and puts a human reviewer in full control before exporting final A4 PDF, Markdown, or JSON reports.

---

## Key Features

- **Multi-Format Transcript & Audio Ingestion (`/analyze`):**
  - Paste transcripts, upload UTF-8 `.txt` files (up to `20,000` chars / `300` non-empty lines), or upload MP3, WAV, and M4A recordings (`<= 3 MB`) converted ephemerally into editable transcripts via `/api/transcribe` with explicit user privacy consent.
  - Preserves original wording, timestamps, speaker labels, and Telugu/English mixed text without inventing speakers.
- **Evidence Trace Verification (`/workspace`):**
  - Split-screen workspace pairing structured findings with highlighted, smooth-scrolling source transcript segments (`Show Evidence` / `Return to item`).
  - Deterministic postprocessing rejects fabricated line references, strips unsupported owners/deadlines, and preserves `"Needs owner"` and `"Needs deadline"` gaps.
- **Human-in-the-Loop Review & Session Persistence (`/workspace`, `/meetings`):**
  - Confirm, Edit (including category reclassification, reviewer notes, and owner/deadline entry), Reject, Undo, or manually add missed items (`Human-added` provenance).
  - Preserves the immutable `originalAiSnapshot` alongside reviewer-approved content, clearly flags `Reviewer-supplied · not spoken in meeting` dates, and supports local browser storage opt-in + JSON session save/reopen.
- **Approved-Only Reports & Outdated Lock (`/reports`):**
  - 9-section executive report including Report Header, Executive Summary, Confirmed Decisions, Action Items table, Unresolved Discussions, Non-Binding Suggestions, Missing Information, Evidence Appendix, and Review Summary.
  - Automatically locks Print/PDF, Markdown, Clipboard Copy, and JSON export whenever findings are modified until **Regenerate Report** (`/api/regenerate`) rebuilds the report from confirmed findings.
- **Accountability & Follow-Up Tools (`/workspace`, `/reports`, `/actions`):**
  - Transparent confirmed-task **Accountability Score** (`%` or `N/A`), grouped editable **Smart Follow-Up Questions**, confirmed-only **Follow-Up Email Draft**, and **Revised Commitment Detection** flagging ambiguous corrections.
- **Human-Grounded ML Evaluation Harness (`/evaluation`, `eval/`):**
  - Real Precision, Recall, and F1 scoring (`N/A` when undefined) across 6 categories (**Decisions**, **Action Items**, **Owners**, **Deadlines**, **Suggestions**, **Open Questions**) using 1-to-1 evidence-grounded matching against human-completed annotations.

---

## Technology Stack

- **Framework:** Next.js `16.5.3` (App Router, Turbopack), React `19.3.1`
- **Language & Validation:** TypeScript `5.9.3` (`strict: true`), Zod `4.6.7`
- **UI & Charts:** Tailwind CSS `4.3.5`, Framer Motion `15.0.3`, Lucide React `1.95.0`, Recharts `3.11.3`
- **AI SDK:** `@google/genai` `3.12.0` (Server-side Node.js routes only)
- **Testing:** Vitest `5.1.2`

---

## Architecture

- **Frontend App Router (`src/app/`):** Landing (`/`), Overview (`/dashboard`), New Meeting Ingestion (`/analyze`), Split-Screen Workspace (`/workspace`), Report & Print (`/reports`), Action Items (`/actions`), Evaluation (`/evaluation`), History (`/meetings`), Settings (`/settings`).
- **API Route Handlers (`src/app/api/`):**
  - `GET /api/health` — Non-secret server readiness and protection status.
  - `POST /api/ingest` — Transcript validation and deterministic line-ID segmentation.
  - `POST /api/analyze` — Server-side Gemini structured extraction + Evidence Trace verification (`128 KB` limit, `maxDuration = 60`).
  - `POST /api/transcribe` — In-memory audio validation (MP3/WAV/M4A `<= 3 MB` magic bytes) and verbatim Gemini transcription (`maxDuration = 60`).
  - `POST /api/regenerate` — Approved-only report rebuild and digest lock update (`512 KB` limit).
  - `GET / POST /api/evaluate` — Human-grounded Precision/Recall/F1 evaluation runner.
- **Security Layer (`src/lib/security/apiGuard.ts`):** Sliding-window IP rate limiter + constant-time `MEETTRACE_ACCESS_TOKEN` check and fail-closed public Vercel guard.

---

## Installation Instructions (Windows PowerShell & macOS/Linux)

> **Windows PowerShell Note:** If execution policy blocks bare `npm` / `npx` (`PSSecurityException`), use `npm.cmd` and `npx.cmd`.

1. **Install dependencies cleanly:**
   ```powershell
   npm.cmd ci
   ```
2. **Create `.env.local` from `.env.example`:**
   ```powershell
   Copy-Item .env.example .env.local
   ```
3. **Configure environment variables in `.env.local`** (see below).
4. **Verify build & run locally in production mode:**
   ```powershell
   npm.cmd run typecheck
   npm.cmd run lint
   npm.cmd run test
   npm.cmd run build
   npm.cmd run start
   ```
5. Open `http://localhost:3000`.

---

## Environment Variables

Configure these server-side variables in `.env.local` (for local runs) or Vercel Project Settings (for hosted deployments). **Never prefix secrets with `NEXT_PUBLIC_`.**

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes (for live AI) | — | Server-side Google Gemini API key |
| `GEMINI_MODEL` | Yes | `gemini-3.5-flash-lite` | Verified Gemini extraction model (`gemini-3.5-flash-lite` recommended) |
| `GEMINI_AUDIO_MODEL` | Optional | `gemini-3.5-flash-lite` | Model used by `/api/transcribe` |
| `MEETTRACE_ACCESS_TOKEN` | Recommended for public hosting | Unset | Shared secret header (`x-meettrace-access-key` / `Bearer`) required to invoke `/api/analyze`, `/api/transcribe`, and `/api/evaluate` |
| `ALLOW_PUBLIC_AI_DEMO` | Optional | `false` | Set `"true"` only if intentionally exposing public unauthenticated AI calls on Vercel |
| `AI_RATE_LIMIT_MAX` | Optional | `25` | Max AI requests per 5-minute window per client IP |

---

## Evaluation Methodology

See [eval/README.md](eval/README.md) for full details.
- Synthetic transcripts in `eval/transcripts/` are split into **Development (`meeting-01`–`02`)** and **Held-Out (`meeting-03`–`06`)**.
- Team reviewers manually populate ground-truth expected findings in `/evaluation` or `eval/annotations/human-annotations.csv` (using `eval/annotations/annotations.template.csv`). AI outputs are **never** marked as human ground truth.
- Evaluation requires same meeting, same category, overlapping supporting evidence lines, equivalent meaning, and 1-to-1 matching. Undefined precision/recall/F1 values render as `N/A`. Wrong owner/deadline values on matched tasks count as both `1 FP` and `1 FN`.

---

## Known Limitations

- Audio transcription enforces a strict **3 MB** upload limit (matching Vercel's `4.5 MB` serverless payload ceiling with multipart headroom) and supports `.mp3`, `.wav`, and `.m4a` only.
- Browser-local meeting history relies on `localStorage` and `sessionStorage`; use **Save JSON** for portable backups across browsers/devices.
- Real benchmark scores remain **Evaluation Pending** until human reviewers complete `eval/annotations/human-annotations.csv` or UI ground-truth entries.
- Upstream Google Gemini API availability (e.g., intermittent HTTP `503` load spikes) requires network access; offline demonstrations can reopen `public/demo/product-launch-analyzed-demo.json`.

---

## Git Workflow & Vercel Deployment Instructions

### Safe Git Commit Instructions
```powershell
git init
git status
# Confirm .env.local, audio files, node_modules, .next, and eval private files are NOT listed!
git add .
git commit -m "Complete MeetTrace AI production release"
```

### Vercel Deployment Steps (Dashboard)
1. Push the repository to a private or public **GitHub repository**.
2. Open the **Vercel Dashboard** → **Add New… → Project** and import your GitHub repository.
3. Keep the repository root (`.`) and the default **Next.js** Framework Preset (`Build Command: npm run build`, `Output Directory: .next`).
4. Under **Environment Variables**, configure:
   - `GEMINI_API_KEY` (your server-side key)
   - `GEMINI_MODEL` = `gemini-3.5-flash-lite`
   - `GEMINI_AUDIO_MODEL` = `gemini-3.5-flash-lite`
   - `MEETTRACE_ACCESS_TOKEN` = `<strong-random-token>` (strongly recommended to protect paid Gemini quota; without this or `ALLOW_PUBLIC_AI_DEMO=true`, hosted AI routes fail closed with `403 PUBLIC_AI_RESTRICTED` while offline Demo Backup and UI workflows remain usable)
5. Click **Deploy** and inspect `/api/health` after the build succeeds.
6. Whenever you edit environment variables in Vercel, open **Deployments → Redeploy** (with build cache disabled if needed) so serverless functions receive the updated values.
