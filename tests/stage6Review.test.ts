import { describe, expect, it } from "vitest";
import {
  SAMPLE_MEETING_TITLE,
  SAMPLE_MEETING_TRANSCRIPT,
} from "../src/data/sampleMeeting";
import { buildValidatedAnalysisResult } from "../src/lib/ai/postprocess";
import { processTranscriptInput } from "../src/lib/parsers/transcript";
import {
  exportReportAsJson,
  parseImportedReportJson,
} from "../src/lib/report/export";
import {
  addManualItem,
  applyItemEdit,
  restoreItemFromSnapshot,
  setItemReviewStatus,
} from "../src/lib/report/reviewMutations";

function createSampleAnalyzedReport() {
  const parsed = processTranscriptInput(SAMPLE_MEETING_TRANSCRIPT);
  if (!parsed.ok) {
    throw new Error("Expected sample transcript to parse.");
  }

  return buildValidatedAnalysisResult({
    title: SAMPLE_MEETING_TITLE,
    meetingDate: "2027-01-10",
    model: "gemini-3.5-flash-lite",
    provider: "google-genai",
    promptVersion: "v1.2-evidence-trace",
    segments: parsed.segments,
    speakers: parsed.speakers,
    extraction: {
      items: [
        {
          kind: "suggestion",
          text: "Maybe switch to Stripe",
          owner: null,
          deadlineText: null,
          evidenceLineIds: ["L001"],
          ownerLineId: null,
          deadlineLineId: null,
        },
        {
          kind: "decision",
          text: "Keep the current payment provider for now",
          owner: "Ravi",
          deadlineText: null,
          evidenceLineIds: ["L002", "L003"],
          ownerLineId: "L002",
          deadlineLineId: null,
        },
        {
          kind: "action",
          text: "Send the revised budget",
          owner: "Ravi",
          deadlineText: "15 January 2027",
          evidenceLineIds: ["L004"],
          ownerLineId: "L004",
          deadlineLineId: "L004",
        },
        {
          kind: "action",
          text: "Test the checkout flow",
          owner: null,
          deadlineText: null,
          evidenceLineIds: ["L005"],
          ownerLineId: null,
          deadlineLineId: null,
        },
        {
          kind: "action",
          text: "Update the help page",
          owner: "Dev",
          deadlineText: null,
          evidenceLineIds: ["L006"],
          ownerLineId: "L006",
          deadlineLineId: null,
        },
        {
          kind: "open_question",
          text: "Do we need legal approval?",
          owner: null,
          deadlineText: null,
          evidenceLineIds: ["L007"],
          ownerLineId: null,
          deadlineLineId: null,
        },
      ],
    },
  }).report;
}

describe("Stage 6 Human-in-the-Loop Review & Session Persistence", () => {
  it("completes the full 9-step Stage 6 review scenario while preserving original AI extraction", () => {
    // 1. Analyze the sample meeting -> initial pending status + frozen originalAiSnapshot
    const initialReport = createSampleAnalyzedReport();
    expect(initialReport.originalAiSnapshot).toBeDefined();
    expect(initialReport.actionItems).toHaveLength(3);
    expect(
      initialReport.actionItems.every((a) => a.reviewStatus === "pending"),
    ).toBe(true);

    const raviAction = initialReport.actionItems.find((a) => a.owner === "Ravi");
    const devAction = initialReport.actionItems.find((a) => a.owner === "Dev");
    const checkoutAction = initialReport.actionItems.find((a) =>
      a.task.toLowerCase().includes("checkout"),
    );
    const stripeSuggestion = initialReport.interpretationsAndSuggestions[0];

    expect(raviAction).toBeDefined();
    expect(devAction).toBeDefined();
    expect(checkoutAction).toBeDefined();
    expect(stripeSuggestion).toBeDefined();
    if (!raviAction || !devAction || !checkoutAction || !stripeSuggestion) return;

    // 2. Confirm Ravi's action item
    let report = setItemReviewStatus(
      initialReport,
      "action",
      raviAction.id,
      "confirmed",
    );

    // 3. Add a deadline to Dev's action item -> edit resets to pending, requiring confirmation again
    report = applyItemEdit(report, {
      sourceCategory: "action",
      itemId: devAction.id,
      targetCategory: "action",
      text: devAction.task,
      owner: devAction.owner,
      deadline: "20 January 2027",
      evidenceSegmentIds: devAction.evidence.map((e) => e.segmentId),
      reviewerNotes: "Scheduled with Dev after standup.",
    });

    const editedDev = report.actionItems.find((a) => a.id === devAction.id);
    expect(editedDev?.reviewStatus).toBe("pending");
    expect(editedDev?.wasEdited).toBe(true);
    expect(editedDev?.deadline).toBe("20 January 2027");
    expect(editedDev?.missingDeadline).toBe(false);
    expect(editedDev?.reviewerSuppliedFields).toContain("deadline");

    // Re-confirm Dev's edited item
    report = setItemReviewStatus(report, "action", devAction.id, "confirmed");

    // 4. Assign an owner to the checkout task & confirm it
    report = applyItemEdit(report, {
      sourceCategory: "action",
      itemId: checkoutAction.id,
      targetCategory: "action",
      text: checkoutAction.task,
      owner: "Maya",
      deadline: null,
      evidenceSegmentIds: checkoutAction.evidence.map((e) => e.segmentId),
      reviewerNotes: "Maya raised this gap and volunteered to verify QA.",
    });
    expect(
      report.actionItems.find((a) => a.id === checkoutAction.id)?.reviewStatus,
    ).toBe("pending");
    report = setItemReviewStatus(
      report,
      "action",
      checkoutAction.id,
      "confirmed",
    );

    // 5. Reject the Stripe suggestion
    report = setItemReviewStatus(
      report,
      "suggestion",
      stripeSuggestion.id,
      "rejected",
    );

    // 6. Save the session as JSON & 7. Reopen saved JSON
    const savedJson = exportReportAsJson(report);
    const reopened = parseImportedReportJson(savedJson);
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;

    // 8. Verify all review changes remain intact after reopening
    const reloadedRavi = reopened.report.actionItems.find(
      (a) => a.id === raviAction.id,
    );
    const reloadedDev = reopened.report.actionItems.find(
      (a) => a.id === devAction.id,
    );
    const reloadedCheckout = reopened.report.actionItems.find(
      (a) => a.id === checkoutAction.id,
    );
    const reloadedStripe = reopened.report.interpretationsAndSuggestions.find(
      (s) => s.id === stripeSuggestion.id,
    );

    expect(reloadedRavi?.reviewStatus).toBe("confirmed");
    expect(reloadedDev?.reviewStatus).toBe("confirmed");
    expect(reloadedDev?.deadline).toBe("20 January 2027");
    expect(reloadedDev?.reviewerSuppliedFields).toContain("deadline");
    expect(reloadedDev?.reviewerNotes).toBe(
      "Scheduled with Dev after standup.",
    );

    expect(reloadedCheckout?.reviewStatus).toBe("confirmed");
    expect(reloadedCheckout?.owner).toBe("Maya");
    expect(reloadedCheckout?.missingOwner).toBe(false);
    expect(reloadedCheckout?.reviewerSuppliedFields).toContain("owner");

    expect(reloadedStripe?.reviewStatus).toBe("rejected");

    // 9. Verify original AI extraction is preserved unmodified on both snapshot and items
    const snapshotDev = reopened.report.originalAiSnapshot?.actionItems.find(
      (a) => a.id === devAction.id,
    );
    const snapshotCheckout =
      reopened.report.originalAiSnapshot?.actionItems.find(
        (a) => a.id === checkoutAction.id,
      );
    expect(snapshotDev?.deadline).toBeNull();
    expect(snapshotDev?.reviewStatus).toBe("pending");
    expect(reloadedDev?.originalAiExtraction?.deadline).toBeNull();

    expect(snapshotCheckout?.owner).toBeNull();
    expect(reloadedCheckout?.originalAiExtraction?.owner).toBeNull();
  });

  it("supports reclassifying a suggestion into a decision and restoring original AI extraction", () => {
    const initial = createSampleAnalyzedReport();
    const suggestion = initial.interpretationsAndSuggestions[0];
    expect(suggestion).toBeDefined();
    if (!suggestion) return;

    const reclassified = applyItemEdit(initial, {
      sourceCategory: "suggestion",
      itemId: suggestion.id,
      targetCategory: "decision",
      text: "Switch checkout processor to Stripe in Q2",
      owner: "Maya",
      deadline: null,
      evidenceSegmentIds: ["L001"],
      reviewerNotes: "Promoted from suggestion during executive review.",
    });

    expect(reclassified.interpretationsAndSuggestions).toHaveLength(0);
    expect(reclassified.decisions).toHaveLength(2);

    const promoted = reclassified.decisions.find((d) =>
      d.statement.includes("Stripe"),
    );
    expect(promoted).toBeDefined();
    expect(promoted?.reviewStatus).toBe("pending");
    expect(promoted?.wasEdited).toBe(true);
    expect(promoted?.reviewerSuppliedFields).toContain("category");
    expect(promoted?.originalAiExtraction?.category).toBe("suggestion");
    expect(promoted?.originalAiExtraction?.text).toBe(suggestion.title);

    if (!promoted?.originalAiExtraction) return;
    const restored = restoreItemFromSnapshot(
      reclassified,
      "decision",
      promoted.id,
      promoted.originalAiExtraction,
    );
    expect(restored.decisions).toHaveLength(1);
    expect(restored.interpretationsAndSuggestions).toHaveLength(1);
    expect(restored.interpretationsAndSuggestions[0]?.title).toBe(
      suggestion.title,
    );
    expect(restored.interpretationsAndSuggestions[0]?.wasEdited).toBe(false);
  });

  it("creates human-provenance manual items anchored to selected evidence", () => {
    const initial = createSampleAnalyzedReport();
    const updated = addManualItem(initial, {
      category: "action",
      text: "Share legal checklist before sign-off",
      owner: "Maya",
      deadline: null,
      evidenceSegmentIds: ["L007"],
      reviewerNotes: "Follow-up task added manually.",
    });

    expect(updated.actionItems).toHaveLength(initial.actionItems.length + 1);
    const added = updated.actionItems[updated.actionItems.length - 1];
    expect(added?.provenance).toBe("human");
    expect(added?.reviewStatus).toBe("confirmed");
    expect(added?.missingOwner).toBe(false);
    expect(added?.missingDeadline).toBe(true);
    expect(added?.evidence.map((e) => e.segmentId)).toEqual(["L007"]);
  });

  it("rejects imported session JSON with nonexistent evidence references", () => {
    const initial = createSampleAnalyzedReport();
    const tampered = JSON.parse(exportReportAsJson(initial)) as typeof initial;
    if (tampered.actionItems[0]?.evidence[0]) {
      tampered.actionItems[0].evidence[0].segmentId = "L999";
    }

    const result = parseImportedReportJson(JSON.stringify(tampered));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain("L999");
    }
  });
});
