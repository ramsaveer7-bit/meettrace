# MeetTrace AI — Evaluation Suite (`eval/`)

This directory implements MeetTrace AI's **genuine human-grounded evaluation pipeline** to measure Precision, Recall, F1 Score, and owner/deadline field accuracy across development and held-out synthetic meeting transcripts.

> **Anti-Fabrication Policy:** MeetTrace AI never treats AI-generated predictions as human ground truth and never fabricates benchmark metrics. Evaluation metrics remain **Pending** until a human reviewer manually completes annotations.

---

## Directory Layout

- `eval/transcripts/` — 6 standardized evaluation transcripts:
  - **Development split (`dev`):** `meeting-01.txt`, `meeting-02.txt` (used during prompt and rule tuning).
  - **Held-out evaluation split (`held_out`):** `meeting-03.txt`, `meeting-04.txt`, `meeting-05.txt`, `meeting-06.txt` (reserved for unbiased accuracy measurement).
- `eval/annotations/` — Human ground-truth CSV workspace:
  - `annotations.template.csv` — Blank editable template defining required schema columns.
  - `human-annotations.csv` — Team-completed ground truth file (create by copying and filling `annotations.template.csv`, or export from the `/evaluation` UI).
- `eval/predictions/` — Raw AI extractions saved verbatim before any human edits.
- `eval/results/` — Generated JSON and Markdown evaluation reports from `npm run eval`.
- `eval/scripts/run-eval.mjs` — CLI runner powering `npm run eval`.

---

## Team Evaluation Workflow (5 Steps)

### 1. Manually Annotate Transcripts
1. Open each transcript in `eval/transcripts/meeting-01.txt` through `meeting-06.txt` (or use the **Human Annotation Builder** on `/evaluation` in the web app).
2. Copy `eval/annotations/annotations.template.csv` to `eval/annotations/human-annotations.csv`.
3. For every genuine finding in a transcript, add a row with:
   - `meeting_id`: e.g. `meeting-01` .. `meeting-06`
   - `category`: `decision` | `action` | `open_question` | `suggestion`
   - `expected_description`: concise factual summary of the finding
   - `expected_owner`: exact speaker/assignee if explicitly committed, otherwise leave blank
   - `expected_deadline`: exact deadline wording if explicitly stated, otherwise leave blank
   - `supporting_line_id`: transcript line ID (`L001`, `L002`, ...; separate multiple lines with `;`, e.g. `L002;L003`)
   - Note: For transcripts containing only greetings (such as `meeting-04.txt`), mark the meeting reviewed by including a comment `# annotated-empty: meeting-04` or checking it off in the `/evaluation` UI so it is counted as a reviewed zero-finding meeting.

### 2. Run the Extraction Pipeline
Configure `GEMINI_API_KEY` and `GEMINI_MODEL` in `.env.local`, then either:
- **In the Web UI:** Open `http://localhost:3000/evaluation`, load or complete human annotations, select `Development (1-2)`, `Held-Out (3-6)`, or `All Annotated`, and click **Run Evaluation**.
- **Via CLI:** Run:
  ```powershell
  npm.cmd run eval
  ```
  Raw unmodified AI predictions are automatically saved to `eval/predictions/<meeting-id>.json`.

### 3. Review Prediction Matches
Because semantically valid paraphrases may differ in phrasing, inspect the generated **Candidate Matches**, **False Positives**, and **False Negatives** in `/evaluation` (or inspect `eval/results/latest-report.md`):
- Verify each candidate match shares the same meeting, category, supporting transcript line evidence, and equivalent meaning.
- Confirm (`Accept`) or reject (`Reject -> counts as FP + FN`) ambiguous candidate pairs, or manually link an unmatched FP/FN pair that expresses equivalent meaning.

### 4. Calculate Evaluation Metrics
Metrics are computed strictly from one-to-one matched pairs (preventing duplicate lines such as repeated approvals in `meeting-05.txt` from inflating True Positives):
- `Precision = TP / (TP + FP)` (`N/A` when `TP + FP = 0`)
- `Recall = TP / (TP + FN)` (`N/A` when `TP + FN = 0`)
- `F1 = 2TP / (2TP + FP + FN)` (`N/A` when `2TP + FP + FN = 0`)
- **Owners & Deadlines** are scored across matched action items: a wrong value when an expected value exists counts as both 1 FP and 1 FN.

### 5. Display Actual Evaluation Results
View real metrics, Recharts category comparisons, failed-run diagnostics, incorrect prediction examples (FP), and missed finding examples (FN) on `/evaluation` or read `eval/results/latest-report.md`.
