import { describe, expect, it } from "vitest";
import { POST as regeneratePost } from "@/app/api/regenerate/route";
import {
  SAMPLE_MEETING_TITLE,
  SAMPLE_MEETING_TRANSCRIPT,
} from "@/data/sampleMeeting";
import { buildValidatedAnalysisResult } from "@/lib/ai/postprocess";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { exportReportAsMarkdown } from "@/lib/report/export";
import {
  extractApprovedReportData,
  isReportOutdated,
  regenerateReportFromReviewedItems,
} from "@/lib/report/regenerate";
import {
  applyItemEdit,
  setItemReviewStatus,
} from "@/lib/report/reviewMutations";
import type { MeetingReport } from "@/types/meeting";

function buildReviewedSampleReport(): MeetingReport {
  const parsed = processTranscriptInput(SAMPLE_MEETING_TRANSCRIPT);
  if (!parsed.ok) {
    throw new Error("Expected sample transcript to parse cleanly.");
  }

  let report = buildValidatedAnalysisResult({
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

  // Confirm decision D1 and Ravi's action item A1
  report = setItemReviewStatus(report, "decision", "D1", "confirmed");
  report = setItemReviewStatus(report, "action", "A1", "confirmed");

  // Confirm A2 ("Test the checkout flow") while preserving its Needs owner & Needs deadline gaps
  report = setItemReviewStatus(report, "action", "A2", "confirmed");

  // Add reviewer-supplied deadline to Dev's action item A3 and confirm it
  report = applyItemEdit(report, {
    sourceCategory: "action",
    itemId: "A3",
    targetCategory: "action",
    text: "Update the help page",
    owner: "Dev",
    deadline: "20 January 2027",
    evidenceSegmentIds: ["L006"],
    reviewerNotes: "Deadline assigned during post-meeting review.",
  });
  report = setItemReviewStatus(report, "action", "A3", "confirmed");

  // Reject Stripe suggestion (I1), and leave open question (U1) pending/unconfirmed
  report = setItemReviewStatus(report, "suggestion", "I1", "rejected");

  return report;
}

describe("Stage 7 Final Approved Report Generation & Outdated Guard", () => {
  it("generates report strictly from approved findings, preserves missing metadata, marks reviewer-supplied fields, and resolves all evidence links", () => {
    const reviewed = buildReviewedSampleReport();
    // Before regeneration, report is marked outdated due to review modifications
    expect(isReportOutdated(reviewed)).toBe(true);

    const regenerated = regenerateReportFromReviewedItems(reviewed);
    expect(isReportOutdated(regenerated)).toBe(false);
    expect(regenerated.generationMeta.regeneratedCount).toBe(1);

    const approved = extractApprovedReportData(regenerated);
    expect(approved.identifiedParticipants).toEqual(["Maya", "Ravi", "Dev"]);
    expect(approved.decisions).toHaveLength(1);
    expect(approved.actionItems).toHaveLength(3);
    // U1 stayed pending, I1 was rejected -> both excluded from approved report
    expect(approved.unresolvedDiscussions).toHaveLength(0);
    expect(approved.suggestions).toHaveLength(0);
    // Review counts reflect all 6 findings accurately
    expect(approved.reviewSummary).toEqual({
      totalFindings: 6,
      confirmedCount: 4,
      rejectedCount: 1,
      pendingCount: 1,
    });

    // Every cited segment ID in approved findings resolves in report.segments
    const segIds = new Set(regenerated.segments.map((s) => s.id));
    for (const d of approved.decisions) {
      expect(d.evidence.every((e) => segIds.has(e.segmentId))).toBe(true);
    }
    for (const a of approved.actionItems) {
      expect(a.evidence.every((e) => segIds.has(e.segmentId))).toBe(true);
    }

    const md = exportReportAsMarkdown(regenerated);
    expect(md).toContain("# MeetTrace AI — Meeting Report");
    expect(md).toContain("**Identified Participants:** Maya, Ravi, Dev");
    expect(md).toContain("## 1. Executive Summary");
    expect(md).toContain("## 2. Confirmed Decisions");
    expect(md).toContain("Keep the current payment provider for now");
    expect(md).toContain("## 3. Action Items");
    expect(md).toContain("Test the checkout flow");
    expect(md).toContain("Needs owner");
    expect(md).toContain("Needs deadline");
    expect(md).toContain("20 January 2027 (Reviewer-supplied · not spoken)");
    // Rejected suggestion & unconfirmed open question must NOT leak into approved content
    expect(md).not.toContain("Maybe switch to Stripe");
    expect(md).not.toContain("**U1 [Confirmed]");
    // Evidence Appendix & Review Summary contain full citations & counts
    expect(md).toContain("## 7. Evidence Appendix");
    expect(md).toContain("| [L004] | 00:00:18 | Ravi |");
    expect(md).toContain("## 8. Review Summary");
    expect(md).toContain("- **Confirmed Findings Included:** 4");
    expect(md).toContain("- **Rejected Count (Excluded):** 1");
    expect(md).toContain("- **Pending Review Count (Excluded):** 1");
  });

  it("marks report as outdated whenever confirmed findings are modified and clears outdated state after /api/regenerate", async () => {
    const reviewed = buildReviewedSampleReport();
    const initialRegen = regenerateReportFromReviewedItems(reviewed);
    expect(isReportOutdated(initialRegen)).toBe(false);

    // Reviewer edits a confirmed item -> edit resets to pending, confirmed items changed -> outdated becomes true!
    const modifiedAfterRegen = applyItemEdit(initialRegen, {
      sourceCategory: "action",
      itemId: "A1",
      targetCategory: "action",
      text: "Send revised launch budget spreadsheet",
      owner: "Ravi",
      deadline: "15 January 2027",
      evidenceSegmentIds: ["L004"],
      reviewerNotes: "Clarified deliverable format.",
    });
    expect(isReportOutdated(modifiedAfterRegen)).toBe(true);

    // Re-confirm the edited item -> still outdated until Regenerate Report is run
    const reconfirmed = setItemReviewStatus(
      modifiedAfterRegen,
      "action",
      "A1",
      "confirmed",
    );
    expect(isReportOutdated(reconfirmed)).toBe(true);

    // Call /api/regenerate to rebuild report from updated approved data
    const req = new Request("http://localhost:3000/api/regenerate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report: reconfirmed }),
    });
    const res = await regeneratePost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; report: MeetingReport };
    expect(json.ok).toBe(true);
    expect(isReportOutdated(json.report)).toBe(false);
    expect(json.report.generationMeta.regeneratedCount).toBe(2);

    const md = exportReportAsMarkdown(json.report);
    expect(md).toContain("Send revised launch budget spreadsheet");
  });
});
