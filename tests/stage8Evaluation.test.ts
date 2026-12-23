import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  applyHumanMatchVerdicts,
  computeCategoryScore,
  evaluateExtractionAgainstGroundTruth,
  exportHumanAnnotationsCsv,
  formatScorePercent,
  parseHumanAnnotationsCsv,
  STAGE8_EVAL_MEETINGS,
  type BenchmarkTranscript,
} from "@/lib/evaluation";

describe("Stage 8 ML Evaluation Pipeline & Rules", () => {
  it("verifies exact scoring formula fixture: TP=3, FP=1, FN=2 -> P=75%, R=60%, F1≈66.67%", () => {
    // Fixture strictly for verifying scoring math (never displayed as live metrics)
    const score = computeCategoryScore("action", 3, 1, 2);

    expect(score.tp).toBe(3);
    expect(score.fp).toBe(1);
    expect(score.fn).toBe(2);
    expect(score.precision).toBeCloseTo(0.75, 4);
    expect(score.recall).toBeCloseTo(0.6, 4);
    expect(score.f1).toBeCloseTo(2 / 3, 4);

    expect(formatScorePercent(score.precision)).toBe("75%");
    expect(formatScorePercent(score.recall)).toBe("60%");
    expect(formatScorePercent(score.f1)).toBe("66.7%");
  });

  it("requires overlapping supporting evidence line IDs and same category for a match", () => {
    const benchmark: BenchmarkTranscript = {
      ...STAGE8_EVAL_MEETINGS[4]!,
      annotatedByHuman: true,
      groundTruth: [
        {
          id: "GT-M5-1",
          kind: "decision",
          text: "Approve blue packaging",
          owner: null,
          deadlineText: null,
          expectedEvidenceLineIds: ["L001", "L002"],
        },
      ],
    };

    // Wrong evidence line L004 even with similar text -> must NOT match!
    const wrongEvidenceRes = evaluateExtractionAgainstGroundTruth({
      benchmark,
      predictedItems: [
        {
          id: "P1",
          kind: "decision",
          text: "Approve blue packaging",
          owner: null,
          deadlineText: null,
          missingOwner: false,
          missingDeadline: false,
          evidenceLineIds: ["L004"],
          ownerLineId: null,
          deadlineLineId: null,
        },
      ],
      model: "test-model",
      promptVersion: "v1",
      segmentCount: 4,
    });

    expect(wrongEvidenceRes.matched).toHaveLength(0);
    expect(wrongEvidenceRes.overall.tp).toBe(0);
    expect(wrongEvidenceRes.overall.fp).toBe(1);
    expect(wrongEvidenceRes.overall.fn).toBe(1);
  });

  it("counts wrong owner or deadline values on matched tasks as both FP and FN", () => {
    const benchmark: BenchmarkTranscript = {
      ...STAGE8_EVAL_MEETINGS[2]!,
      annotatedByHuman: true,
      groundTruth: [
        {
          id: "GT-M3-1",
          kind: "action",
          text: "Send the deck",
          owner: "Raj",
          deadlineText: "Thursday",
          expectedEvidenceLineIds: ["L002"],
        },
      ],
    };

    const res = evaluateExtractionAgainstGroundTruth({
      benchmark,
      predictedItems: [
        {
          id: "P1",
          kind: "action",
          text: "Send the deck",
          // Right owner ("Raj"), WRONG deadline ("Tuesday" instead of "Thursday")
          owner: "Raj",
          deadlineText: "Tuesday",
          missingOwner: false,
          missingDeadline: false,
          evidenceLineIds: ["L002"],
          ownerLineId: "L002",
          deadlineLineId: "L001",
        },
      ],
      model: "test-model",
      promptVersion: "v1",
      segmentCount: 3,
    });

    const ownerScore = res.byCategory.find((c) => c.category === "owner");
    const deadlineScore = res.byCategory.find((c) => c.category === "deadline");

    expect(ownerScore).toMatchObject({ tp: 1, fp: 0, fn: 0, precision: 1, recall: 1 });
    // Wrong deadline when correct value existed -> FP=1 AND FN=1!
    expect(deadlineScore).toMatchObject({ tp: 0, fp: 1, fn: 1, precision: 0, recall: 0, f1: 0 });
  });

  it("supports human semantic rejection of candidate matches to recalculate TP/FP/FN", () => {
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
      ],
    };

    const initial = evaluateExtractionAgainstGroundTruth({
      benchmark,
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

    expect(initial.matched).toHaveLength(1);
    const matchId = initial.matched[0]!.matchId;

    const overridden = applyHumanMatchVerdicts(initial, {
      [matchId]: "rejected",
    });

    expect(overridden.matched).toHaveLength(0);
    expect(overridden.falsePositives).toHaveLength(1);
    expect(overridden.falseNegatives).toHaveLength(1);
    expect(overridden.overall.tp).toBe(0);
    expect(overridden.overall.fp).toBe(1);
    expect(overridden.overall.fn).toBe(1);
  });

  it("parses and round-trips CSV human annotations and keeps all 6 eval transcript files in sync", () => {
    // Verify eval/transcripts files exist on disk with exact dev/held_out split
    for (const entry of STAGE8_EVAL_MEETINGS) {
      expect(entry.annotatedByHuman).toBe(false);
      const filePath = path.join(
        process.cwd(),
        "eval",
        "transcripts",
        `${entry.id}.txt`,
      );
      expect(existsSync(filePath)).toBe(true);
      const diskContent = readFileSync(filePath, "utf8").trim();
      expect(diskContent).toBe(entry.transcript.trim());
    }

    const sampleCsv = [
      "meeting_id,category,expected_description,expected_owner,expected_deadline,supporting_line_id",
      "meeting-01,action,Email the invoice,Neha,Friday,L001",
      "meeting-01,open_question,Are we changing vendors?,,,L002;L003",
      "# annotated-empty: meeting-04",
    ].join("\n");

    const parsed = parseHumanAnnotationsCsv(sampleCsv);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.annotatedMeetingIds).toEqual(["meeting-01", "meeting-04"]);
    expect(parsed.byMeetingId["meeting-01"]).toHaveLength(2);
    expect(parsed.byMeetingId["meeting-04"]).toHaveLength(0);

    const roundTrip = exportHumanAnnotationsCsv([
      {
        ...STAGE8_EVAL_MEETINGS[0]!,
        annotatedByHuman: true,
        groundTruth: parsed.byMeetingId["meeting-01"]!,
      },
      {
        ...STAGE8_EVAL_MEETINGS[3]!,
        annotatedByHuman: true,
        groundTruth: [],
      },
    ]);
    expect(roundTrip).toContain("meeting-01,action,Email the invoice,Neha,Friday,L001");
    expect(roundTrip).toContain("# annotated-empty: meeting-04");
  });
});
