# MeetTrace AI — Hackathon Pitch Deck (6 Slides)

> **Presentation Design System:** Light warm editorial canvas (`#F8F8F5`), primary deep forest ink (`#172421`), brand green (`#11634C`), soft mint accent (`#DDEDE5`), dark sidebar green (`#142822`), amber warning highlights (`#B7791F`), clean sans-serif UI headings paired with monospace evidence IDs (`[L001]`). No purple gradients, no glassmorphism, no generic AI robot art.

---

## Slide 1 — Project Introduction

**Title:** **MeetTrace AI**
**Tagline:** *Every decision backed by evidence. Every task accounted for.*

- **Problem Statement:** `#PS-MEET-01` — Intelligent Meeting Conversation Analyzer and Action-Item Extraction
- **Team Name:** `[Team Name Placeholder]`
- **Team Members:** `[Member 1 — Role]` · `[Member 2 — Role]` · `[Member 3 — Role]` · `[Member 4 — Role]`

### Opening Statement
Meetings produce critical decisions and commitments every day, yet teams still walk away wondering what was actually decided, who owns what, and when it is due. **MeetTrace AI** transforms unstructured transcripts and short meeting recordings into **evidence-verified, human-approved accountability reports** where every finding links directly to what participants actually said.

---

## Slide 2 — Problem & Real-World Impact

### Why Meeting Follow-Through Fails Today
- **Unclear Responsibilities:** Action items are raised in passing (*"We need to test the checkout flow"*) with no explicit owner assigned.
- **Forgotten Commitments & Revisions:** Deadlines shift mid-conversation (*"Tuesday... actually Thursday instead"*) and get buried inside raw notes.
- **Missing Deadlines:** Without structured flagging, unscheduled tasks silently slip past launch windows.
- **Lost Time Reviewing Recordings:** Engineers and leads spend tedious minutes re-reading raw chat logs or re-listening to recordings just to verify a single quote.
- **Unsupported AI Summaries:** Standard LLM summarizers frequently **hallucinate owners**, **invent target dates**, and **blur tentative brainstorming ideas with settled company decisions**.

---

## Slide 3 — Proposed Solution & Workflow

### Evidence-First End-to-End Pipeline
MeetTrace AI enforces strict grounding and human control across six deterministic stages:

1. **Meeting Input:** Paste text, upload UTF-8 `.txt` (`<= 20,000` chars / `300` lines), or upload short `MP3` / `WAV` / `M4A` audio (`<= 3 MB`, consent-gated).
2. **Transcript Processing:** Assigns sequential addressable evidence IDs (`L001`, `L002`, ...) preserving original wording, speakers, and timestamps.
3. **AI Extraction:** Server-side Google Gemini (`gemini-3.5-flash-lite`) extracts Explicit Decisions, Action Items, Open Questions, and Non-Binding Suggestions inside `<TRANSCRIPT_DATA>` isolation.
4. **Evidence Verification:** Deterministic validator rejects fabricated line IDs, clears unsupported owners/deadlines, and preserves `Needs owner` / `Needs deadline`.
5. **Human Review:** Reviewers **Confirm**, **Edit** (requiring re-confirmation), **Reject**, **Undo**, or **Add Missed Items** while keeping the original AI baseline frozen.
6. **Structured Report Generation:** Rebuilds a **9-section A4-printable & Markdown report** strictly from confirmed findings, locking export whenever edits make the report outdated.

![MeetTrace AI Analysis Workspace & Human Review Dashboard](docs/screenshots/workspace-review.png)

---

## Slide 4 — Technical Architecture

### Implemented Stack (Verified Technologies Only)
- **Frontend:** Next.js `16.5.3` App Router, React `19.3.1`, TypeScript (`strict: true`), Tailwind CSS `4.3.5`, Framer Motion `15.0.3`, Lucide React, Recharts `3.11.3`
- **Backend Route Handlers (Node.js Runtime):** `/api/health`, `/api/ingest`, `/api/analyze`, `/api/transcribe`, `/api/regenerate`, `/api/evaluate` (`Zod 4.6.7` runtime validation + IP rate limiting + `MEETTRACE_ACCESS_TOKEN` protection)
- **AI Integration:** `@google/genai` `3.12.0` (`GeminiExtractionProvider` + ephemeral `GeminiAudioTranscriptionProvider` using `gemini-3.5-flash-lite`)
- **Evidence & Review Engine:** `evidenceVerifier.ts`, `postprocess.ts`, `reviewMutations.ts`, `accountability.ts`, `regenerate.ts`, `export.ts`
- **Storage:** Browser `localStorage` (opt-in history) & `sessionStorage` + schema- & reference-validated JSON session import/export
- **Evaluation & QA:** `eval/` benchmark suite (`eval/transcripts/`, `annotations.template.csv`, `npm run eval`), Vitest `5.1.2` (`68/68` tests passing)

```mermaid
flowchart LR
    U["User Input<br/>(Transcript / .txt / Audio ≤3 MB)"] --> P["Deterministic Parser & Limits<br/>(L001+ · 20k chars · Magic Bytes)"]
    P --> G["Server API Boundary<br/>(apiGuard · Zod · Gemini 3.5 Flash Lite)"]
    G --> V["Evidence Trace Verifier<br/>(Line Exists · Owner/Deadline Support)"]
    V --> R["Human Review Workspace<br/>(Confirm · Edit · Reject · Snapshot)"]
    R --> E["Approved-Only 9-Section Report<br/>(Outdated Lock · A4 PDF · Markdown · JSON)"]
    E -. "Ground Truth Benchmark" .-> EV["Evaluation Harness<br/>(Precision · Recall · F1 · N/A)"]
```

---

## Slide 5 — Unique Features & Evaluation

### Differentiators Built & Verified
- **Evidence Trace Navigation:** Click `[L004]` to jump straight to the highlighted, timestamped transcript turn (`Return to item` restores focus).
- **Missing Owner & Deadline Preservation:** Never invents owners or dates; flags `"Needs owner"` and `"Needs deadline"` explicitly.
- **Confirmed-Task Accountability Coverage:** Transparently computes `Complete Confirmed / Total Confirmed × 100` (`N/A` if 0 confirmed tasks) — never confused with AI extraction accuracy.
- **Smart Follow-Ups, Email Draft & Revision Detection:** Auto-drafts clarification questions grouped by missing field, confirmed-only follow-up emails, and highlights conflicting deadlines (`Original` vs. `Revised`).

### Genuine Evaluation Status (`eval/` & `/evaluation`)
- **Dataset Prepared:** `6` synthetic evaluation transcripts (`2` Dev: `meeting-01`–`02`; `4` Held-Out: `meeting-03`–`06`) + [annotations.template.csv](eval/annotations/annotations.template.csv).
- **Current Measured Run Status:** **`EVALUATION_PENDING`** (`0 / 6` human-completed annotations submitted). In strict adherence to our zero-fabrication policy, MeetTrace AI displays **Pending** / **N/A** until human reviewers complete ground-truth labels rather than inventing benchmark scores.
- **Verified Scoring Code Fixture (`tests/stage8Evaluation.test.ts`):** Scoring math verified (`TP=3, FP=1, FN=2` → `Precision=75%`, `Recall=60%`, `F1=66.7%`, plus 1-to-1 duplicate prevention and `wrong field = FP + FN`).

![MeetTrace AI Precision & Recall Evaluation Dashboard](docs/screenshots/evaluation-dashboard.png)

---

## Slide 6 — Impact, Practical Scope & Future Roadmap

### Implemented Today vs. Future Possibilities

| Enterprise Impact (Available Now) | Implemented Safeguards | Future Scalability Roadmap (Planned Next) |
| --- | --- | --- |
| **Faster Post-Meeting Verification** via split-screen `[L###]` evidence trace | Server-only API keys, `MEETTRACE_ACCESS_TOKEN` gate, rate limits | **Cloud Auth & Team RBAC** (SSO / Google Workspace / Slack login) |
| **Clear Team Accountability** via confirmed-only reports & Accountability Score | Explicit `Reviewer-supplied` provenance vs. spoken facts | **Encrypted Cloud Database** (shared PostgreSQL workspaces & audit trails) |
| **Bilingual & Audio Readiness** via Telugu-English support & 3 MB audio workflow | Ephemeral in-memory audio handling + consent gate | **Long-Recording Chunking / Direct Object Storage** (`> 3 MB` meetings via GCS/S3) |
| **Audit-Safe Exports** via A4 PDF, 9-section Markdown & JSON archives | Outdated report lock requiring regeneration after edits | **Optional Approved Calendar / Issue Sync** (Jira, Linear, Google Tasks after confirmation) |

### Conclusion
**MeetTrace AI** bridges the trust gap in workplace AI: AI extracts and cites, deterministic checks verify every reference, and humans stay accountable before anything ships.
