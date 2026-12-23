import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeTranscriptWithProvider } from "@/lib/ai/analyzeService";
import { getServerAiConfigStatus } from "@/lib/ai/config";
import { GeminiExtractionProvider } from "@/lib/ai/geminiProvider";
import { EXTRACTION_PROMPT_VERSION } from "@/lib/ai/prompts";
import { AiProviderError } from "@/lib/ai/provider";
import {
  aggregateEvaluationResults,
  countGroundTruth,
  evaluateExtractionAgainstGroundTruth,
  parseHumanAnnotationsCsv,
  STAGE8_EVAL_MEETINGS,
  type BenchmarkEvaluationResult,
  type BenchmarkTranscript,
  type EvaluationSuiteResponse,
  type FailedEvaluationRun,
} from "@/lib/evaluation";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { checkEndpointGuard } from "@/lib/security/apiGuard";

export const runtime = "nodejs";
export const maxDuration = 60;

const GroundTruthSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["decision", "action", "open_question", "suggestion"]),
  text: z.string().min(1),
  owner: z.string().min(1).nullable(),
  deadlineText: z.string().min(1).nullable(),
  expectedEvidenceLineIds: z.array(z.string().min(1)).min(1),
});

const AnnotatedEntrySchema = z.object({
  id: z.string().min(1),
  annotatedByHuman: z.boolean(),
  groundTruth: z.array(GroundTruthSchema),
});

const EvaluateRequestSchema = z.object({
  benchmarkIds: z.array(z.string().min(1)).optional(),
  annotations: z.array(AnnotatedEntrySchema).optional(),
});

function loadDiskHumanAnnotations(): Record<
  string,
  { annotatedByHuman: boolean; groundTruth: BenchmarkTranscript["groundTruth"] }
> {
  const csvPath = path.join(
    process.cwd(),
    "eval",
    "annotations",
    "human-annotations.csv",
  );
  if (!existsSync(csvPath)) return {};

  try {
    const raw = readFileSync(csvPath, "utf8");
    const parsed = parseHumanAnnotationsCsv(raw);
    if (!parsed.ok) return {};

    const map: Record<
      string,
      {
        annotatedByHuman: boolean;
        groundTruth: BenchmarkTranscript["groundTruth"];
      }
    > = {};
    for (const meetingId of parsed.annotatedMeetingIds) {
      map[meetingId] = {
        annotatedByHuman: true,
        groundTruth: parsed.byMeetingId[meetingId] ?? [],
      };
    }
    return map;
  } catch {
    return {};
  }
}

function trySaveRawPrediction(
  meetingId: string,
  payload: unknown,
): void {
  try {
    const dir = path.join(process.cwd(), "eval", "predictions");
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    const outPath = path.join(dir, `${meetingId}.json`);
    writeFileSync(outPath, JSON.stringify(payload, null, 2), "utf8");
  } catch {
    // Non-fatal in read-only deployment environments (e.g. Vercel serverless)
  }
}

export async function GET(): Promise<NextResponse> {
  const diskAnnotations = loadDiskHumanAnnotations();

  return NextResponse.json(
    {
      ok: true,
      dataset: STAGE8_EVAL_MEETINGS.map((m) => {
        const fromDisk = diskAnnotations[m.id];
        const groundTruth = fromDisk?.groundTruth ?? m.groundTruth;
        const annotatedByHuman = Boolean(
          fromDisk?.annotatedByHuman ?? m.annotatedByHuman,
        );
        return {
          id: m.id,
          split: m.split,
          title: m.title,
          meetingDate: m.meetingDate,
          description: m.description,
          transcript: m.transcript,
          annotatedByHuman,
          groundTruth,
          groundTruthCount: groundTruth.length,
          countsByKind: countGroundTruth(groundTruth),
        };
      }),
    },
    { status: 200 },
  );
}

export async function POST(request: Request): Promise<NextResponse> {
  const blocked = checkEndpointGuard(request, { scope: "ai" });
  if (blocked) return blocked;

  let body: unknown = {};
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        { ok: false, code: "INVALID_JSON", error: "Invalid JSON request body." },
        { status: 400 },
      );
    }
  }

  const parsed = EvaluateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: "Invalid evaluation request payload.",
      },
      { status: 400 },
    );
  }

  const diskAnnotations = loadDiskHumanAnnotations();
  const bodyAnnotations = new Map(
    (parsed.data.annotations ?? []).map((entry) => [entry.id, entry]),
  );

  // Merge transcripts with human annotations (UI payload overrides disk CSV)
  const hydratedDataset: BenchmarkTranscript[] = STAGE8_EVAL_MEETINGS.map(
    (base) => {
      const fromUi = bodyAnnotations.get(base.id);
      const fromDisk = diskAnnotations[base.id];
      const source = fromUi ?? fromDisk;
      return {
        ...base,
        annotatedByHuman: Boolean(source?.annotatedByHuman),
        groundTruth: source?.groundTruth ?? [],
      };
    },
  );

  const annotatedMeetings = hydratedDataset.filter((m) => m.annotatedByHuman);
  const requestedIds = parsed.data.benchmarkIds;

  const selected =
    requestedIds && requestedIds.length > 0
      ? annotatedMeetings.filter((m) => requestedIds.includes(m.id))
      : annotatedMeetings;

  if (annotatedMeetings.length === 0 || selected.length === 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "ANNOTATIONS_REQUIRED",
        error:
          "Human-completed ground-truth annotations are required before running evaluation. Complete annotations in the Evaluation UI or create eval/annotations/human-annotations.csv — AI outputs are never auto-marked as ground truth.",
      },
      { status: 400 },
    );
  }

  const provider = new GeminiExtractionProvider();
  const configStatus = getServerAiConfigStatus();
  const results: BenchmarkEvaluationResult[] = [];
  const failedRuns: FailedEvaluationRun[] = [];
  let effectiveModel = configStatus.effectiveModelName;

  for (const benchmark of selected) {
    const processed = processTranscriptInput(benchmark.transcript);
    if (!processed.ok) {
      failedRuns.push({
        meetingId: benchmark.id,
        title: benchmark.title,
        error: `Preprocessing error: ${processed.error}`,
      });
      continue;
    }

    try {
      const extraction = await analyzeTranscriptWithProvider({
        title: benchmark.title,
        meetingDate: benchmark.meetingDate,
        segments: processed.segments,
        speakers: processed.speakers,
        provider,
      });

      effectiveModel = extraction.model;

      // Step 3: Save original unmodified AI predictions before any reviewer edits
      trySaveRawPrediction(benchmark.id, {
        meetingId: benchmark.id,
        split: benchmark.split,
        model: extraction.model,
        promptVersion: extraction.promptVersion,
        extractedAt: new Date().toISOString(),
        items: extraction.items,
      });

      const evalResult = evaluateExtractionAgainstGroundTruth({
        benchmark,
        predictedItems: extraction.items,
        model: extraction.model,
        promptVersion: extraction.promptVersion,
        segmentCount: processed.segments.length,
      });

      results.push(evalResult);
    } catch (err) {
      const message =
        err instanceof AiProviderError
          ? `${err.code}: ${err.message}`
          : "Unexpected extraction failure during evaluation run.";
      failedRuns.push({
        meetingId: benchmark.id,
        title: benchmark.title,
        error: message,
      });
    }
  }

  if (results.length === 0 && failedRuns.length > 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "ALL_RUNS_FAILED",
        error: failedRuns[0]?.error ?? "All evaluation runs failed.",
        failedRuns,
        model: effectiveModel,
        promptVersion: EXTRACTION_PROMPT_VERSION,
      },
      { status: 502 },
    );
  }

  const aggregated = aggregateEvaluationResults(results);

  const payload: EvaluationSuiteResponse = {
    ok: true,
    evaluatedAt: new Date().toISOString(),
    model: effectiveModel,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    annotatedMeetingCount: annotatedMeetings.length,
    evaluatedMeetingCount: results.length,
    benchmarkCount: results.length,
    aggregateOverall: aggregated.aggregateOverall,
    aggregateByCategory: aggregated.aggregateByCategory,
    aggregateFieldAccuracy: aggregated.aggregateFieldAccuracy,
    results,
    failedRuns,
  };

  return NextResponse.json(payload, { status: 200 });
}
