import { describe, expect, it } from "vitest";
import { ILLUSTRATIVE_SAMPLE_REPORT } from "@/data/sampleMeeting";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import {
  buildFollowUpEmailDraft,
  computeAccountabilityMetrics,
  computeAccountabilityMetricsFromActions,
  detectRevisedCommitments,
  generateFollowUpQuestions,
} from "@/lib/report/accountability";
import {
  applyItemEdit,
  setItemReviewStatus,
} from "@/lib/report/reviewMutations";
import type { ActionItem, MeetingReport } from "@/types/meeting";

function makeAction(
  id: string,
  owner: string | null,
  deadline: string | null,
  status: ActionItem["reviewStatus"] = "confirmed",
): ActionItem {
  return {
    id,
    task: `Complete task ${id}`,
    owner,
    deadline,
    missingOwner: owner === null,
    missingDeadline: deadline === null,
    priority: null,
    evidence: [{ segmentId: "S1", quote: `Quote for ${id}` }],
    reviewStatus: status,
    provenance: "ai",
    wasEdited: false,
    reviewerNotes: null,
    reviewerSuppliedFields: [],
  };
}

describe("Stage 10 Accountability, Follow-Up Generator, Email Draft & Revised Commitments", () => {
  it("computes exact Accountability Score (e.g. 8/10 = 80% and N/A when 0 confirmed tasks) and recalculates dynamically", () => {
    // 0 confirmed tasks -> N/A
    expect(computeAccountabilityMetrics(ILLUSTRATIVE_SAMPLE_REPORT)).toMatchObject({
      totalConfirmedActions: 0,
      completeAssignments: 0,
      scorePercent: null,
      formattedScore: "N/A",
    });

    // 8 complete confirmed + 2 incomplete confirmed = 80%
    const tenConfirmed: ActionItem[] = [
      ...Array.from({ length: 8 }, (_, idx) =>
        makeAction(`A${idx + 1}`, "Ravi", "Friday", "confirmed"),
      ),
      makeAction("A9", null, "Friday", "confirmed"),
      makeAction("A10", "Maya", null, "confirmed"),
      // Unconfirmed or rejected tasks must NOT affect the confirmed ratio
      makeAction("A11", null, null, "pending"),
      makeAction("A12", null, null, "rejected"),
    ];

    const metrics = computeAccountabilityMetricsFromActions(tenConfirmed);
    expect(metrics).toEqual({
      totalConfirmedActions: 10,
      completeAssignments: 8,
      missingOwners: 1,
      missingDeadlines: 1,
      scorePercent: 80,
      formattedScore: "80%",
    });

    // Dynamic recalculation when reviewing & editing items on a MeetingReport
    let report = setItemReviewStatus(
      ILLUSTRATIVE_SAMPLE_REPORT,
      "action",
      "A4",
      "confirmed",
    );
    expect(computeAccountabilityMetrics(report).formattedScore).toBe("0%");

    report = applyItemEdit(report, {
      sourceCategory: "action",
      itemId: "A4",
      targetCategory: "action",
      text: "Draft customer rollout email prior to launch",
      owner: "Priya Nair",
      deadline: "Monday 5 PM",
      evidenceSegmentIds: ["S7"],
      reviewerNotes: null,
    });
    // Edited item is pending re-confirmation -> N/A until confirmed
    expect(computeAccountabilityMetrics(report).formattedScore).toBe("N/A");

    report = setItemReviewStatus(report, "action", "A4", "confirmed");
    expect(computeAccountabilityMetrics(report).formattedScore).toBe("100%");
  });

  it("generates Smart Follow-Up questions strictly for confirmed missing tasks and removes them when resolved", () => {
    const customReport: MeetingReport = {
      ...ILLUSTRATIVE_SAMPLE_REPORT,
      actionItems: [
        {
          ...makeAction("A1", null, null, "confirmed"),
          task: "Complete checkout testing.",
          evidence: [{ segmentId: "S5", quote: "Need to test checkout" }],
        },
        {
          ...makeAction("A2", null, null, "pending"),
          task: "Unconfirmed task should not appear",
        },
        {
          ...makeAction("A3", null, null, "rejected"),
          task: "Rejected task should not appear",
        },
      ],
    };

    const questions = generateFollowUpQuestions(customReport);
    expect(questions).toHaveLength(2);
    expect(questions[0]).toMatchObject({
      missingField: "owner",
      question: "Who will complete checkout testing?",
      evidenceSegmentIds: ["S5"],
    });
    expect(questions[1]).toMatchObject({
      missingField: "deadline",
      question: "When should complete checkout testing be completed?",
      evidenceSegmentIds: ["S5"],
    });

    // Assigning an owner and re-confirming removes the missing-owner question
    let resolvedOwner = applyItemEdit(customReport, {
      sourceCategory: "action",
      itemId: "A1",
      targetCategory: "action",
      text: "Complete checkout testing.",
      owner: "Maya",
      deadline: null,
      evidenceSegmentIds: ["S5"],
      reviewerNotes: null,
    });
    resolvedOwner = setItemReviewStatus(
      resolvedOwner,
      "action",
      "A1",
      "confirmed",
    );
    const remaining = generateFollowUpQuestions(resolvedOwner);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]?.missingField).toBe("deadline");
  });

  it("builds Follow-Up Email Draft using confirmed outcomes only", () => {
    let report = setItemReviewStatus(
      ILLUSTRATIVE_SAMPLE_REPORT,
      "decision",
      "D1",
      "confirmed",
    );
    report = setItemReviewStatus(report, "action", "A1", "confirmed");
    report = setItemReviewStatus(report, "action", "A4", "confirmed");
    report = setItemReviewStatus(report, "unresolved" in report ? "decision" : "open_question", "U1", "confirmed");
    report = setItemReviewStatus(report, "decision", "D2", "rejected");

    const draft = buildFollowUpEmailDraft(report);
    expect(draft.subject).toContain(report.title);
    expect(draft.body).toContain("Upgrade the PDF export worker to version 3.2");
    expect(draft.body).toContain("David Park");
    expect(draft.body).toContain("Who will draft customer rollout email prior to launch?");
    // Rejected D2 and pending A2/A3 must not appear in email draft
    expect(draft.body).not.toContain("Ship v2.4 on Thursday");
    expect(draft.body).not.toContain("Update audit log screenshots");
  });

  it("detects explicit revised commitments and flags uncertain cross-speaker conflicts for human review", () => {
    const clearTranscript = processTranscriptInput(
      [
        "Ravi: I will finish on Monday.",
        "Ravi: Actually, I will complete it on Wednesday.",
      ].join("\n"),
    );
    expect(clearTranscript.ok).toBe(true);
    if (!clearTranscript.ok) return;

    const clearRevisions = detectRevisedCommitments(clearTranscript.segments);
    expect(clearRevisions).toHaveLength(1);
    expect(clearRevisions[0]).toMatchObject({
      speaker: "Ravi",
      originalSegmentId: "L001",
      originalDeadline: "Monday",
      revisedSegmentId: "L002",
      revisedDeadline: "Wednesday",
      uncertainConflict: false,
    });

    // Missing or conflicting speaker labels -> must flag uncertainConflict: true
    const ambiguousTranscript = processTranscriptInput(
      [
        "Ravi: I will finish on Monday.",
        "Maya: Actually, let's target Friday instead.",
      ].join("\n"),
    );
    expect(ambiguousTranscript.ok).toBe(true);
    if (!ambiguousTranscript.ok) return;

    const ambiguousRevisions = detectRevisedCommitments(
      ambiguousTranscript.segments,
    );
    expect(ambiguousRevisions).toHaveLength(1);
    expect(ambiguousRevisions[0]?.uncertainConflict).toBe(true);
  });
});
