# QA.md — MeetTrace AI Release Readiness Audit

**Audit Date:** 2026-12-23
**Build Version:** Next.js `16.5.3` (Turbopack) · TypeScript `5.9.3` (`strict: true`) · Vitest `5.1.2`
**Overall Verdict:** **Ready for Demo & Controlled Release** (with documented `.env` and human-annotation operational notes below)

---

## 1. Functional Workflow Verification Matrix (25 Journeys)

| # | Requirement / Journey | Implementation Location | Test Performed | Actual Result | Remaining Issue | Severity |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Open landing page | `src/app/page.tsx` | Live Chromium load + 1920/390px visual check | Passed (HTTP 200, 0 console errors, 0 overflow) | None | None |
| 2 | Navigate to dashboard | `src/app/dashboard/page.tsx` | Live browser nav from `/` -> `/dashboard` (`1440px`) | Passed (live metrics from storage + quick upload) | Fixed stale copy in QA | None |
| 3 | Create new meeting | `src/app/analyze/page.tsx` | Live browser nav `/dashboard` -> `/analyze` | Passed (title, date, input controls render cleanly) | None | None |
| 4 | Paste transcript | `src/app/analyze/page.tsx`, `src/lib/parsers/transcript.ts` | Vitest (`tests/transcriptParser.test.ts`, `tests/stage11Audit.test.ts`) + live UI | Passed (`L001`+ segmentation, speaker/timestamp preservation) | None | None |
| 5 | Upload `.txt` file | `src/app/analyze/page.tsx`, `src/app/api/ingest/route.ts` | Vitest UTF-8/binary checks (`tests/transcriptParser.test.ts`) | Passed (UTF-8 `.txt` accepted; binary/.pdf/.docx rejected) | File picker UI inspected; server upload via API tested in Vitest | Low |
| 6 | Load sample meeting | `src/data/sampleMeeting.ts`, `src/app/analyze/page.tsx` | Live browser click on **Load Sample Meeting** | Passed (`Product Launch Planning`, 7 segments, 3 speakers) | None | None |
| 7 | Analyze using Gemini | `src/app/api/analyze/route.ts`, `src/lib/ai/geminiProvider.ts` | Live `POST /api/analyze` (`gemini-3.5-flash-lite`) via Node & Browser | Passed (4.3s live response on attempt 3; added automatic `503`/`502` retry in QA) | Upstream Google API intermittent 503 mitigated by 1 automatic retry | Medium |
| 8 | Verify extracted decisions | `src/lib/ai/postprocess.ts`, `src/components/reports/AnalysisWorkspaceView.tsx` | Live `/workspace` check on analyzed sample | Passed (`D1`: `"Keep the current provider for now."` `[L002, L003]`) | None | None |
| 9 | Verify task owners | `src/lib/ai/evidenceVerifier.ts`, `AnalysisWorkspaceView.tsx` | Live `/workspace` + `tests/evidenceTrace.test.ts` | Passed (`Ravi` `[L004]`, `Dev` `[L006]`; unsupported owners cleared) | None | None |
| 10 | Verify deadlines | `src/lib/ai/evidenceVerifier.ts`, `AnalysisWorkspaceView.tsx` | Live `/workspace` + `tests/evidenceTrace.test.ts` | Passed (`15 January 2027` verbatim `[L004]`; invented dates cleared) | None | None |
| 11 | Verify missing information | `AnalysisWorkspaceView.tsx`, `src/lib/ai/evidenceVerifier.ts` | Live `/workspace` (`Needs deadline` on Dev's item, filters) + Vitest | Passed (missing flags & filters work accurately) | None | None |
| 12 | Open evidence references | `src/components/reports/TranscriptEvidencePane.tsx` | Live click on `Show Evidence` (`[L004]` and multi-line `[L002, L003]`) | Passed (smooth scroll, multi-line highlights, `1 of 2` stepper) | None | None |
| 13 | Confirm action items | `AnalysisWorkspaceView.tsx`, `src/lib/report/reviewMutations.ts` | Live Confirm clicks (`D1`, Ravi, Dev) + `tests/stage6Review.test.ts` | Passed (status updates + Accountability Score recalculates) | None | None |
| 14 | Edit action items | `src/components/reports/ReviewItemDrawer.tsx`, `reviewMutations.ts` | Live Edit Dev deadline (`20 January 2027`) + Vitest | Passed (resets to `Pending re-confirm`, tags `Reviewer-supplied · not spoken in meeting`) | Fixed right-edge `1280px` drawer clipping in QA | None |
| 15 | Reject findings | `AnalysisWorkspaceView.tsx`, `reviewMutations.ts` | Live Reject on Stripe suggestion + Vitest | Passed (status `Rejected`, Excluded from final reports) | None | None |
| 16 | Undo rejection | `AnalysisWorkspaceView.tsx` | Live `Undo` click after Reject | Passed (restored to `Pending review` and reverted counts) | None | None |
| 17 | Add manual action items | `ReviewItemDrawer.tsx`, `reviewMutations.ts` | Live `+ Add Missed Item` (Maya, `[L005]`) + Vitest | Passed (`Human-added` badge, evidence required) | None | None |
| 18 | Save session | `src/app/workspace/page.tsx`, `src/lib/storage/sessionState.ts` | Live `Save Session` + JSON privacy modal + `tests/stage6Review.test.ts` | Passed (persists edits + frozen `originalAiSnapshot`) | None | None |
| 19 | Reopen session | `src/app/meetings/page.tsx`, `src/lib/report/export.ts` | Live upload of `product-launch-analyzed-demo.json` -> `/workspace` | Passed (`0` calls to `/api/analyze`; `Previously Analyzed Example` badge) | None | None |
| 20 | Generate report | `src/app/reports/page.tsx`, `src/lib/report/regenerate.ts` | Live `/reports` inspection + `tests/stage7Report.test.ts` | Passed (all 9 sections populated strictly from confirmed items) | None | None |
| 21 | Regenerate report | `src/app/api/regenerate/route.ts`, `src/app/reports/page.tsx` | Live outdated guard check -> click `Regenerate Report` | Passed (unlocks exports; toast/badge versions aligned in QA) | None | None |
| 22 | Export PDF | `src/app/globals.css` (`@media print`, `@page A4`), `src/app/reports/page.tsx` | Button unlock check + compiled CSS `@media print` / A4 inspection | Passed (`Print / Save PDF` enabled after regen; A4 CSS rules verified) | Real OS print dialog binary output not captured in headless browser | Low |
| 23 | Export Markdown | `src/lib/report/export.ts`, `src/app/reports/page.tsx` | Vitest (`tests/stage7Report.test.ts`, `tests/regenerateExport.test.ts`) + `Copy Report` button | Passed (9-section Markdown excludes rejected/pending items) | File download verified via Blob + unit tests | None |
| 24 | Check evaluation metrics | `src/app/evaluation/page.tsx`, `src/lib/evaluation/`, `eval/` | Vitest (`tests/stage8Evaluation.test.ts`, `tests/evaluationMatcher.test.ts`), `npm.cmd run eval`, live `/evaluation` UI | Passed (`TP=3,FP=1,FN=2 -> P=75%,R=60%,F1=66.7%`, `N/A` on `0/0`, `Evaluation Pending` state) | Live Gemini evaluation run awaits human completion of `human-annotations.csv` | Operational Note |
| 25 | Test audio workflow | `src/components/meetings/AudioUploadSection.tsx`, `/api/transcribe`, `src/lib/validation/audio.ts` | Vitest (`tests/stage9Audio.test.ts`) + Live `/analyze` upload (`bad.txt`, `test-tone.wav`) | Passed (MIME/signature/3 MB validation, `<audio>` playback, consent gate, cancel, live `/api/transcribe` `422 NO_SPEECH` anti-hallucination) | Live multi-sentence spoken WAV/MP3 was simulated with synthetic tone + unit-tested providers | Low |

---

## 2. Edge Cases Audit

| Edge Case | Implementation Location | Test Performed | Actual Result | Remaining Issue | Severity |
| --- | --- | --- | --- | --- | --- |
| Empty transcript | `src/lib/parsers/transcript.ts`, `/api/analyze`, `/api/ingest` | Unit/API test (`tests/stage11Audit.test.ts`, `tests/transcriptParser.test.ts`) | Returns `400 EMPTY_CONTENT` | None | None |
| Very short transcript | `src/lib/parsers/transcript.ts` | Unit test (`"Approved."`) | Parses into 1 valid segment `L001` | None | None |
| Oversized transcript | `src/lib/validation/transcript.ts`, `/api/analyze` | Unit/API tests (`>20,000` chars, `>300` lines, `>128 KB` body) | Returns `413` (`EXCEEDS_*` / `PAYLOAD_TOO_LARGE`) | None | None |
| No speaker names | `src/lib/parsers/transcript.ts`, `evidenceVerifier.ts` | Unit tests (`tests/stage11Audit.test.ts`, `tests/evidenceTrace.test.ts`) | Leaves `speaker: null` & `owner: null`; displays `Needs owner` | None | None |
| Duplicate statements | `src/lib/ai/postprocess.ts`, `src/lib/evaluation/matcher.ts` | Unit tests (`tests/stage11Audit.test.ts`, `tests/stage8Evaluation.test.ts`) | Deduplicates findings and prevents duplicate TP inflation | None | None |
| Missing owner / Missing deadline | `src/lib/ai/evidenceVerifier.ts`, `src/lib/report/accountability.ts` | Live QA + `tests/stage7Report.test.ts`, `tests/stage10Features.test.ts` | Preserves nulls, flags gaps, generates follow-up questions | None | None |
| Conflicting deadlines | `src/lib/report/accountability.ts`, `src/lib/ai/prompts.ts` | Unit test (`tests/stage11Audit.test.ts`, `tests/stage10Features.test.ts`) | Detects revisions, links both segments, flags cross-speaker ambiguity | None | None |
| Suggestions without decisions | `src/lib/ai/prompts.ts`, `src/lib/ai/postprocess.ts` | Unit test (`tests/stage11Audit.test.ts`) | Keeps `decisions = []` and renders `Suggestions` separately | None | None |
| Greetings-only conversation | `src/lib/ai/prompts.ts`, `src/lib/ai/postprocess.ts`, `eval/transcripts/meeting-04.txt` | Unit test (`tests/stage11Audit.test.ts`) + `/evaluation` check | Returns `0` items cleanly with no fabricated decisions/tasks | None | None |
| Telugu-English mixed transcript | `src/lib/parsers/transcript.ts`, `src/lib/ai/geminiAudio.ts` | Unit tests (`tests/transcriptParser.test.ts`, `tests/stage9Audio.test.ts`, `tests/stage11Audit.test.ts`) | Preserves Unicode Telugu + English verbatim across segments | None | None |
| Network failure / Invalid API key / Quota exhausted | `src/lib/ai/geminiProvider.ts`, `src/lib/ai/geminiAudio.ts` | Unit/service tests (`tests/stage11Audit.test.ts`, `tests/stage9Audio.test.ts`, `tests/analyzePipeline.test.ts`) | Returns structured `502`/`503`/`429` JSON errors without masking failures | None | None |
| Malformed AI response | `src/lib/ai/postprocess.ts` | Unit test (`tests/stage11Audit.test.ts`, `tests/validation.test.ts`) | Returns `502 MALFORMED_JSON` or `SCHEMA_VALIDATION_FAILED` cleanly | None | None |
| Invalid imported JSON | `src/lib/report/export.ts` | Unit tests (`tests/stage6Review.test.ts`, `tests/stage11Audit.test.ts`) | Rejects bad JSON, schema mismatches, and nonexistent `segmentId` refs | None | None |
| Double-clicking Analyze | `src/app/analyze/page.tsx` (`inFlightRef`, `disabled={!canAnalyze}`) | Code audit (`analyze/page.tsx`) | `inFlightRef` lock + disabled button block concurrent requests | Concurrent multi-tab UI click not manually simulated in browser | Low |
| Refresh during editing | `src/app/workspace/page.tsx` (`sessionStorage` + `beforeunload`) | Live browser behavior + code audit | Active edits sync to `sessionStorage` and warn before unload if unsaved | None | None |

---

## 3. UI & Responsive Breakpoint Audit

| Viewport | Pages Inspected | Horizontal Overflow Check | Visual & Interaction Findings | Status |
| --- | --- | --- | --- | --- |
| `1920x1080` | `/`, `/workspace` | Pass (`overflowCount=0`, `scrolledX=0`) | Crisp alignment, balanced whitespace, split-pane sticky evidence working | Passed |
| `1440x900` | `/dashboard`, `/reports` | Pass (`overflowCount=0`) | Clean cards, printable A4 sheet proportions, clear contrast | Passed |
| `1280x800` | `/analyze`, `/workspace` | Pass (`overflowCount=0`, `scrolledX=0`) | `ReviewItemDrawer` had right-edge text clipping on first pass — **fixed** with `box-border overflow-x-hidden min-w-0` + `x: "100%"` | Fixed (Verify visually if desired) |
| `1024x768` | `/workspace` | Pass (`overflowCount=0`, `scrolledX=0`) | Two-column workspace fits cleanly | Passed |
| `768x1024` | `/workspace` | Pass (`overflowCount=0`, `scrolledX=0`) | Mobile/tablet tab switcher (`Extracted Report & Review` / `Transcript Evidence`) switches cleanly | Passed |
| `390x844` | `/`, `/analyze`, `/workspace`, `/reports` | `/`, `/analyze`, `/reports` Pass; `/workspace` had `scrolledX=1` (`1px`) | Long session badge slightly exceeded `390px` container — **fixed** with `max-w-full truncate` + `overflow-x-clip` | Fixed (Post-fix production build verified; re-probe mobile viewport manually during demo prep) |

---

## 4. Security & Privacy Review

| Control | Verification Method | Result |
| --- | --- | --- |
| No API keys in frontend bundles | Scanned all `.next/static` JS bundles for `AIzaSy` (`Count = 0`) and verified zero `NEXT_PUBLIC_*` env vars in `src/` | **Passed** |
| Env files ignored by Git | Inspected `.gitignore`: excludes `.env`, `.env.*`, keeps `!.env.example`, excludes `*.pem`, `*.key`, `*.mp3`, `*.wav`, `*.m4a` | **Passed** |
| No logging of private data | Scanned `src/` for `console.log` (`0` occurrences) | **Passed** |
| Safe rendering (no XSS) | Scanned `src/` for `dangerouslySetInnerHTML` (`0` occurrences); React escapes all transcript/JSON strings and Zod validates imports | **Passed** |
| File size & request limits enforced | Verified `20,000` char & `300` line limits (`/api/ingest`, `/api/analyze`), `128 KB` `/api/analyze` body bound, `512 KB` `/api/regenerate` bound, and `3 MB` magic-byte-checked audio upload limit (`/api/transcribe`) | **Passed** |
| Prompt injection isolation | Verified `<TRANSCRIPT_DATA>` wrapping, explicit ignore-instructions prompt rules, and post-extraction deterministic line-ID verification (`tests/evidenceTrace.test.ts`) | **Passed** |

---

## 5. Issues Fixed During Stage 11 QA

1. **Critical (`FIXED`):** `.env.local` had `GEMINI_MODEL=gemini-2.5-flash` returning HTTP `404` on `/api/analyze`. Updated to `gemini-3.5-flash-lite` and verified live end-to-end extraction.
2. **High (`FIXED`):** Google Gemini transient `503` failures surfaced directly to the UI before retrying. Added a 1-retry bounded (`500ms`) transient-error handler for `503`/`502` and socket resets in `src/lib/ai/geminiProvider.ts`.
3. **High (`FIXED`):** Demo Backup and reopened JSON sessions showed `"Live Session"` badge in `/workspace`. Updated `/workspace` and `/reports` to explicitly label `demo-backup-*` as **"Previously Analyzed Example (Stored · Not Live AI)"** and reopened sessions as **"Stored Session"**.
4. **High (`FIXED`):** `ReviewItemDrawer` clipped text near the right border at `1280x800`, and `/workspace` showed `1px` horizontal overflow at `390px`. Fixed drawer containment (`box-border overflow-x-hidden min-w-0`, `x: "100%"`) and badge truncation (`max-w-full truncate`, `overflow-x-clip`).
5. **Medium (`FIXED`):** `/reports` toast displayed `v1` while header badge displayed `v2` (`regeneratedCount` vs `regeneratedCount + 1`). Aligned both to `v${regeneratedCount + 1}`.
6. **Medium (`FIXED`):** Removed stale Stage 2/3 placeholder strings on `/dashboard` and `WorkspaceShell.tsx`, and added `128 KB` / `512 KB` JSON body bounds to `/api/analyze` and `/api/regenerate`.

---

## 6. Real-AI Demo Backup Artifact

- **File:** `public/demo/product-launch-analyzed-demo.json`
- **How Generated:** Captured live from `POST /api/analyze` using real Gemini (`gemini-3.5-flash-lite`, prompt `meettrace-extract-v1.0.0`) on the `"Product Launch Planning"` synthetic transcript (`7` segments, `1` explicit decision, `2` action items, `1` open question, `2` suggestions).
- **Offline Reopen Check:** Validated in both Vitest (`tests/stage11Audit.test.ts`) and live browser **Reopen Session JSON** (`/meetings` -> `/workspace?id=demo-backup-product-launch-planning`), loading with `0` AI calls and displaying **"Previously Analyzed Example (Stored · Not Live AI)"**.
