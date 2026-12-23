# ARCHITECTURE.md — MeetTrace AI

## 1. System Overview

**MeetTrace AI** is an evidence-first meeting intelligence application built on Next.js App Router. Every extracted claim—decision, action item, unresolved discussion, or summary point—must trace back to deterministic transcript segment identifiers (`S1`, `S2`, ...) or be explicitly tagged as an **AI Interpretation / Suggestion**. Missing owners and missing deadlines are surfaced as explicit accountability gaps rather than guessed.

### Core Architectural Principles
1. **Server-Side AI Boundary:** All Google Gemini API calls happen exclusively inside Next.js Route Handlers (`src/app/api/*`). `GEMINI_API_KEY` is never exposed to client bundles.
2. **Deterministic Grounding & Post-Validation:** Before reaching the UI, Gemini outputs pass through Zod schema validation and deterministic grounding checks (verifying cited segment IDs exist and converting placeholder owners/deadlines into explicit `missingOwner` / `missingDeadline` flags).
3. **Human-in-the-Loop Sovereignty:** Users can confirm, edit, or reject extracted items. Regenerating the report recomputes summary narrative and accountability counts around user-confirmed/edited state without overwriting manual edits.
4. **Honest Evaluation:** Evaluation compares live pipeline output against manually annotated ground-truth benchmarks using deterministic Precision, Recall, and F1 scoring—never hardcoded results.

---

## 2. Planned Directory Structure

```text
c:\Users\likhi\Desktop\hackthon\
├── PROJECT.md                     # Permanent requirements & rules
├── PROGRESS.md                    # Stage progress, test log, known issues
├── ARCHITECTURE.md                # System architecture & data contracts
├── package.json
├── tsconfig.json                  # strict: true, noUncheckedIndexedAccess: true
├── next.config.ts
├── vitest.config.ts
├── .env.example                   # GEMINI_API_KEY=
├── src/
│   ├── app/
│   │   ├── layout.tsx             # Root layout, enterprise typography & nav shell
│   │   ├── globals.css            # Tailwind v4/v3 base styles & neutral tokens
│   │   ├── page.tsx               # Primary Workspace (Ingest -> Analyze -> Review)
│   │   ├── evaluate/
│   │   │   └── page.tsx           # Precision/Recall Evaluation Suite
│   │   └── api/
│   │       ├── health/route.ts    # Runtime & API key configuration status check (booleans only)
│   │       ├── ingest/route.ts    # Transcript & UTF-8 .txt ingestion, validation, segmentation (L001+)
│   │       ├── analyze/route.ts   # Transcript -> structured evidence-backed report
│   │       ├── transcribe-and-analyze/route.ts # Audio upload -> transcript segments + report
│   │       ├── regenerate/route.ts # Re-synthesize summary from user-reviewed items
│   │       └── evaluate/route.ts  # Run live pipeline vs benchmark ground truth
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppHeader.tsx      # Top navigation (Workspace, Evaluation, Import/Export)
│   │   │   └── StatusBanner.tsx   # Non-intrusive system/API readiness & error banner
│   │   ├── ingest/
│   │   │   ├── TranscriptInputPanel.tsx # Paste text, load sample, or upload .txt/.vtt/.srt/.json
│   │   │   └── AudioRecorderUpload.tsx  # Upload recording or record via MediaRecorder
│   │   ├── report/
│   │   │   ├── MeetingReportView.tsx    # Structured summary, metrics, regeneration bar
│   │   │   ├── SectionSummaryCard.tsx   # Executive summary sections with [S#] citations
│   │   │   ├── DecisionList.tsx         # Explicit decisions + confirm/edit/reject controls
│   │   │   ├── ActionItemTable.tsx      # Tasks, owners, deadlines, missing-field flags
│   │   │   ├── UnresolvedList.tsx       # Open questions & stalled topics
│   │   │   ├── InterpretationList.tsx   # Distinct AI interpretations & suggestions
│   │   │   └── EvidenceCitationChip.tsx # Clickable [S#] badge triggering transcript scroll
│   │   ├── transcript/
│   │   │   └── TranscriptEvidencePane.tsx # Speaker-labeled segments with active highlight
│   │   └── evaluation/
│   │       ├── EvaluationRunner.tsx     # Select benchmark transcript & run live evaluation
│   │       ├── MetricsOverview.tsx      # Precision / Recall / F1 table + Recharts bar chart
│   │       └── ItemComparisonView.tsx   # TP / FP / FN ground-truth vs predicted inspection
│   ├── lib/
│   │   ├── schemas/
│   │   │   ├── meeting.ts         # Zod schemas for TranscriptSegment, Report, Items, ReviewState
│   │   │   └── evaluation.ts      # Zod schemas for GroundTruthDataset & EvaluationResult
│   │   ├── transcript/
│   │   │   ├── parser.ts          # Plain text, speaker: text, [mm:ss] timestamp, VTT/SRT parser
│   │   │   └── parser.test.ts     # Unit tests for speaker retention & segment IDs
│   │   ├── ai/
│   │   │   ├── geminiClient.ts    # Server-only Google Gemini client & model configuration
│   │   │   ├── prompts.ts         # Grounded extraction & regeneration prompt builders
│   │   │   ├── postprocess.ts     # Reference verification & anti-hallucination guardrails
│   │   │   └── postprocess.test.ts
│   │   ├── report/
│   │   │   ├── summarize.ts       # Deterministic accountability stats & markdown exporter
│   │   │   └── storage.ts         # Local/session storage + Zod-validated JSON import/export
│   │   └── evaluation/
│   │       ├── benchmarks.ts      # Manually annotated sample transcripts & ground truth
│   │       ├── matcher.ts         # Precision, Recall, F1 computation & item matching
│   │       └── matcher.test.ts
```

---

## 3. Data Model & Contracts (Zod-First)

Every core entity is validated via Zod schemas in `src/lib/schemas/`:

### 3.1 Transcript & Evidence References
- `TranscriptSegment` (`ParsedTranscriptSegment`):
  - `id`: string (`"L001"`, `"L002"`, ...) — deterministic sequential evidence ID assigned during ingestion
  - `speaker`: string | null — retained verbatim if explicitly present (never invented); Unicode/multi-script safe
  - `timestamp`: string | null — retained if available (e.g., `"00:01:20"`)
  - `text`: string — normalized utterance text (multi-line speaker turns merged into a single addressable segment)
  - `originalLine`: number — 1-based line number of turn start in normalized source input
- **Hackathon Ingestion Limits (`src/lib/validation/transcript.ts`):**
  - Maximum `20,000` normalized characters
  - Maximum `300` non-empty lines
  - UTF-8 `.txt` upload validation rejecting unsupported extensions, empty files, non-UTF-8 bytes, and binary/control characters (enforced on both frontend and `/api/ingest` + `/api/analyze`)
- `EvidenceRef`:
  - `segmentId`: string (must exist in `segments`)
  - `quote`: string — concise supporting excerpt from that segment

### 3.2 Extracted Report Items
Every extractable item carries:
- `id`: string
- `reviewStatus`: `"pending" | "confirmed" | "edited" | "rejected"`
- `evidence`: `EvidenceRef[]` (required and non-empty for explicit facts; optional/contextual for AI suggestions)

Item types:
1. `ExplicitDecision`:
   - `kind`: `"explicit_decision"`
   - `statement`: string
   - `madeBy`: string | null
   - `evidence`: `EvidenceRef[]` (minimum 1 verified transcript reference)
2. `ActionItem`:
   - `task`: string
   - `owner`: string | null
   - `deadline`: string | null
   - `missingOwner`: boolean (true iff `owner === null`)
   - `missingDeadline`: boolean (true iff `deadline === null`)
   - `priority`: `"high" | "medium" | "low" | null`
   - `evidence`: `EvidenceRef[]`
3. `UnresolvedDiscussion`:
   - `topic`: string
   - `reason`: string
   - `participants`: string[]
   - `evidence`: `EvidenceRef[]`
4. `AiInterpretationOrSuggestion`:
   - `kind`: `"ai_interpretation" | "ai_suggestion"`
   - `title`: string
   - `rationale`: string
   - `relatedSegmentIds`: string[]
   - Explicitly rendered in a visually distinct section from `ExplicitDecision` so users never confuse AI inference with agreed meeting decisions.

### 3.3 Structured Summary & Report Document
- `SummarySection`:
  - `heading`: string
  - `bullets`: `{ text: string; segmentIds: string[] }[]`
- `MeetingReport`:
  - `id`: string
  - `title`: string
  - `createdAt`: string (ISO)
  - `updatedAt`: string (ISO)
  - `sourceType`: `"transcript" | "audio"`
  - `segments`: `TranscriptSegment[]`
  - `summarySections`: `SummarySection[]`
  - `decisions`: `ExplicitDecision[]`
  - `actionItems`: `ActionItem[]`
  - `unresolvedDiscussions`: `UnresolvedDiscussion[]`
  - `interpretationsAndSuggestions`: `AiInterpretationOrSuggestion[]`
  - `generationMeta`: `{ model: string; regeneratedCount: number; lastRegeneratedAt: string | null }`

---

## 4. AI Pipeline & Anti-Hallucination Guardrails

```text
[User Input: Text / VTT / SRT / Audio]
        │
        ▼
[1. Ingestion & Normalization]
   ├─ Text/Captions -> Deterministic parser (`src/lib/transcript/parser.ts`)
   │                   retaining speaker labels & timestamps -> TranscriptSegment[]
   └─ Audio File    -> `/api/transcribe-and-analyze` sends audio + diarization prompt
                       to Gemini -> speaker-labeled TranscriptSegment[]
        │
        ▼
[2. Structured Extraction (`/api/analyze`)]
   ├─ Prompt supplies numbered segments: `[S1] (00:00:12) Maya: ...`
   ├─ Gemini returns strict JSON matching ExtractionResponseSchema
   └─ Zod validates structure
        │
        ▼
[3. Deterministic Post-Processing (`src/lib/ai/postprocess.ts`)]
   ├─ Strip/nullify placeholder owners/deadlines ("TBD", "Unknown", "Unassigned", "N/A", "Soon")
   ├─ Set `missingOwner = (owner === null)` and `missingDeadline = (deadline === null)`
   ├─ Filter/flag any `segmentId` not present in source `segments`
   └─ Guarantee Explicit Decisions require >= 1 grounded `EvidenceRef`;
      ungrounded claims are downgraded or rejected
        │
        ▼
[4. Report Workspace & Review]
   ├─ User confirms / edits / rejects items & assigns missing owners/deadlines
   ├─ State persists to session/local storage & JSON export
   └─ "Regenerate Report" (`/api/regenerate`) sends confirmed + edited items
      (excluding rejected items) to regenerate coherent executive summary sections
      while preserving exact user-reviewed decisions & tasks
```

---

## 5. Evaluation Architecture (Mandatory Requirement #7)

To verify extraction quality objectively without fabricating metrics:
1. **Benchmark Dataset (`src/lib/evaluation/benchmarks.ts`):**
   - 3+ realistic, manually annotated sample meeting transcripts (e.g., Sprint Planning, Architecture/Security Review, Client Escalation Sync) with explicit ground-truth lists for `decisions`, `actionItems`, `owners`, and `deadlines` plus expected segment references.
   - Transcripts are passed through the exact same `/api/analyze` Gemini pipeline as user inputs—never shortcutted or hardcoded.
2. **Matching & Scoring (`src/lib/evaluation/matcher.ts`):**
   - Normalizes text and matches predicted items against ground truth using configurable token-overlap / Jaccard + key-phrase similarity with 1-to-1 optimal greedy/bipartite pairing so a single prediction cannot inflate TP counts.
   - Computes per-category and overall:
     - `True Positives (TP)`, `False Positives (FP)`, `False Negatives (FN)`
     - `Precision = TP / (TP + FP)` (0 if `TP + FP === 0`)
     - `Recall = TP / (TP + FN)` (0 if `TP + FN === 0`)
     - `F1 = 2 * P * R / (P + R)`
   - Separately scores **Owner Accuracy** and **Deadline Accuracy** on matched action items, plus **Missing-Field Flagging Accuracy** (verifying unmentioned owners/deadlines are flagged rather than hallucinated).
3. **Evaluation UI (`/evaluate`):**
   - Displays live run results with Recharts precision/recall comparison charts and an inspectable TP / FP / FN breakdown table.

---

## 6. Component & UI Architecture

### Layout Hierarchy
- **Top Navigation Bar (`AppHeader`):**
  - Left: `MeetTrace AI` wordmark + tagline subtly integrated; workspace/report title.
  - Center/Right: Tab switcher (`Report Workspace` | `Precision & Recall Evaluation`), `Import JSON`, `Export JSON`, `Export Markdown`, `New Session`.
- **Workspace View (`/`):**
  - **Pre-Analysis / Ingestion State:** Clean single-column workspace with tab toggle (`Paste / Upload Transcript` | `Record / Upload Audio`), sample transcript quick-loaders (for testing), and clear privacy/processing status.
  - **Active Report State (Desktop 60/40 Split Pane, Mobile Tabbed):**
    - **Left Pane (`MeetingReportView`):**
      - Accountability Overview strip (real computed counts: Decisions, Action Items, Missing Owners, Missing Deadlines, Confirmed/Pending/Rejected).
      - Regeneration bar (appears when items have been edited/confirmed/rejected, allowing summary regeneration).
      - Tabbed or stacked clean sections:
        1. **Structured Summary** (sections with clickable `[S#]` evidence pills)
        2. **Explicit Decisions** (evidence-backed, confirm/edit/reject)
        3. **Action Items** (owner, deadline, amber/crimson missing-field badges, confirm/edit/reject)
        4. **Unresolved Discussions** (open topics & participants, confirm/edit/reject)
        5. **AI Interpretations & Suggestions** (visually separated section with slate/outline indicator clarifying AI-generated nature, confirm/edit/reject)
    - **Right Pane (`TranscriptEvidencePane`):**
      - Searchable, speaker-colored (muted accessible neutrals/accents) transcript turns with `[S#]` badges and timestamps.
      - Clicking any `[S#]` pill in the report smoothly scrolls to and highlights the target segment.

---

## 7. Security, Reliability & Deployment Considerations

- **API Key Protection:** `GEMINI_API_KEY` read only via `process.env.GEMINI_API_KEY` inside server routes. If missing, `/api/health` and analysis routes return structured `503` JSON errors with actionable setup instructions (never crashing silently).
- **Input Bounds:** Enforce transcript size and audio file size limits (aligned with Vercel serverless request body limits and Gemini inline/file limits) with clear UI validation before upload.
- **Persistence & Portability:** Automatic persistence to browser storage (`sessionStorage`/`localStorage` with safe quota handling) plus lossless JSON export/import validated by `MeetingReportSchema`.
- **Vercel Compatibility:** Stateless Next.js App Router API routes, no local filesystem writes in production routes, explicit Node.js runtime where required by SDK/multipart parsing.
