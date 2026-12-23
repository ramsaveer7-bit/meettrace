# PROJECT.md — MeetTrace AI

## 1. Project Identity

- **Project Name:** MeetTrace AI
- **Tagline:** Every decision backed by evidence. Every task accounted for.
- **Problem Statement:** Intelligent Meeting Conversation Analyzer and Action-Item Extraction.
- **Context:** 24-hour Hackathon Production Build.

---

## 2. Objective

Build a fully functional, AI-powered enterprise web application that accepts meeting transcripts or recordings and converts them into structured, evidence-backed meeting reports.

The application must accurately identify:
- **Decisions** (explicitly agreed outcomes backed by transcript evidence)
- **Action Items / Tasks**
- **Responsible Owners**
- **Deadlines**
- **Unresolved Discussions**
- **AI Interpretations & Suggestions** (clearly separated from explicit facts)

---

## 3. Mandatory Requirements

All seven mandatory requirements are non-negotiable and define project completion:

1. **Transcript & Recording Ingestion with Speaker Retention**
   - Accept meeting transcripts (pasted text or uploaded `.txt`, `.vtt`, `.srt`, `.json` files) and audio/video recordings (uploaded audio files or browser-recorded audio).
   - Retain speaker labels and timestamps whenever available, and preserve segmented transcript structure (`S1`, `S2`, ...) for citation traceability.

2. **Extraction of Core Accountability Artifacts**
   - Identify decisions, tasks (action items), responsible owners, and deadlines from the conversation.
   - Also capture unresolved discussions and follow-up suggestions.

3. **Explicit Decisions vs. AI Interpretations & Suggestions**
   - Strictly separate **Explicit Decisions** (directly stated and agreed upon in the transcript, backed by verbatim quotes and segment IDs) from **AI-Generated Interpretations & Suggestions** (inferred implications, recommended next steps, or risk observations).

4. **Strict Anti-Hallucination Flagging for Missing Metadata**
   - Flag missing owners (`owner = null`, `missingOwner = true`) and missing deadlines (`deadline = null`, `missingDeadline = true`) explicitly in the UI and data model.
   - Never invent, guess, or silently fill in missing owners or deadlines.

5. **Evidence-Backed Structured Summaries**
   - Generate structured meeting summaries where summary points, decisions, tasks, and unresolved items link directly to relevant transcript sections/segments (`[S#]`).
   - Clicking a reference highlights and scrolls to the exact supporting transcript turn(s).

6. **Human-in-the-Loop Review & Report Regeneration**
   - Allow users to **confirm**, **edit**, or **reject** any extracted item (decision, action item, unresolved discussion, suggestion), including assigning/updating owners and deadlines.
   - Allow users to **regenerate the report** reflecting their confirmed/edited/rejected decisions without losing manual edits.

7. **Precision & Recall Evaluation Against Annotated Benchmarks**
   - Provide an evaluation harness and UI that runs the live extraction pipeline against manually annotated sample transcripts and computes real **Precision**, **Recall**, and **F1** metrics (plus True Positives, False Positives, False Negatives).
   - Never hardcode extraction results for sample transcripts or fabricate metrics.

---

## 4. Technology Stack

- **Framework:** Next.js (App Router)
- **Language:** TypeScript (`strict: true`)
- **Styling:** Tailwind CSS
- **Motion:** Framer Motion (purposeful, restrained transitions only)
- **Icons:** Lucide React
- **Backend:** Next.js API Routes (Server-side only for AI calls)
- **AI Provider:** Google Gemini API (official Google Gen AI SDK)
- **Validation:** Zod (runtime schema validation across API, storage, import/export, and AI outputs)
- **Charts:** Recharts (for real evaluation precision/recall visualization)
- **Testing:** Vitest
- **Persistence:** Browser local/session storage + JSON import/export
- **Deployment Target:** Vercel

---

## 5. Engineering Rules

1. Work directly inside the current workspace (`c:\Users\likhi\Desktop\hackthon`).
2. Implement actual working functionality—no mock/stub production pipelines.
3. Never create fake AI responses for production.
4. Never display fabricated performance metrics.
5. Never expose API keys (`GEMINI_API_KEY`) in frontend code or `NEXT_PUBLIC_*` env vars.
6. Never hardcode answers for sample transcripts.
7. Never remove existing working functionality without a valid technical reason.
8. Use reusable, modular components.
9. Maintain clean folder architecture.
10. Handle errors gracefully (missing API keys, malformed transcripts, oversized uploads, API failures, rate limits).
11. Ensure responsive layouts across desktop, tablet, and mobile.
12. Prioritize the seven mandatory requirements.
13. Verify package compatibility before installation.
14. Use current supported APIs and packages.
15. Avoid unnecessary dependencies.
16. Do not publish or push code without authorization.
17. Do not introduce paid services without approval.

---

## 6. Design Direction & Anti-Patterns

MeetTrace AI must look like a clean, sophisticated, human-designed enterprise productivity application (comparable in restraint and clarity to Linear, Notion, or legal/audit review tooling).

### Visual Principles
- Neutral high-craft light surface hierarchy (warm/cool slate paper surfaces, crisp `1px` hairline borders, high-contrast ink typography).
- Tabular typography and clear metadata badges for accountability (`Explicit Decision`, `AI Interpretation`, `Suggestion`, `Missing Owner`, `Missing Deadline`, `Confirmed`, `Edited`, `Rejected`).
- Split-pane evidence verification UX: structured report side-by-side with traceable transcript segments.
- Purposeful micro-interactions only (e.g., smooth panel/accordion transitions or highlight focus).

### Strictly Avoid
- Purple AI gradients
- Neon blue glowing backgrounds
- Excessive glassmorphism
- Floating AI robot illustrations
- Excessive rounded cards
- Unnecessary animations
- Fake statistics
- Decorative elements without purpose
- Generic AI dashboard templates

---

## 7. Stage Execution Protocol

During every future stage:
1. Read `PROJECT.md` and `PROGRESS.md`.
2. Inspect existing implementation.
3. Implement only the requested stage.
4. Run relevant checks (`vitest`, `tsc`, build/lint as applicable).
5. Fix errors.
6. Update `PROGRESS.md`.
7. Explain what was implemented.
8. Explain how the user can test it.
9. Stop and wait for the next stage.
