# MeetTrace AI — 90-Second Live Hackathon Demo Script

> **Goal:** Prove in 90 seconds that MeetTrace AI extracts decisions, action items, owners, deadlines, open questions, and suggestions with **zero hallucinated accountability**, **clickable transcript evidence**, **human review**, **regenerated approved reports**, and **honest ML evaluation**.

---

## Pre-Demo Backup Notice
If internet/API latency spikes during judging, open `/meetings` → **Reopen Session JSON** → load `public/demo/product-launch-analyzed-demo.json` (real AI extraction captured previously, explicitly labeled `"Previously Analyzed Example (Stored · Not Live AI)"`).

---

## Timed Script (0:00 – 1:30)

### 0:00 – 0:12 | Hook & Problem Framing *(Landing Page `/` or `/analyze`)*
- **Action:** Start on `http://localhost:3000/analyze`.
- **Say:**
  > *"Standard AI meeting summarizers guess owners, invent deadlines, and mix brainstorms with real decisions. MeetTrace AI guarantees every decision is backed by transcript evidence, and every task is accounted for."*

### 0:12 – 0:25 | Upload / Load Sample & Analyze *(Live Gemini Extraction on `/analyze`)*
- **Action:** Click **Load Sample Meeting** (`Product Launch Planning`, showing 7 numbered segments `L001`–`L007` and 3 speakers: `Maya`, `Ravi`, `Dev`), then click **Analyze Meeting**.
- **Say:**
  > *"We ingest this meeting transcript into addressable turns `L001` through `L007` and run Google Gemini server-side extraction with strict schema and evidence validation."*

### 0:25 – 0:42 | Decisions, Missing Info & Evidence Trace (`/workspace`)
- **Action:**
  1. Point to **Explicit Decisions** (`"Keep the current provider for now."` `[L002, L003]`), **Action Items** (`Ravi` + `15 January 2027` `[L004]`), and **Missing Information** (`Dev`'s help page task shows **`Needs deadline`** `[L006]`).
  2. Click **Show Evidence** on `[L002, L003]` — highlight jumps smoothly in the left Transcript Evidence Pane.
- **Say:**
  > *"Every item distinguishes facts from tentative suggestions like Stripe at `L001`. Where Dev gave no date, MeetTrace explicitly flags `Needs deadline` instead of guessing. Clicking Show Evidence scrolls right to the exact spoken lines."*

### 0:42 – 0:60 | Human Review, Editing & Smart Accountability (`/workspace`)
- **Action:**
  1. Click **Confirm** on Decision `D1` and Ravi's budget task.
  2. Click **Edit** on Dev's task, enter deadline **`20 January 2027`**, save (note `Pending re-confirm` + **`Reviewer-supplied · not spoken in meeting`** badge!), then click **Confirm**.
  3. Click **Reject** on the Stripe suggestion, and point briefly to **Accountability Score: 100%** and **Follow-Up Tools**.
- **Say:**
  > *"Humans stay in control: editing resets confirmation so changes are double-checked, and reviewer-added dates are visibly tagged so they are never confused with words spoken in the meeting."*

### 0:60 – 0:78 | Approved-Only Report Generation & A4 PDF Export (`/reports`)
- **Action:** Click **Printable Report** → point to the **Report Outdated** banner locking export buttons → click **Regenerate Report** → show exports unlocking and click **Print / Save PDF** (preview A4 sheet).
- **Say:**
  > *"If findings changed during review, MeetTrace locks exports until you click Regenerate Report—producing a clean 9-section A4 report strictly from confirmed items, excluding rejected and unconfirmed drafts."*

### 0:78 – 0:90 | Honest ML Evaluation & Closing (`/evaluation`)
- **Action:** Click **Evaluation** in the left sidebar. Point to the 6-transcript `Dev` / `Held-Out` pipeline and **Evaluation Pending** guard.
- **Say:**
  > *"Finally, our evaluation suite separates dev and held-out sets across 6 categories—Decisions, Actions, Owners, Deadlines, Suggestions, and Open Questions—and strictly refuses to fabricate accuracy until human annotations are completed. Thank you!"*

---

## Pre-Demo Readiness Checklist

### 1. Environment & Build Verification
- [ ] Run `npm.cmd ci` (or verify `node_modules` intact)
- [ ] Confirm `.env.local` has valid `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite`
- [ ] Run `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run test` (`68/68` green), and `npm.cmd run build`
- [ ] Confirm `GET http://localhost:3000/api/health` returns `200 OK` and `geminiApiKeyConfigured: true`

### 2. Browser & Demo State Preparation
- [ ] Start local production server (`npm.cmd run start`)
- [ ] Clear leftover demo clutter in `/settings` → **Clear Local Data** so counts start clean
- [ ] Keep `public/demo/product-launch-analyzed-demo.json` ready on Desktop for instant offline **Reopen JSON** fallback
- [ ] (Optional Audio Demo) Keep a short `.wav`/`.mp3` recording (`< 3 MB`) ready if judges ask to see Stage 9 audio transcription live
- [ ] Set browser zoom to `100%` and verify print dialog opens A4 cleanly without background graphics clutter
