# MeetTrace AI — Judge Questions & Technical Answers

> All answers below reflect the exact verified implementation in this codebase (`src/` and `eval/`).

---

### 1. How is this different from a regular AI summarizer?
Standard AI summarizers output fluent prose that blends brainstormed ideas with settled commitments and guesses missing details. **MeetTrace AI** enforces:
1. Strict schema separation between **Explicit Decisions**, **Action Items**, **Open Questions**, and **Non-Binding Suggestions** (`RawExtractedItemSchema`).
2. Mandatory verifiable line citations (`[L001]`, `[L002]`, ...) linking every finding back to original transcript segments in split-screen UI (`TranscriptEvidencePane.tsx`).
3. Explicit null flagging (`"Needs owner"` / `"Needs deadline"`) whenever information was not spoken.
4. Human-in-the-loop confirmation (`ReviewItemDrawer.tsx`), frozen original AI snapshots (`originalAiSnapshot`), and an **Outdated Report Lock** (`isReportOutdated`) that prevents exporting reports until regenerated from confirmed findings only.

---

### 2. How do you reduce hallucinations?
Through defense-in-depth across three layers:
1. **Prompt & Input Isolation (`src/lib/ai/prompts.ts`):** Wraps untrusted transcript lines inside `<TRANSCRIPT_DATA>` with an 18-rule system instruction prohibiting invented decisions, owners, deadlines, or quotes, and instructing Gemini to return `NO_SPEECH` on silent audio.
2. **Schema & Deterministic Post-Validation (`src/lib/ai/evidenceVerifier.ts`, `src/lib/ai/postprocess.ts`):**
   - Rejects any AI item whose `evidenceLineIds` do not exist in the parsed transcript.
   - Replaces AI-returned quotes with verbatim substrings pulled directly from `segments`.
   - Clears `owner` if `ownerLineId` is outside cited evidence or if the owner is neither named in cited text nor the speaker of a first-person commitment.
   - Clears `deadline` if its wording cannot be verified against the cited transcript lines.
3. **Human Verification Gate (`src/components/reports/ReviewItemDrawer.tsx`):** Every AI finding starts as `Pending review`, any human edit resets status to pending re-confirmation, and reviewer-supplied metadata is explicitly labeled `Reviewer-supplied · not spoken in meeting`.

---

### 3. How do you identify task owners?
During extraction, our system instruction only assigns `owner` when a speaker makes an explicit first-person commitment (`"I will..."` → labeled speaker) or explicitly delegates (`"Priya will check..."`). Then `validateOwnerSupport` in `src/lib/ai/evidenceVerifier.ts` deterministically verifies:
1. `ownerLineId` is included inside the finding's verified `evidenceLineIds`.
2. Either the named owner appears inside the cited transcript text OR matches the segment's labeled `speaker` in a first-person commitment (`I'll`, `I will`, `I can`, `I'm going to`).
If either check fails (or no speaker label exists, e.g., `"Anil: We need to complete the landing page."` or unlabeled Meeting 6), `owner` is forced to `null` and `missingOwner = true` (`"Needs owner"`).

---

### 4. How do you process missing deadlines?
When no explicit date or timeframe appears in the cited transcript lines, `deadline` remains `null` and `missingDeadline = true`. `validateDeadlineSupport` in `evidenceVerifier.ts` also strips any deadline whose normalized tokens are absent from the cited evidence text. In the UI, missing deadlines surface in:
- Amber `Needs deadline` badges and the dedicated **Missing Information** section/filters (`AnalysisWorkspaceView.tsx`).
- **Smart Follow-Up Generator** (`accountability.ts`), which drafts `"When should <task> be completed?"` tied to the source `[segmentId]`.
- **Accountability Score**, counting incomplete tasks transparently against total confirmed actions.
When a human adds a deadline via the Edit drawer, `reviewerSuppliedFields` records `"deadline"` so reports display `(Reviewer-supplied · not spoken in meeting)`.

---

### 5. How do you detect suggestions?
Our extraction schema distinguishes `kind: "decision"` (settled, agreed outcomes like `[L002, L003] Agreed. We will keep the current provider.`) from `kind: "suggestion"` (tentative ideas like `[L001] Maybe we should switch to Stripe.`). In the UI and printable report (`reports/page.tsx`, `export.ts`), suggestions are rendered in a separate neutral **Non-Binding Suggestions** section—never grouped under Confirmed Decisions unless a human reviewer explicitly reclassifies them in `ReviewItemDrawer` (while preserving `originalAiExtraction.category === "suggestion"`).

---

### 6. How do you calculate precision and recall?
In `src/lib/evaluation/matcher.ts`:
- Ground-truth annotations (`eval/annotations/human-annotations.csv` or UI builder) are matched **one-to-one** per meeting and category, requiring both **overlapping supporting line IDs** and semantic text similarity (`>= 0.45` token Jaccard/overlap blend) or human semantic acceptance. Duplicate predictions cannot collect multiple True Positives.
- **Metrics:**
  - `Precision = TP / (TP + FP)`
  - `Recall = TP / (TP + FN)`
  - `F1 = 2TP / (2TP + FP + FN)`
  - Any undefined metric (`0/0`) evaluates to `null` and renders as `"N/A"`.
- **6 Tracked Dimensions:** Decisions, Action Items, Suggestions, Open Questions, **Owners**, and **Deadlines** (scored on matched action tasks, where a wrong owner/deadline counts as both `1 FP` and `1 FN`).
- Currently live benchmark scores remain **Evaluation Pending** until human team members complete annotations for Meetings 1–6; scoring math is unit-tested (`TP=3, FP=1, FN=2` → `P=75%, R=60%, F1=66.7%`).

---

### 7. How do you protect meeting privacy?
- **Zero Client Secrets:** `GEMINI_API_KEY` and `MEETTRACE_ACCESS_TOKEN` are strictly server-side; `.next/static` bundle scans confirm `0` exposed keys and `0` `NEXT_PUBLIC_` secrets.
- **No Persistent Server Storage:** Transcripts and uploaded audio (`POST /api/transcribe`) live only in ephemeral request memory during inference and are never written to a database or logged (`0` `console.log` calls in `src/`).
- **Consent & Opt-In Browser Storage:** Explicit disclosures before AI transcript analysis and mandatory consent checkbox before transmitting audio (`consent === "true"` required server-side). Browser history is opt-in, deletable with confirmation, and JSON downloads warn users that exported files contain sensitive meeting text.
- **Hosted Endpoint Guard (`apiGuard.ts`):** Hosted Vercel deployments fail closed (`403 PUBLIC_AI_RESTRICTED`) unless `MEETTRACE_ACCESS_TOKEN` is configured, paired with per-IP sliding-window rate limits (`429`).

---

### 8. How does your system handle large meetings?
For this 24-hour hackathon release, inputs are deterministically bounded to **`20,000` normalized characters** and **`300` non-empty lines** (`128 KB` JSON payload bound on `/api/analyze`), and audio uploads are capped at **`3 MB`** (`<= 4.5 MB` Vercel serverless payload limit) with clear inline validation messages when exceeded (`HTTP 413`). Because preprocessing segments every turn with stable IDs (`L001`+) cleanly, production scaling beyond this bound works cleanly via overlapping window chunking with cross-chunk deduplication (as designed in `src/lib/ai/postprocess.ts`).

---

### 9. What happens when the AI makes a mistake?
MeetTrace AI never locks the user into raw AI output:
1. Reviewers can **Edit** any item description, owner, deadline, evidence line IDs, reviewer notes, or **reclassify** its category (e.g., promoting a misclassified Suggestion into an Explicit Decision).
2. Editing automatically resets `reviewStatus` to `"pending"` so it requires explicit re-confirmation before appearing in final reports.
3. Wrong findings can be **Rejected** (excluded from reports and email drafts) with one-click **Undo**, or reverted via **Restore Original AI** (`originalAiExtraction`).
4. Missed items can be added manually with **`Human-added`** provenance, and changing confirmed items triggers the **Outdated Report Lock** until **Regenerate Report** updates the deliverable.

---

### 10. How can this product scale?
The modular architecture cleanly separates UI views, pure business logic (`src/lib/`), validation (`zod`), and provider abstractions (`MeetingExtractionProvider`, `AudioTranscriptionProvider`):
- Swap `GeminiExtractionProvider` for batch/long-context chunking or queued background workers cleanly via the provider interface.
- Swap local browser storage (`src/lib/storage/sessionState.ts`) with encrypted PostgreSQL/Prisma storage and team authentication (SSO/RBAC) without touching extraction, Evidence Trace, or report logic.
- Scale long meeting recordings (`> 3 MB`) by uploading directly to signed cloud object storage (S3/GCS/Vercel Blob) and passing signed URIs/File API handles server-side.

---

### 11. What are the current limitations?
- Deliberate hackathon limits: `20,000` chars / `300` lines per transcript and `3 MB` max audio upload (MP3, WAV, M4A only).
- Storage is browser-local (`localStorage` / `sessionStorage`) plus portable JSON files rather than multi-user cloud workspaces.
- Live benchmark evaluation metrics remain `Evaluation Pending` until a human annotator fills `eval/annotations/human-annotations.csv` or the `/evaluation` UI.
- Upstream Google Gemini availability can exhibit transient `503` spikes under load (mitigated with automatic `500ms` retry and the offline `public/demo/product-launch-analyzed-demo.json` archive).

---

### 12. What is your future development plan?
1. Complete full human ground-truth annotations across Meetings 1–6 to publish verified Dev and Held-Out F1 benchmarks.
2. Add direct-to-cloud object storage uploads + chunked diarization for 60+ minute recordings.
3. Add SSO authentication, shared encrypted team workspaces, and cross-meeting search dashboards.
4. Add optional human-confirmed exports directly into Jira, Linear, Asana, and Google Calendar (`Confirm → Sync` rather than auto-writing unreviewed tasks).
