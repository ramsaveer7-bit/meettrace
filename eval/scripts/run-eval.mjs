#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const TRANSCRIPTS_DIR = path.join(ROOT, "eval", "transcripts");
const ANNOTATIONS_CSV = path.join(ROOT, "eval", "annotations", "human-annotations.csv");
const PREDICTIONS_DIR = path.join(ROOT, "eval", "predictions");
const RESULTS_DIR = path.join(ROOT, "eval", "results");

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!existsSync(envPath)) return;
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function writeEvaluationPendingReport(reason) {
  if (!existsSync(RESULTS_DIR)) mkdirSync(RESULTS_DIR, { recursive: true });
  const md = [
    "# MeetTrace AI — Evaluation Report",
    "",
    "**Status:** EVALUATION_PENDING",
    "",
    reason,
    "",
    "## Next Steps",
    "1. Copy `eval/annotations/annotations.template.csv` to `eval/annotations/human-annotations.csv`.",
    "2. Inspect `eval/transcripts/meeting-01.txt` through `meeting-06.txt` and record human-verified expected findings.",
    "3. Run `npm.cmd run eval` (with your Next.js server running or GEMINI_API_KEY configured) or open `/evaluation` in the web app.",
    "",
  ].join("\n");
  writeFileSync(path.join(RESULTS_DIR, "latest-report.md"), md, "utf8");
}

function parseCsvSimple(raw) {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const rowsByMeeting = new Map();
  let headerSeen = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("#")) {
      const m = trimmed.match(/^#\s*annotated-empty:\s*([a-z0-9_-]+)/i);
      if (m?.[1] && !rowsByMeeting.has(m[1])) rowsByMeeting.set(m[1], []);
      continue;
    }
    if (!headerSeen) {
      headerSeen = true;
      continue;
    }
    const cols = trimmed.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (cols.length < 6 || !cols[0] || !cols[1] || !cols[2]) continue;
    const meetingId = cols[0];
    const list = rowsByMeeting.get(meetingId) ?? [];
    list.push({
      id: `GT-${meetingId}-${list.length + 1}`,
      kind: cols[1].toLowerCase(),
      text: cols[2],
      owner: cols[3] || null,
      deadlineText: cols[4] || null,
      expectedEvidenceLineIds: cols[5]
        .split(/[;|]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    });
    rowsByMeeting.set(meetingId, list);
  }
  return rowsByMeeting;
}

async function main() {
  loadEnvLocal();

  console.log("MeetTrace AI — Evaluation Harness");
  console.log(`Transcripts directory: ${TRANSCRIPTS_DIR}`);

  if (!existsSync(ANNOTATIONS_CSV)) {
    const msg =
      "No human annotations found at eval/annotations/human-annotations.csv. MeetTrace AI never treats AI outputs as human ground truth.";
    console.log("STATUS: EVALUATION_PENDING");
    console.log(msg);
    writeEvaluationPendingReport(msg);
    return;
  }

  const csvText = readFileSync(ANNOTATIONS_CSV, "utf8");
  const annotatedMap = parseCsvSimple(csvText);

  if (annotatedMap.size === 0) {
    const msg =
      "eval/annotations/human-annotations.csv contains 0 completed meeting annotations.";
    console.log("STATUS: EVALUATION_PENDING");
    console.log(msg);
    writeEvaluationPendingReport(msg);
    return;
  }

  const apiBase = process.env.EVAL_API_URL || "http://localhost:3000";
  const annotationsPayload = Array.from(annotatedMap.entries()).map(
    ([id, groundTruth]) => ({
      id,
      annotatedByHuman: true,
      groundTruth,
    }),
  );

  console.log(
    `Found ${annotationsPayload.length} human-annotated meeting(s). Submitting to ${apiBase}/api/evaluate...`,
  );

  let res;
  try {
    res = await fetch(`${apiBase}/api/evaluate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        benchmarkIds: annotationsPayload.map((a) => a.id),
        annotations: annotationsPayload,
      }),
    });
  } catch {
    console.error(
      `Could not connect to ${apiBase}/api/evaluate. Start the server (npm.cmd run dev) and retry npm.cmd run eval.`,
    );
    process.exitCode = 1;
    return;
  }

  const data = await res.json();
  if (!res.ok || !data.ok) {
    console.error("Evaluation failed:", data.error || `HTTP ${res.status}`);
    process.exitCode = 1;
    return;
  }

  if (!existsSync(PREDICTIONS_DIR)) mkdirSync(PREDICTIONS_DIR, { recursive: true });
  if (!existsSync(RESULTS_DIR)) mkdirSync(RESULTS_DIR, { recursive: true });

  for (const r of data.results) {
    writeFileSync(
      path.join(PREDICTIONS_DIR, `${r.benchmarkId}.json`),
      JSON.stringify(
        {
          meetingId: r.benchmarkId,
          model: r.model,
          promptVersion: r.promptVersion,
          predictedItems: r.predictedItems,
        },
        null,
        2,
      ),
      "utf8",
    );
  }

  writeFileSync(
    path.join(RESULTS_DIR, "latest-results.json"),
    JSON.stringify(data, null, 2),
    "utf8",
  );

  const fmt = (v) => (v === null || v === undefined ? "N/A" : `${(v * 100).toFixed(1)}%`);
  const summaryLines = [
    "# MeetTrace AI — Evaluation Results",
    "",
    `- **Model:** ${data.model}`,
    `- **Prompt Version:** ${data.promptVersion}`,
    `- **Manually Annotated Meetings:** ${data.annotatedMeetingCount}`,
    `- **Evaluated Meetings:** ${data.evaluatedMeetingCount}`,
    `- **Failed Runs:** ${(data.failedRuns || []).length}`,
    "",
    "## Overall Metrics",
    `- **Precision:** ${fmt(data.aggregateOverall.precision)}`,
    `- **Recall:** ${fmt(data.aggregateOverall.recall)}`,
    `- **F1 Score:** ${fmt(data.aggregateOverall.f1)}`,
    `- **TP / FP / FN:** ${data.aggregateOverall.tp} / ${data.aggregateOverall.fp} / ${data.aggregateOverall.fn}`,
    "",
    "## Category-Wise Breakdown",
    "| Category | TP | FP | FN | Precision | Recall | F1 |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...data.aggregateByCategory.map(
      (c) =>
        `| ${c.category} | ${c.tp} | ${c.fp} | ${c.fn} | ${fmt(c.precision)} | ${fmt(c.recall)} | ${fmt(c.f1)} |`,
    ),
    "",
  ].join("\n");

  writeFileSync(path.join(RESULTS_DIR, "latest-report.md"), summaryLines, "utf8");
  console.log("Saved predictions to eval/predictions/ and results to eval/results/.");
  console.log(
    `Overall Precision=${fmt(data.aggregateOverall.precision)}, Recall=${fmt(data.aggregateOverall.recall)}, F1=${fmt(data.aggregateOverall.f1)}`,
  );
}

main();
