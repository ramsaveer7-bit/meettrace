import type {
  BenchmarkEvaluationResult,
  BenchmarkTranscript,
  CategoryScore,
  EvaluationCategory,
  FieldAccuracySummary,
  GroundTruthItem,
  MatchedEvaluationPair,
} from "@/lib/evaluation/types";
import type {
  ExtractedItemKind,
  ValidatedExtractedItem,
} from "@/lib/validation/analysis";

const FINDING_CATEGORIES: ExtractedItemKind[] = [
  "decision",
  "action",
  "open_question",
  "suggestion",
];

const ALL_SCORED_CATEGORIES: EvaluationCategory[] = [
  "decision",
  "action",
  "owner",
  "deadline",
  "suggestion",
  "open_question",
];

const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "to",
  "for",
  "of",
  "and",
  "or",
  "we",
  "will",
  "should",
  "need",
  "needs",
  "is",
  "are",
  "be",
  "that",
  "this",
  "it",
  "our",
  "with",
  "on",
  "in",
  "at",
  "by",
  "whether",
  "if",
  "do",
]);

function lightStem(token: string): string {
  if (token.length >= 6 && token.endsWith("ing")) {
    return token.slice(0, -3);
  }
  if (token.length >= 5 && token.endsWith("ed")) {
    return token.slice(0, -2);
  }
  if (token.length >= 5 && token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
}

export function tokenizeNormalized(input: string): string[] {
  const cleaned = input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(" ").filter((t) => !STOPWORDS.has(t));
  const base = rawTokens.length > 0 ? rawTokens : cleaned.split(" ");
  return base.map(lightStem);
}

export function computeTextSimilarity(a: string, b: string): number {
  const normA = a.toLowerCase().trim();
  const normB = b.toLowerCase().trim();
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const tokensA = new Set(tokenizeNormalized(a));
  const tokensB = new Set(tokenizeNormalized(b));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }

  if (intersection === 0) return 0;

  const union = tokensA.size + tokensB.size - intersection;
  const jaccard = intersection / union;
  const overlapCoeff = intersection / Math.min(tokensA.size, tokensB.size);

  return Number((jaccard * 0.6 + overlapCoeff * 0.4).toFixed(4));
}

function normalizeField(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .replace(/^(?:by|before|on|until|due)\s+/i, "")
    .replace(/[.,;:!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function fieldsMatch(a: string | null, b: string | null): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  const na = normalizeField(a);
  const nb = normalizeField(b);
  return na === nb || na.includes(nb) || nb.includes(na);
}

function hasRelevantEvidenceOverlap(
  predictedIds: string[],
  expectedIds: string[],
): boolean {
  if (expectedIds.length === 0) return true;
  const predSet = new Set(predictedIds);
  return expectedIds.some((id) => predSet.has(id));
}

export function computeCategoryScore(
  category: CategoryScore["category"],
  tp: number,
  fp: number,
  fn: number,
): CategoryScore {
  const precision =
    tp + fp === 0 ? null : Number((tp / (tp + fp)).toFixed(4));
  const recall = tp + fn === 0 ? null : Number((tp / (tp + fn)).toFixed(4));
  const f1 =
    2 * tp + fp + fn === 0
      ? null
      : Number(((2 * tp) / (2 * tp + fp + fn)).toFixed(4));

  return {
    category,
    tp,
    fp,
    fn,
    precision,
    recall,
    f1,
  };
}

export function formatScorePercent(value: number | null): string {
  if (value === null) return "N/A";
  const pct = value * 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
}

function scoreFieldMetricsOnMatches(
  activeMatches: MatchedEvaluationPair[],
): {
  ownerScore: CategoryScore;
  deadlineScore: CategoryScore;
  fieldAccuracy: FieldAccuracySummary;
} {
  let ownerTp = 0;
  let ownerFp = 0;
  let ownerFn = 0;

  let deadlineTp = 0;
  let deadlineFp = 0;
  let deadlineFn = 0;

  const fieldAccuracy: FieldAccuracySummary = {
    ownerCorrect: 0,
    ownerTotal: 0,
    deadlineCorrect: 0,
    deadlineTotal: 0,
    missingFlagCorrect: 0,
    missingFlagTotal: 0,
  };

  for (const m of activeMatches) {
    if (m.kind !== "action" || m.verdict === "rejected") continue;

    // Owner counts & TP/FP/FN per Stage 8 rule:
    // "A wrong field value must count as both an extra incorrect prediction and a missed expected value when a correct value exists."
    fieldAccuracy.ownerTotal += 1;
    if (m.expectedOwner === null && m.predictedOwner === null) {
      fieldAccuracy.ownerCorrect += 1;
    } else if (m.expectedOwner !== null && m.predictedOwner !== null) {
      if (m.ownerMatched) {
        ownerTp += 1;
        fieldAccuracy.ownerCorrect += 1;
      } else {
        ownerFp += 1;
        ownerFn += 1;
      }
    } else if (m.expectedOwner !== null && m.predictedOwner === null) {
      ownerFn += 1;
    } else if (m.expectedOwner === null && m.predictedOwner !== null) {
      ownerFp += 1;
    }

    // Deadline counts & TP/FP/FN
    fieldAccuracy.deadlineTotal += 1;
    if (m.expectedDeadline === null && m.predictedDeadline === null) {
      fieldAccuracy.deadlineCorrect += 1;
    } else if (m.expectedDeadline !== null && m.predictedDeadline !== null) {
      if (m.deadlineMatched) {
        deadlineTp += 1;
        fieldAccuracy.deadlineCorrect += 1;
      } else {
        deadlineFp += 1;
        deadlineFn += 1;
      }
    } else if (m.expectedDeadline !== null && m.predictedDeadline === null) {
      deadlineFn += 1;
    } else if (m.expectedDeadline === null && m.predictedDeadline !== null) {
      deadlineFp += 1;
    }

    // Missing flag accuracy
    fieldAccuracy.missingFlagTotal += 1;
    if (m.missingFlagsMatched) fieldAccuracy.missingFlagCorrect += 1;
  }

  return {
    ownerScore: computeCategoryScore("owner", ownerTp, ownerFp, ownerFn),
    deadlineScore: computeCategoryScore(
      "deadline",
      deadlineTp,
      deadlineFp,
      deadlineFn,
    ),
    fieldAccuracy,
  };
}

export function evaluateExtractionAgainstGroundTruth(params: {
  benchmark: BenchmarkTranscript;
  predictedItems: ValidatedExtractedItem[];
  model: string;
  promptVersion: string;
  segmentCount: number;
  similarityThreshold?: number;
}): BenchmarkEvaluationResult {
  const threshold = params.similarityThreshold ?? 0.45;
  const matched: MatchedEvaluationPair[] = [];
  const falsePositives: BenchmarkEvaluationResult["falsePositives"] = [];
  const falseNegatives: BenchmarkEvaluationResult["falseNegatives"] = [];
  const findingScores: Record<ExtractedItemKind, CategoryScore> = {
    decision: computeCategoryScore("decision", 0, 0, 0),
    action: computeCategoryScore("action", 0, 0, 0),
    open_question: computeCategoryScore("open_question", 0, 0, 0),
    suggestion: computeCategoryScore("suggestion", 0, 0, 0),
  };

  let totalTp = 0;
  let totalFp = 0;
  let totalFn = 0;

  for (const category of FINDING_CATEGORIES) {
    const preds = params.predictedItems.filter((p) => p.kind === category);
    const truths = params.benchmark.groundTruth.filter(
      (g) => g.kind === category,
    );

    const candidatePairs: {
      pIdx: number;
      gIdx: number;
      similarity: number;
    }[] = [];

    for (let pIdx = 0; pIdx < preds.length; pIdx += 1) {
      const pred = preds[pIdx];
      if (!pred) continue;
      for (let gIdx = 0; gIdx < truths.length; gIdx += 1) {
        const truth = truths[gIdx];
        if (!truth) continue;
        // Rule: Require relevant supporting evidence within the same meeting & category
        if (
          !hasRelevantEvidenceOverlap(
            pred.evidenceLineIds,
            truth.expectedEvidenceLineIds,
          )
        ) {
          continue;
        }
        const sim = computeTextSimilarity(pred.text, truth.text);
        if (sim >= threshold) {
          candidatePairs.push({ pIdx, gIdx, similarity: sim });
        }
      }
    }

    // One-to-one greedy best match preventing duplicates from getting multiple TPs
    candidatePairs.sort((a, b) => b.similarity - a.similarity);
    const usedPreds = new Set<number>();
    const usedTruths = new Set<number>();

    let catTp = 0;

    for (const pair of candidatePairs) {
      if (usedPreds.has(pair.pIdx) || usedTruths.has(pair.gIdx)) continue;
      const pred = preds[pair.pIdx];
      const truth = truths[pair.gIdx];
      if (!pred || !truth) continue;

      usedPreds.add(pair.pIdx);
      usedTruths.add(pair.gIdx);
      catTp += 1;

      const ownerMatched =
        category === "action" ? fieldsMatch(pred.owner, truth.owner) : null;
      const deadlineMatched =
        category === "action"
          ? fieldsMatch(pred.deadlineText, truth.deadlineText)
          : null;
      const missingFlagsMatched =
        category === "action"
          ? pred.missingOwner === (truth.owner === null) &&
            pred.missingDeadline === (truth.deadlineText === null)
          : null;

      matched.push({
        matchId: `${params.benchmark.id}::${truth.id}::${pred.id}`,
        kind: category,
        groundTruthId: truth.id,
        groundTruthText: truth.text,
        groundTruthEvidenceLineIds: truth.expectedEvidenceLineIds,
        predictedId: pred.id,
        predictedText: pred.text,
        predictedEvidenceLineIds: pred.evidenceLineIds,
        evidenceMatched: hasRelevantEvidenceOverlap(
          pred.evidenceLineIds,
          truth.expectedEvidenceLineIds,
        ),
        similarity: pair.similarity,
        verdict: "candidate",
        expectedOwner: truth.owner,
        predictedOwner: pred.owner,
        expectedDeadline: truth.deadlineText,
        predictedDeadline: pred.deadlineText,
        ownerMatched,
        deadlineMatched,
        missingFlagsMatched,
      });
    }

    for (let pIdx = 0; pIdx < preds.length; pIdx += 1) {
      if (usedPreds.has(pIdx)) continue;
      const pred = preds[pIdx];
      if (!pred) continue;
      falsePositives.push({
        id: pred.id,
        kind: pred.kind,
        text: pred.text,
        owner: pred.owner,
        deadlineText: pred.deadlineText,
        evidenceLineIds: pred.evidenceLineIds,
      });
    }

    for (let gIdx = 0; gIdx < truths.length; gIdx += 1) {
      if (usedTruths.has(gIdx)) continue;
      const truth = truths[gIdx];
      if (!truth) continue;
      falseNegatives.push({
        id: truth.id,
        kind: truth.kind,
        text: truth.text,
        owner: truth.owner,
        deadlineText: truth.deadlineText,
        expectedEvidenceLineIds: truth.expectedEvidenceLineIds,
      });
    }

    const catFp = preds.length - catTp;
    const catFn = truths.length - catTp;
    totalTp += catTp;
    totalFp += catFp;
    totalFn += catFn;

    findingScores[category] = computeCategoryScore(category, catTp, catFp, catFn);
  }

  const { ownerScore, deadlineScore, fieldAccuracy } =
    scoreFieldMetricsOnMatches(matched);

  const byCategory: CategoryScore[] = [
    findingScores.decision,
    findingScores.action,
    ownerScore,
    deadlineScore,
    findingScores.suggestion,
    findingScores.open_question,
  ];

  return {
    benchmarkId: params.benchmark.id,
    split: params.benchmark.split,
    title: params.benchmark.title,
    model: params.model,
    promptVersion: params.promptVersion,
    segmentCount: params.segmentCount,
    predictedItems: params.predictedItems,
    overall: computeCategoryScore("overall", totalTp, totalFp, totalFn),
    byCategory,
    fieldAccuracy,
    matched,
    falsePositives,
    falseNegatives,
  };
}

export function applyHumanMatchVerdicts(
  baseResult: BenchmarkEvaluationResult,
  verdicts: Record<string, "candidate" | "accepted" | "rejected">,
): BenchmarkEvaluationResult {
  const updatedMatched: MatchedEvaluationPair[] = [];
  const rejectedFps = [...baseResult.falsePositives];
  const rejectedFns = [...baseResult.falseNegatives];

  for (const m of baseResult.matched) {
    const verdict = verdicts[m.matchId] ?? m.verdict;
    if (verdict === "rejected") {
      rejectedFps.push({
        id: m.predictedId,
        kind: m.kind,
        text: m.predictedText,
        owner: m.predictedOwner,
        deadlineText: m.predictedDeadline,
        evidenceLineIds: m.predictedEvidenceLineIds,
      });
      rejectedFns.push({
        id: m.groundTruthId,
        kind: m.kind,
        text: m.groundTruthText,
        owner: m.expectedOwner,
        deadlineText: m.expectedDeadline,
        expectedEvidenceLineIds: m.groundTruthEvidenceLineIds,
      });
    } else {
      updatedMatched.push({ ...m, verdict });
    }
  }

  const findingScores = new Map<ExtractedItemKind, CategoryScore>();
  let totalTp = 0;
  let totalFp = 0;
  let totalFn = 0;

  for (const cat of FINDING_CATEGORIES) {
    const tp = updatedMatched.filter((m) => m.kind === cat).length;
    const fp = rejectedFps.filter((f) => f.kind === cat).length;
    const fn = rejectedFns.filter((f) => f.kind === cat).length;
    totalTp += tp;
    totalFp += fp;
    totalFn += fn;
    findingScores.set(cat, computeCategoryScore(cat, tp, fp, fn));
  }

  const { ownerScore, deadlineScore, fieldAccuracy } =
    scoreFieldMetricsOnMatches(updatedMatched);

  return {
    ...baseResult,
    overall: computeCategoryScore("overall", totalTp, totalFp, totalFn),
    byCategory: [
      findingScores.get("decision") ?? computeCategoryScore("decision", 0, 0, 0),
      findingScores.get("action") ?? computeCategoryScore("action", 0, 0, 0),
      ownerScore,
      deadlineScore,
      findingScores.get("suggestion") ??
        computeCategoryScore("suggestion", 0, 0, 0),
      findingScores.get("open_question") ??
        computeCategoryScore("open_question", 0, 0, 0),
    ],
    fieldAccuracy,
    matched: updatedMatched,
    falsePositives: rejectedFps,
    falseNegatives: rejectedFns,
  };
}

export function aggregateEvaluationResults(
  results: BenchmarkEvaluationResult[],
): {
  aggregateOverall: CategoryScore;
  aggregateByCategory: CategoryScore[];
  aggregateFieldAccuracy: FieldAccuracySummary;
} {
  let overallTp = 0;
  let overallFp = 0;
  let overallFn = 0;

  const catTotals = new Map<
    EvaluationCategory,
    { tp: number; fp: number; fn: number }
  >(ALL_SCORED_CATEGORIES.map((c) => [c, { tp: 0, fp: 0, fn: 0 }]));

  const aggregateFieldAccuracy: FieldAccuracySummary = {
    ownerCorrect: 0,
    ownerTotal: 0,
    deadlineCorrect: 0,
    deadlineTotal: 0,
    missingFlagCorrect: 0,
    missingFlagTotal: 0,
  };

  for (const res of results) {
    overallTp += res.overall.tp;
    overallFp += res.overall.fp;
    overallFn += res.overall.fn;

    for (const catScore of res.byCategory) {
      if (catScore.category === "overall") continue;
      const bucket = catTotals.get(catScore.category);
      if (bucket) {
        bucket.tp += catScore.tp;
        bucket.fp += catScore.fp;
        bucket.fn += catScore.fn;
      }
    }

    aggregateFieldAccuracy.ownerCorrect += res.fieldAccuracy.ownerCorrect;
    aggregateFieldAccuracy.ownerTotal += res.fieldAccuracy.ownerTotal;
    aggregateFieldAccuracy.deadlineCorrect += res.fieldAccuracy.deadlineCorrect;
    aggregateFieldAccuracy.deadlineTotal += res.fieldAccuracy.deadlineTotal;
    aggregateFieldAccuracy.missingFlagCorrect +=
      res.fieldAccuracy.missingFlagCorrect;
    aggregateFieldAccuracy.missingFlagTotal +=
      res.fieldAccuracy.missingFlagTotal;
  }

  const aggregateByCategory = ALL_SCORED_CATEGORIES.map((cat) => {
    const bucket = catTotals.get(cat) ?? { tp: 0, fp: 0, fn: 0 };
    return computeCategoryScore(cat, bucket.tp, bucket.fp, bucket.fn);
  });

  return {
    aggregateOverall: computeCategoryScore(
      "overall",
      overallTp,
      overallFp,
      overallFn,
    ),
    aggregateByCategory,
    aggregateFieldAccuracy,
  };
}

export function getBenchmarkById(
  benchmarks: BenchmarkTranscript[],
  id: string,
): BenchmarkTranscript | undefined {
  return benchmarks.find((b) => b.id === id);
}

export function countGroundTruth(
  truths: GroundTruthItem[],
): Record<ExtractedItemKind, number> {
  return {
    decision: truths.filter((t) => t.kind === "decision").length,
    action: truths.filter((t) => t.kind === "action").length,
    open_question: truths.filter((t) => t.kind === "open_question").length,
    suggestion: truths.filter((t) => t.kind === "suggestion").length,
  };
}
