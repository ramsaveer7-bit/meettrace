import { describe, expect, it } from "vitest";
import {
  aggregateEvaluationResults,
  computeCategoryScore,
  evaluateExtractionAgainstGroundTruth,
  formatScorePercent,
  STAGE8_EVAL_MEETINGS,
  type BenchmarkTranscript,
} from "@/lib/evaluation";
import type { ValidatedExtractedItem } from "@/lib/validation/analysis";

describe("Precision & Recall evaluation matcher", () => {
  it("computes exact TP, FP, FN, Precision, Recall, and F1 without double-counting", () => {
    const benchmark: BenchmarkTranscript = {
      ...STAGE8_EVAL_MEETINGS[0]!,
      annotatedByHuman: true,
      groundTruth: [
        {
          id: "GT-1",
          kind: "action",
          text: "Email the invoice",
          owner: "Neha",
          deadlineText: "Friday",
          expectedEvidenceLineIds: ["L001"],
        },
        {
          id: "GT-2",
          kind: "open_question",
          text: "Are we changing vendors?",
          owner: null,
          deadlineText: null,
          expectedEvidenceLineIds: ["L002", "L003"],
        },
      ],
    };

    const predicted: ValidatedExtractedItem[] = [
      {
        id: "EX001",
        kind: "action",
        text: "Email the invoice",
        owner: "Neha",
        deadlineText: "Friday",
        missingOwner: false,
        missingDeadline: false,
        evidenceLineIds: ["L001"],
        ownerLineId: "L001",
        deadlineLineId: "L001",
      },
      // Duplicate prediction on same line must count as FP, never inflate TP
      {
        id: "EX002",
        kind: "action",
        text: "Email the invoice copy",
        owner: "Neha",
        deadlineText: "Friday",
        missingOwner: false,
        missingDeadline: false,
        evidenceLineIds: ["L001"],
        ownerLineId: "L001",
        deadlineLineId: "L001",
      },
    ];

    const res = evaluateExtractionAgainstGroundTruth({
      benchmark,
      predictedItems: predicted,
      model: "test-model",
      promptVersion: "v1",
      segmentCount: 3,
    });

    // Matched: GT-1 (TP = 1), Extra duplicate EX002 (FP = 1), Missed GT-2 (FN = 1)
    expect(res.overall.tp).toBe(1);
    expect(res.overall.fp).toBe(1);
    expect(res.overall.fn).toBe(1);
    expect(res.overall.precision).toBeCloseTo(0.5, 4);
    expect(res.overall.recall).toBeCloseTo(0.5, 4);
  });

  it("handles undefined metrics cleanly using null and N/A", () => {
    const score = computeCategoryScore("decision", 0, 0, 0);
    expect(score.precision).toBeNull();
    expect(score.recall).toBeNull();
    expect(score.f1).toBeNull();
    expect(formatScorePercent(score.precision)).toBe("N/A");
    expect(formatScorePercent(score.recall)).toBe("N/A");
    expect(formatScorePercent(score.f1)).toBe("N/A");
  });

  it("aggregates micro-averaged metrics across multiple benchmark runs", () => {
    const m1: BenchmarkTranscript = {
      ...STAGE8_EVAL_MEETINGS[0]!,
      annotatedByHuman: true,
      groundTruth: [
        {
          id: "GT1",
          kind: "action",
          text: "Email the invoice",
          owner: "Neha",
          deadlineText: "Friday",
          expectedEvidenceLineIds: ["L001"],
        },
      ],
    };
    const m2: BenchmarkTranscript = {
      ...STAGE8_EVAL_MEETINGS[2]!,
      annotatedByHuman: true,
      groundTruth: [
        {
          id: "GT2",
          kind: "decision",
          text: "Launch in Pune",
          owner: "Isha",
          deadlineText: null,
          expectedEvidenceLineIds: ["L003"],
        },
      ],
    };

    const r1 = evaluateExtractionAgainstGroundTruth({
      benchmark: m1,
      predictedItems: [
        {
          id: "P1",
          kind: "action",
          text: "Email invoice",
          owner: "Neha",
          deadlineText: "Friday",
          missingOwner: false,
          missingDeadline: false,
          evidenceLineIds: ["L001"],
          ownerLineId: "L001",
          deadlineLineId: "L001",
        },
      ],
      model: "test",
      promptVersion: "v1",
      segmentCount: 3,
    });

    const r2 = evaluateExtractionAgainstGroundTruth({
      benchmark: m2,
      predictedItems: [
        {
          id: "P2",
          kind: "decision",
          text: "Launch in Pune",
          owner: "Isha",
          deadlineText: null,
          missingOwner: false,
          missingDeadline: false,
          evidenceLineIds: ["L003"],
          ownerLineId: "L003",
          deadlineLineId: null,
        },
      ],
      model: "test",
      promptVersion: "v1",
      segmentCount: 3,
    });

    const agg = aggregateEvaluationResults([r1, r2]);
    expect(agg.aggregateOverall.tp).toBe(2);
    expect(agg.aggregateOverall.fp).toBe(0);
    expect(agg.aggregateOverall.fn).toBe(0);
    expect(agg.aggregateOverall.precision).toBe(1);
    expect(agg.aggregateOverall.recall).toBe(1);
    expect(agg.aggregateOverall.f1).toBe(1);
  });
});
