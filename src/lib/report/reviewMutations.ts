import type {
  ActionItem,
  AiInterpretationOrSuggestion,
  EvidenceRef,
  ExplicitDecision,
  MeetingReport,
  OriginalAiItemSnapshot,
  ReviewerSuppliedField,
  ReviewStatus,
  TranscriptSegment,
  UnresolvedDiscussion,
} from "@/types/meeting";

export type ReviewCategory =
  | "decision"
  | "action"
  | "open_question"
  | "suggestion";

function buildEvidenceRefs(
  segmentIds: string[],
  segments: TranscriptSegment[],
): EvidenceRef[] {
  const segMap = new Map(segments.map((s) => [s.id, s]));
  return Array.from(new Set(segmentIds))
    .map((id) => segMap.get(id))
    .filter((seg): seg is TranscriptSegment => Boolean(seg))
    .map((seg) => ({ segmentId: seg.id, quote: seg.text }));
}

function getParticipants(
  segmentIds: string[],
  segments: TranscriptSegment[],
): string[] {
  const segMap = new Map(segments.map((s) => [s.id, s]));
  return Array.from(
    new Set(
      segmentIds
        .map((id) => segMap.get(id)?.speaker)
        .filter((s): s is string => Boolean(s)),
    ),
  );
}

function ensureSnapshot(report: MeetingReport): MeetingReport {
  if (report.originalAiSnapshot) return report;
  return {
    ...report,
    originalAiSnapshot: {
      capturedAt: report.createdAt,
      summarySections: report.summarySections,
      decisions: report.decisions,
      actionItems: report.actionItems,
      unresolvedDiscussions: report.unresolvedDiscussions,
      interpretationsAndSuggestions: report.interpretationsAndSuggestions,
    },
  };
}

export function setItemReviewStatus(
  rawReport: MeetingReport,
  category: ReviewCategory,
  itemId: string,
  status: ReviewStatus,
): MeetingReport {
  const report = ensureSnapshot(rawReport);
  const now = new Date().toISOString();

  if (category === "decision") {
    return {
      ...report,
      updatedAt: now,
      decisions: report.decisions.map((d) =>
        d.id === itemId ? { ...d, reviewStatus: status } : d,
      ),
    };
  }
  if (category === "action") {
    return {
      ...report,
      updatedAt: now,
      actionItems: report.actionItems.map((a) =>
        a.id === itemId ? { ...a, reviewStatus: status } : a,
      ),
    };
  }
  if (category === "open_question") {
    return {
      ...report,
      updatedAt: now,
      unresolvedDiscussions: report.unresolvedDiscussions.map((u) =>
        u.id === itemId ? { ...u, reviewStatus: status } : u,
      ),
    };
  }
  return {
    ...report,
    updatedAt: now,
    interpretationsAndSuggestions: report.interpretationsAndSuggestions.map(
      (s) => (s.id === itemId ? { ...s, reviewStatus: status } : s),
    ),
  };
}

export interface EditFindingInput {
  sourceCategory: ReviewCategory;
  itemId: string;
  targetCategory: ReviewCategory;
  text: string;
  owner: string | null;
  deadline: string | null;
  evidenceSegmentIds: string[];
  reviewerNotes: string | null;
}

export function applyItemEdit(
  rawReport: MeetingReport,
  input: EditFindingInput,
): MeetingReport {
  const report = ensureSnapshot(rawReport);
  const trimmedText = input.text.trim();
  const cleanOwner = input.owner?.trim() || null;
  const cleanDeadline = input.deadline?.trim() || null;
  const cleanNotes = input.reviewerNotes?.trim() || null;

  let existingOriginal: OriginalAiItemSnapshot | undefined;
  let existingProvenance: "ai" | "human" = "ai";

  if (input.sourceCategory === "decision") {
    const found = report.decisions.find((d) => d.id === input.itemId);
    if (!found) return report;
    existingProvenance = found.provenance ?? "ai";
    existingOriginal = found.originalAiExtraction ?? {
      category: "decision",
      text: found.statement,
      owner: found.madeBy,
      deadline: null,
      evidenceSegmentIds: found.evidence.map((e) => e.segmentId),
    };
  } else if (input.sourceCategory === "action") {
    const found = report.actionItems.find((a) => a.id === input.itemId);
    if (!found) return report;
    existingProvenance = found.provenance ?? "ai";
    existingOriginal = found.originalAiExtraction ?? {
      category: "action",
      text: found.task,
      owner: found.owner,
      deadline: found.deadline,
      evidenceSegmentIds: found.evidence.map((e) => e.segmentId),
    };
  } else if (input.sourceCategory === "open_question") {
    const found = report.unresolvedDiscussions.find(
      (u) => u.id === input.itemId,
    );
    if (!found) return report;
    existingProvenance = found.provenance ?? "ai";
    existingOriginal = found.originalAiExtraction ?? {
      category: "open_question",
      text: found.topic,
      owner: null,
      deadline: null,
      evidenceSegmentIds: found.evidence.map((e) => e.segmentId),
    };
  } else {
    const found = report.interpretationsAndSuggestions.find(
      (s) => s.id === input.itemId,
    );
    if (!found) return report;
    existingProvenance = found.provenance ?? "ai";
    existingOriginal = found.originalAiExtraction ?? {
      category: "suggestion",
      text: found.title,
      owner: null,
      deadline: null,
      evidenceSegmentIds: found.relatedSegmentIds,
    };
  }

  const suppliedFields: ReviewerSuppliedField[] = [];
  if (trimmedText !== existingOriginal.text) suppliedFields.push("text");
  if (input.targetCategory !== existingOriginal.category)
    suppliedFields.push("category");
  if (cleanOwner !== existingOriginal.owner) suppliedFields.push("owner");
  if (cleanDeadline !== existingOriginal.deadline)
    suppliedFields.push("deadline");

  const evidenceRefs = buildEvidenceRefs(
    input.evidenceSegmentIds,
    report.segments,
  );
  const effectiveEvidence =
    evidenceRefs.length > 0
      ? evidenceRefs
      : buildEvidenceRefs(existingOriginal.evidenceSegmentIds, report.segments);

  let nextDecisions = [...report.decisions];
  let nextActions = [...report.actionItems];
  let nextUnresolved = [...report.unresolvedDiscussions];
  let nextSuggestions = [...report.interpretationsAndSuggestions];

  const isReclassified = input.targetCategory !== input.sourceCategory;
  if (isReclassified) {
    nextDecisions = nextDecisions.filter((d) => d.id !== input.itemId);
    nextActions = nextActions.filter((a) => a.id !== input.itemId);
    nextUnresolved = nextUnresolved.filter((u) => u.id !== input.itemId);
    nextSuggestions = nextSuggestions.filter((s) => s.id !== input.itemId);
  }

  const newId = isReclassified
    ? `${input.targetCategory === "decision" ? "D" : input.targetCategory === "action" ? "A" : input.targetCategory === "open_question" ? "U" : "I"}-${crypto.randomUUID().slice(0, 6)}`
    : input.itemId;

  const sharedMeta = {
    provenance: existingProvenance,
    wasEdited: true,
    reviewerNotes: cleanNotes,
    reviewerSuppliedFields: suppliedFields,
    originalAiExtraction:
      existingProvenance === "ai" ? existingOriginal : undefined,
    // Requirement: After editing, require confirmation again
    reviewStatus: "pending" as const,
  };

  if (input.targetCategory === "decision") {
    const updated: ExplicitDecision = {
      id: newId,
      kind: "explicit_decision",
      statement: trimmedText,
      madeBy: cleanOwner,
      evidence: effectiveEvidence,
      ...sharedMeta,
    };
    if (isReclassified) {
      nextDecisions.push(updated);
    } else {
      nextDecisions = nextDecisions.map((d) =>
        d.id === input.itemId ? updated : d,
      );
    }
  } else if (input.targetCategory === "action") {
    const updated: ActionItem = {
      id: newId,
      task: trimmedText,
      owner: cleanOwner,
      deadline: cleanDeadline,
      missingOwner: cleanOwner === null,
      missingDeadline: cleanDeadline === null,
      priority: null,
      evidence: effectiveEvidence,
      ...sharedMeta,
    };
    if (isReclassified) {
      nextActions.push(updated);
    } else {
      nextActions = nextActions.map((a) =>
        a.id === input.itemId ? updated : a,
      );
    }
  } else if (input.targetCategory === "open_question") {
    const updated: UnresolvedDiscussion = {
      id: newId,
      topic: trimmedText,
      reason:
        cleanNotes ??
        "Marked as open question during reviewer verification.",
      participants: getParticipants(
        effectiveEvidence.map((e) => e.segmentId),
        report.segments,
      ),
      evidence: effectiveEvidence,
      ...sharedMeta,
    };
    if (isReclassified) {
      nextUnresolved.push(updated);
    } else {
      nextUnresolved = nextUnresolved.map((u) =>
        u.id === input.itemId ? updated : u,
      );
    }
  } else {
    const updated: AiInterpretationOrSuggestion = {
      id: newId,
      kind: "ai_suggestion",
      title: trimmedText,
      rationale:
        cleanNotes ??
        "Reviewed suggestion; requires explicit agreement before becoming a decision.",
      relatedSegmentIds: effectiveEvidence.map((e) => e.segmentId),
      ...sharedMeta,
    };
    if (isReclassified) {
      nextSuggestions.push(updated);
    } else {
      nextSuggestions = nextSuggestions.map((s) =>
        s.id === input.itemId ? updated : s,
      );
    }
  }

  return {
    ...report,
    updatedAt: new Date().toISOString(),
    decisions: nextDecisions,
    actionItems: nextActions,
    unresolvedDiscussions: nextUnresolved,
    interpretationsAndSuggestions: nextSuggestions,
  };
}

export interface AddManualItemInput {
  category: ReviewCategory;
  text: string;
  owner: string | null;
  deadline: string | null;
  evidenceSegmentIds: string[];
  reviewerNotes: string | null;
}

export function addManualItem(
  rawReport: MeetingReport,
  input: AddManualItemInput,
): MeetingReport {
  const report = ensureSnapshot(rawReport);
  const trimmedText = input.text.trim();
  const cleanOwner = input.owner?.trim() || null;
  const cleanDeadline = input.deadline?.trim() || null;
  const cleanNotes = input.reviewerNotes?.trim() || null;
  const evidenceRefs = buildEvidenceRefs(
    input.evidenceSegmentIds,
    report.segments,
  );

  const prefix =
    input.category === "decision"
      ? "HD"
      : input.category === "action"
        ? "HA"
        : input.category === "open_question"
          ? "HU"
          : "HS";
  const newId = `${prefix}-${crypto.randomUUID().slice(0, 6)}`;

  const suppliedFields: ReviewerSuppliedField[] = ["text", "category"];
  if (cleanOwner !== null) suppliedFields.push("owner");
  if (cleanDeadline !== null) suppliedFields.push("deadline");

  const humanMeta = {
    provenance: "human" as const,
    wasEdited: false,
    reviewerNotes: cleanNotes,
    reviewerSuppliedFields: suppliedFields,
    reviewStatus: "confirmed" as const,
  };

  if (input.category === "decision") {
    const item: ExplicitDecision = {
      id: newId,
      kind: "explicit_decision",
      statement: trimmedText,
      madeBy: cleanOwner,
      evidence: evidenceRefs,
      ...humanMeta,
    };
    return {
      ...report,
      updatedAt: new Date().toISOString(),
      decisions: [...report.decisions, item],
    };
  }

  if (input.category === "action") {
    const item: ActionItem = {
      id: newId,
      task: trimmedText,
      owner: cleanOwner,
      deadline: cleanDeadline,
      missingOwner: cleanOwner === null,
      missingDeadline: cleanDeadline === null,
      priority: null,
      evidence: evidenceRefs,
      ...humanMeta,
    };
    return {
      ...report,
      updatedAt: new Date().toISOString(),
      actionItems: [...report.actionItems, item],
    };
  }

  if (input.category === "open_question") {
    const item: UnresolvedDiscussion = {
      id: newId,
      topic: trimmedText,
      reason: cleanNotes ?? "Added manually during human review.",
      participants: getParticipants(
        evidenceRefs.map((e) => e.segmentId),
        report.segments,
      ),
      evidence: evidenceRefs,
      ...humanMeta,
    };
    return {
      ...report,
      updatedAt: new Date().toISOString(),
      unresolvedDiscussions: [...report.unresolvedDiscussions, item],
    };
  }

  const item: AiInterpretationOrSuggestion = {
    id: newId,
    kind: "ai_suggestion",
    title: trimmedText,
    rationale: cleanNotes ?? "Added manually by reviewer.",
    relatedSegmentIds: evidenceRefs.map((e) => e.segmentId),
    ...humanMeta,
  };
  return {
    ...report,
    updatedAt: new Date().toISOString(),
    interpretationsAndSuggestions: [
      ...report.interpretationsAndSuggestions,
      item,
    ],
  };
}

export function restoreItemFromSnapshot(
  rawReport: MeetingReport,
  category: ReviewCategory,
  itemId: string,
  original: OriginalAiItemSnapshot,
): MeetingReport {
  const report = ensureSnapshot(rawReport);
  const restored = applyItemEdit(report, {
    sourceCategory: category,
    itemId,
    targetCategory: original.category,
    text: original.text,
    owner: original.owner,
    deadline: original.deadline,
    evidenceSegmentIds: original.evidenceSegmentIds,
    reviewerNotes: null,
  });

  // Clear edited/supplied flags because we restored original AI values
  const clearFlags = <
    T extends {
      id: string;
      wasEdited?: boolean;
      reviewerSuppliedFields?: ReviewerSuppliedField[];
    },
  >(
    list: T[],
    matchText: string,
    getText: (x: T) => string,
  ): T[] =>
    list.map((entry) =>
      getText(entry) === matchText && entry.wasEdited
        ? { ...entry, wasEdited: false, reviewerSuppliedFields: [] }
        : entry,
    );

  if (original.category === "decision") {
    return {
      ...restored,
      decisions: clearFlags(
        restored.decisions,
        original.text,
        (d) => d.statement,
      ),
    };
  }
  if (original.category === "action") {
    return {
      ...restored,
      actionItems: clearFlags(
        restored.actionItems,
        original.text,
        (a) => a.task,
      ),
    };
  }
  if (original.category === "open_question") {
    return {
      ...restored,
      unresolvedDiscussions: clearFlags(
        restored.unresolvedDiscussions,
        original.text,
        (u) => u.topic,
      ),
    };
  }
  return {
    ...restored,
    interpretationsAndSuggestions: clearFlags(
      restored.interpretationsAndSuggestions,
      original.text,
      (s) => s.title,
    ),
  };
}
