# RUNBOOK.md — MeetTrace AI Operations & Demo Runbook

## 1. Local Startup Commands (Windows PowerShell)

> Always use `npm.cmd` and `npx.cmd` on systems where PowerShell blocks `.ps1` shims.

### Clean Production Mode (Recommended for Live Demo)
```powershell
# 1. Install exact dependencies cleanly
npm.cmd ci

# 2. Verify TypeScript, ESLint, Vitest, and Production Build
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run test
npm.cmd run build

# 3. Start local production server on http://localhost:3000
npm.cmd run start
```

### Development Mode
```powershell
npm.cmd run dev
```

### Health Verification
Open or probe `http://localhost:3000/api/health`. Expect HTTP `200` with:
- `"status": "ok"`
- `"geminiApiKeyConfigured": true` (when `.env.local` has `GEMINI_API_KEY`)

---

## 2. Environment Configuration

Copy `.env.example` to `.env.local` for local use:
```env
GEMINI_API_KEY=<server-only-key>
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_AUDIO_MODEL=gemini-3.5-flash-lite
# Hosted security (leave unset locally; set on Vercel):
MEETTRACE_ACCESS_TOKEN=
ALLOW_PUBLIC_AI_DEMO=false
```

- Never commit `.env.local` or expose keys via `NEXT_PUBLIC_*`.
- On **Vercel**: set `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, and `MEETTRACE_ACCESS_TOKEN` in **Project Settings → Environment Variables**, then click **Redeploy**.

---

## 3. GitHub & Vercel Deployment Procedure

1. Verify clean tree before pushing (`git status` must exclude `.env.local`, `node_modules/`, `.next/`, `eval/annotations/human-annotations.csv`, `eval/predictions/*.json`, and audio files).
2. Create a GitHub repository and push the main branch.
3. In Vercel Dashboard: **Add New → Project → Import Git Repo**.
4. Leave Framework Preset = **Next.js**, Root Directory = `.`, Build Command = `npm run build`.
5. Add Environment Variables (`GEMINI_API_KEY`, `GEMINI_MODEL`, `MEETTRACE_ACCESS_TOKEN`) and click **Deploy**.
6. Verify deployment URL:
   - `GET /api/health` returns `200 OK`
   - Landing page `/`, `/dashboard`, `/analyze`, `/workspace`, `/reports`, `/evaluation` load with HTTP `200`.

---

## 4. Offline Demonstration Procedure (Zero Internet / Protected AI Mode)

If Wi-Fi drops, Gemini quota runs out, or hosted AI routes are intentionally locked (`403 PUBLIC_AI_RESTRICTED`):

1. Start local server (`npm.cmd run start` or open hosted URL).
2. Navigate to **`/meetings`** or **`/workspace`**.
3. Click **Reopen Session JSON** (or **Reopen JSON**) and select:
   ```
   public/demo/product-launch-analyzed-demo.json
   ```
4. This loads a genuine, previously analyzed `"Product Launch Planning"` session (captured from real `gemini-3.5-flash-lite` inference and labeled **"Previously Analyzed Example (Stored · Not Live AI)"**) **without making any live AI call**.
5. Demonstrate the full post-analysis workflow smoothly:
   - **Evidence Trace:** Click `Show Evidence` (`[L002, L003]`, `[L004]`) and `Return to item`.
   - **Human Review:** Confirm Decision `D1`, confirm Ravi's action item, edit Dev's action item to add deadline `"20 January 2027"`, re-confirm, reject Stripe suggestion, undo, add missed item (`Maya`, `[L005]`).
   - **Accountability & Follow-Ups:** Show live Accountability Score jump (`0%` → `100%`) and open `Follow-Up Questions` / `Follow-Up Email Draft`.
   - **Report Regeneration & Export:** Open `/reports`, show **Report Outdated** export lock, click **Regenerate Report**, then demonstrate **Copy Report**, **Export Markdown**, and **Print / Save PDF**.

---

## 5. Common Error Solutions & Recovery Procedures

| Symptom / Error | Cause | Resolution |
| --- | --- | --- |
| `404` / `PROVIDER_ERROR` on `/api/analyze` | `.env.local` has deprecated/inaccessible model (`gemini-2.5-flash`) | Update `GEMINI_MODEL=gemini-3.5-flash-lite` in `.env.local` (or Vercel) and restart/redeploy. |
| `503` transient error from Gemini | Upstream Google API temporary overload | `/api/analyze` retries once automatically after `500ms`; if it persists, wait 10s and retry or use the Offline Demo Backup JSON. |
| `429 QUOTA_EXCEEDED` or `RATE_LIMIT_EXCEEDED` | Gemini quota limit hit or local IP burst (>25 req / 5 min) | Wait for cooldown (`Retry-After` header) or switch to Offline Demo Backup JSON. |
| `403 PUBLIC_AI_RESTRICTED` on Vercel | Hosted AI routes fail closed without `MEETTRACE_ACCESS_TOKEN` | Configure `MEETTRACE_ACCESS_TOKEN` in Vercel env vars and pass `x-meettrace-access-key` header, or demonstrate locally. |
| `413` on audio upload | File exceeds `3 MB` (or Vercel `4.5 MB` function ceiling) | Compress audio or trim recording to a short clip (`<= 3 MB`) in `.mp3`, `.wav`, or `.m4a`. |
| `PSSecurityException` on Windows | PowerShell blocks `npm.ps1` | Use `npm.cmd` and `npx.cmd` instead of bare `npm` / `npx`. |
| Browser localhost connection timeout | Server started inside sandbox on Windows | Start local demo server outside sandbox (`npm.cmd run start`). |

---

## 6. Recovery Procedures

- **Corrupted Browser Storage State:** Navigate to `/settings` → **Clear Local Data** (or `/meetings` → **Clear History**) to reset local `localStorage` without affecting server files.
- **Unresponsive Port 3000:** Find and terminate stale Node listeners (`Get-Process node | Stop-Process`) and re-run `npm.cmd run start`.
