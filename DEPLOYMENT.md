# MeetTrace AI — Production Deployment Guide

This guide documents the exact settings required to deploy **MeetTrace AI** to **GitHub**, **Vercel**, and (optionally) **Render** without modifying core features or exposing credentials.

---

## 1. Architecture Summary: Is Vercel Alone Sufficient?

**Yes — Vercel alone is sufficient for MeetTrace AI.**

MeetTrace AI does **not** use a separate Express/Fastify/Python backend directory. All backend endpoints reside inside integrated Next.js App Router Route Handlers (`src/app/api/*/route.ts`) running on Node.js (`runtime = "nodejs"`).

- **Option A (Recommended): Single-Platform Vercel Deployment**
  - Deploy the repository once to Vercel. Vercel hosts both the React/Next.js frontend and all `/api/*` serverless routes on the same origin (zero CORS overhead, `NEXT_PUBLIC_API_BASE_URL` left empty).
- **Option B (Supported): Split Frontend (Vercel) + Backend (Render)**
  - If you explicitly want the API routes running on a persistent **Render Node.js Web Service** while serving the UI from **Vercel**:
    1. Deploy the repository on **Render** using `npm run start:render` (which binds Next.js to `0.0.0.0` and Render's injected `$PORT`) and set `ALLOWED_ORIGIN` to your exact Vercel domain (e.g. `https://meettrace-ai.vercel.app`).
    2. Deploy the repository on **Vercel** with `NEXT_PUBLIC_API_BASE_URL=https://<your-render-service>.onrender.com` so browser requests route to Render with CORS handled by `src/proxy.ts`.

---

## 2. Project Technical Inventory

| Property | Value |
| --- | --- |
| **Frontend Framework** | Next.js `16.5.3` (App Router) + React `19.3.1` + TypeScript (`strict`) + Tailwind CSS `4.3.5` |
| **Backend Framework** | Integrated Next.js App Router API Route Handlers (`runtime = "nodejs"`) |
| **Frontend Root Directory** | `.` (Repository Root) |
| **Backend Root Directory** | `.` (Integrated inside `src/app/api/`) |
| **Frontend Build Command** | `npm run build` |
| **Backend Build Command** | `npm run build` (single integrated build) |
| **Backend Start Command** | `npm run start:render` (binds `0.0.0.0` and `$PORT`; standard Next.js start: `npm run start`) |
| **Frontend Output Directory** | `.next` |
| **Health Check Path** | `/api/health` (`GET`, returns HTTP `200` with boolean environment status) |

### Existing API Endpoints

1. `GET /api/health` — Server health check & boolean config diagnostics (`src/app/api/health/route.ts`)
2. `POST /api/ingest` — Transcript & `.txt` validation and line-ID segment parsing (`src/app/api/ingest/route.ts`)
3. `POST /api/analyze` — Gemini API structured decision/action extraction (`src/app/api/analyze/route.ts`)
4. `POST /api/transcribe` — Audio upload (<= 3 MB) verbatim transcription via Gemini (`src/app/api/transcribe/route.ts`)
5. `POST /api/regenerate` — Deterministic report regeneration from confirmed findings (`src/app/api/regenerate/route.ts`)
6. `GET / POST /api/evaluate` — Benchmark annotation loading and evaluation execution (`src/app/api/evaluate/route.ts`)

---

## 3. Environment Variables Reference

Copy `.env.example` to `.env.local` for local runs. Never commit `.env.local` or secret values to GitHub.

| Variable Name | Scope | Required? | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Server only | Required for live AI | Google Gemini API credential (`@google/genai`). |
| `GEMINI_MODEL` | Server only | Recommended | Extraction model ID (default fallback: `gemini-3.5-flash-lite`). |
| `GEMINI_AUDIO_MODEL` | Server only | Optional | Override model for `/api/transcribe` (defaults to `GEMINI_MODEL` / `gemini-3.5-flash-lite`). |
| `MEETTRACE_ACCESS_TOKEN` | Server only | Recommended on public hosts | Protects `/api/analyze`, `/api/transcribe`, and `/api/evaluate`. When `VERCEL=1` or `RENDER=true`, hosted AI routes fail closed (`403`) unless this token is set or `ALLOW_PUBLIC_AI_DEMO=true`. |
| `ALLOW_PUBLIC_AI_DEMO` | Server only | Optional (`false`) | Set to `"true"` only if intentionally opening unauthenticated live Gemini calls to anyone visiting your public URL. |
| `AI_RATE_LIMIT_MAX` | Server only | Optional (`25`) | Sliding-window max requests per IP every 5 minutes on AI endpoints. |
| `ALLOWED_ORIGIN` | Server only (Render) | Needed only for Render + Vercel split | Comma-separated frontend origins permitted for CORS on `/api/*` (e.g. `https://meettrace-ai.vercel.app`). |
| `NEXT_PUBLIC_API_BASE_URL` | Client + Server (Vercel) | Needed only for Render + Vercel split | Public base URL of the Render service (e.g. `https://meettrace-api.onrender.com`). Leave unset when deploying everything on Vercel. |

---

## 4. Exact Render Settings (Node.js Web Service)

> Use this table if deploying the integrated Next.js backend/app as a **Web Service** on Render (`https://dashboard.render.com`).

| Setting | Value |
| --- | --- |
| **Runtime** | `Node` |
| **Root Directory** | `.` (leave blank in Render UI if repo root) |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm run start:render` |
| **Health Check Path** | `/api/health` |
| **Environment Variable Names** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_AUDIO_MODEL`, `MEETTRACE_ACCESS_TOKEN`, `ALLOW_PUBLIC_AI_DEMO`, `AI_RATE_LIMIT_MAX`, `ALLOWED_ORIGIN` |

---

## 5. Exact Vercel Settings

> Use this table when importing the GitHub repository in **Vercel** (`https://vercel.com/new`).

| Setting | Value |
| --- | --- |
| **Framework Preset** | `Next.js` |
| **Root Directory** | `./` (repository root) |
| **Build Command** | `npm run build` (Vercel default) |
| **Output Directory** | `.next` (Next.js automatic default; leave Override toggle off) |
| **Environment Variable Names (Vercel-only deployment)** | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_AUDIO_MODEL`, `MEETTRACE_ACCESS_TOKEN`, `ALLOW_PUBLIC_AI_DEMO`, `AI_RATE_LIMIT_MAX` |
| **Additional Env Var (only if pointing Vercel UI to Render API)** | `NEXT_PUBLIC_API_BASE_URL` |

---

## 6. Local Verification Before Deploying

Run these commands in Windows PowerShell to confirm everything builds and passes cleanly:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

To verify Render startup binding locally (`0.0.0.0` + `$PORT`):

```powershell
$env:PORT = "3005"
npm.cmd run start:render
```

Then visit `http://localhost:3005/api/health` and confirm HTTP `200` with `"status": "ok"`.
