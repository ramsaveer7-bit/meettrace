import type {
  ActionItem,
  AiInterpretationOrSuggestion,
  ExplicitDecision,
  MeetingReport,
  Provenance,
  ReviewerSuppliedField,
  ReviewStatus,
  SummarySection,
  UnresolvedDiscussion,
} from "@/types/meeting";

export interface ApprovedReportData {
  decisions: ExplicitDecision[];
  actionItems: ActionItem[];
  unresolvedDiscussions: UnresolvedDiscussion[];
  suggestions: AiInterpretationOrSuggestion[];
  missingActionItems: ActionItem[];
  identifiedParticipants: string[];
  reviewSummary: {
    totalFindings: number;
    confirmedCount: number;
    rejectedCount: number;
    pendingCount: number;
  };
}

interface ReviewableItemShape {
  id: string;
  reviewStatus: ReviewStatus;
  provenance?: Provenance;
  wasEdited?: boolean;
  reviewerSuppliedFields?: ReviewerSuppliedField[];
  reviewerNotes?: string | null;
}

function hasReviewerModification(item: ReviewableItemShape): boolean {
  return (
    item.reviewStatus !== "pending" ||
    Boolean(item.wasEdited) ||
    item.provenance === "human"
  );
}

export function extractApprovedReportData(
  report: MeetingReport,
): ApprovedReportData {
  const decisions = report.decisions.filter(
    (d) => d.reviewStatus === "confirmed",
  );
  const actionItems = report.actionItems.filter(
    (a) => a.reviewStatus === "confirmed",
  );
  const unresolvedDiscussions = report.unresolvedDiscussions.filter(
    (u) => u.reviewStatus === "confirmed",
  );
  const suggestions = report.interpretationsAndSuggestions.filter(
    (s) => s.reviewStatus === "confirmed",
  );

  const missingActionItems = actionItems.filter(
    (a) => a.missingOwner || a.missingDeadline,
  );

  const participantSet = new Set<string>();
  for (const seg of report.segments) {
    if (seg.speaker) participantSet.add(seg.speaker);
  }

  const allItems: ReviewableItemShape[] = [
    ...report.decisions,
    ...report.actionItems,
    ...report.unresolvedDiscussions,
    ...report.interpretationsAndSuggestions,
  ];

  const totalFindings = allItems.length;
  const confirmedCount = allItems.filter(
    (item) => item.reviewStatus === "confirmed",
  ).length;
  const rejectedCount = allItems.filter(
    (item) => item.reviewStatus === "rejected",
  ).length;
  const pendingCount = totalFindings - confirmedCount - rejectedCount;

  return {
    decisions,
    actionItems,
    unresolvedDiscussions,
    suggestions,
    missingActionItems,
    identifiedParticipants: Array.from(participantSet),
    reviewSummary: {
      totalFindings,
      confirmedCount,
      rejectedCount,
      pendingCount,
    },
  };
}

export function computeApprovedDigest(report: MeetingReport): string {
  const approved = extractApprovedReportData(report);
  return JSON.stringify({
    decisions: approved.decisions.map((d) => ({
      id: d.id,
      statement: d.statement,
      madeBy: d.madeBy,
      evidence: d.evidence.map((e) => e.segmentId),
      provenance: d.provenance,
      reviewerSuppliedFields: d.reviewerSuppliedFields,
    })),
    actionItems: approved.actionItems.map((a) => ({
      id: a.id,
      task: a.task,
      owner: a.owner,
      deadline: a.deadline,
      evidence: a.evidence.map((e) => e.segmentId),
      provenance: a.provenance,
      reviewerSuppliedFields: a.reviewerSuppliedFields,
    })),
    unresolvedDiscussions: approved.unresolvedDiscussions.map((u) => ({
      id: u.id,
      topic: u.topic,
      reason: u.reason,
      evidence: u.evidence.map((e) => e.segmentId),
      provenance: u.provenance,
    })),
    suggestions: approved.suggestions.map((s) => ({
      id: s.id,
      title: s.title,
      rationale: s.rationale,
      evidence: s.relatedSegmentIds,
      provenance: s.provenance,
    })),
    counts: approved.reviewSummary,
  });
}

export function isReportOutdated(report: MeetingReport): boolean {
  const currentDigest = computeApprovedDigest(report);
  if (report.generationMeta.approvedDigest) {
    return report.generationMeta.approvedDigest !== currentDigest;
  }

  if (report.generationMeta.regeneratedCount > 0) {
    // Legacy regenerated report without stored digest
    return false;
  }

  // Initial report before any regeneration becomes outdated once any finding is reviewed/edited/added
  const allItems: ReviewableItemShape[] = [
    ...report.decisions,
    ...report.actionItems,
    ...report.unresolvedDiscussions,
    ...report.interpretationsAndSuggestions,
  ];
  return allItems.some(hasReviewerModification);
}

export function buildExecutiveSummaryLines(report: MeetingReport): string[] {
  const approved = extractApprovedReportData(report);
  const { reviewSummary } = approved;

  if (reviewSummary.confirmedCount === 0) {
    return [
      `Review status: ${reviewSummary.totalFindings} total finding(s) extracted (${reviewSummary.pendingCount} pending confirmation, ${reviewSummary.rejectedCount} rejected). Confirm approved findings in the workspace and regenerate to populate report outcomes.`,
    ];
  }

  const lines: string[] = [
    `Reviewer-approved outcomes for "${report.title}": ${approved.decisions.length} confirmed decision(s), ${approved.actionItems.length} confirmed action item(s), ${approved.unresolvedDiscussions.length} approved open question(s), and ${approved.suggestions.length} approved non-binding suggestion(s).`,
  ];

  if (approved.missingActionItems.length > 0) {
    const missingOwners = approved.actionItems.filter(
      (a) => a.missingOwner,
    ).length;
    const missingDeadlines = approved.actionItems.filter(
      (a) => a.missingDeadline,
    ).length;
    lines.push(
      `Accountability notice: ${approved.missingActionItems.length} confirmed action item(s) still require clarification (${missingOwners} missing owner, ${missingDeadlines} missing deadline).`,
    );
  } else if (approved.actionItems.length > 0) {
    lines.push(
      "All confirmed action items have assigned responsible owners and deadlines.",
    );
  }

  return lines;
}

export function regenerateReportFromReviewedItems(
  report: MeetingReport,
): MeetingReport {
  const approved = extractApprovedReportData(report);
  const summarySections: SummarySection[] = [];

  if (approved.decisions.length > 0) {
    summarySections.push({
      heading: "Confirmed Decisions",
      bullets: approved.decisions.map((d) => ({
        text: d.madeBy ? `${d.statement} (Agreed by: ${d.madeBy})` : d.statement,
        segmentIds: d.evidence.map((e) => e.segmentId),
      })),
    });
  }

  if (approved.actionItems.length > 0) {
    summarySections.push({
      heading: "Confirmed Action Items",
      bullets: approved.actionItems.map((a) => {
        const ownerPart = a.owner
          ? `Owner: ${a.owner}${a.reviewerSuppliedFields?.includes("owner") ? " [Reviewer-supplied]" : ""}`
          : "Needs owner";
        const deadlinePart = a.deadline
          ? `Deadline: ${a.deadline}${a.reviewerSuppliedFields?.includes("deadline") ? " [Reviewer-supplied · not spoken in meeting]" : ""}`
          : "Needs deadline";
        return {
          text: `${a.task} — ${ownerPart} · ${deadlinePart}`,
          segmentIds: a.evidence.map((e) => e.segmentId),
        };
      }),
    });
  }

  if (approved.unresolvedDiscussions.length > 0) {
    summarySections.push({
      heading: "Approved Unresolved Discussions",
      bullets: approved.unresolvedDiscussions.map((u) => ({
        text: u.topic,
        segmentIds: u.evidence.map((e) => e.segmentId),
      })),
    });
  }

  if (approved.suggestions.length > 0) {
    summarySections.push({
      heading: "Approved Suggestions (Non-Binding)",
      bullets: approved.suggestions.map((s) => ({
        text: s.title,
        segmentIds: s.relatedSegmentIds,
      })),
    });
  }

  const nowIso = new Date().toISOString();
  const approvedDigest = computeApprovedDigest(report);

  return {
    ...report,
    updatedAt: nowIso,
    summarySections,
    generationMeta: {
      ...report.generationMeta,
      regeneratedCount: report.generationMeta.regeneratedCount + 1,
      lastRegeneratedAt: nowIso,
      approvedDigest,
    },
  };
}
