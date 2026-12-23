import {
  validateDeadlineSupport,
  validateEvidenceLineIds,
  validateOwnerSupport,
} from "@/lib/ai/evidenceVerifier";
import { AiProviderError } from "@/lib/ai/provider";
import {
  GeminiExtractionResponseSchema,
  type AnalyzeSuccessResponse,
  type ExtractionValidationSummary,
  type GeminiExtractionResponse,
  type MissingInformationEntry,
  type ValidatedExtractedItem,
} from "@/lib/validation/analysis";
import type { ParsedTranscriptSegment } from "@/lib/validation/transcript";
import type {
  ActionItem,
  AiInterpretationOrSuggestion,
  EvidenceRef,
  ExplicitDecision,
  MeetingReport,
  SummarySection,
  UnresolvedDiscussion,
} from "@/types/meeting";

function stripJsonCodeFence(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch?.[1]?.trim() ?? trimmed;
}

export function parseAndValidateExtractionJson(
  rawText: string,
): GeminiExtractionResponse {
  const cleaned = stripJsonCodeFence(rawText);
  if (!cleaned) {
    throw new AiProviderError(
      "EMPTY_RESPONSE",
      "AI provider returned an empty JSON payload.",
      502,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    throw new AiProviderError(
      "MALFORMED_JSON",
      "AI provider returned malformed JSON that could not be parsed.",
      502,
    );
  }

  const zodResult = GeminiExtractionResponseSchema.safeParse(parsedJson);
  if (!zodResult.success) {
    throw new AiProviderError(
      "SCHEMA_VALIDATION_FAILED",
      "AI output did not match the required structured extraction schema.",
      502,
    );
  }

  return zodResult.data;
}

function makeEvidenceRefs(
  lineIds: string[],
  segmentMap: Map<string, ParsedTranscriptSegment>,
): EvidenceRef[] {
  // Rule 3 & 4: Always retrieve quotations directly from original transcript lines
  return lineIds
    .map((id) => segmentMap.get(id))
    .filter((seg): seg is ParsedTranscriptSegment => Boolean(seg))
    .map((seg) => ({
      segmentId: seg.id,
      quote: seg.text,
    }));
}

export function buildValidatedAnalysisResult(params: {
  title: string;
  meetingDate: string;
  model: string;
  provider: string;
  promptVersion: string;
  segments: ParsedTranscriptSegment[];
  speakers: string[];
  extraction: GeminiExtractionResponse;
}): AnalyzeSuccessResponse {
  const segmentMap = new Map<string, ParsedTranscriptSegment>(
    params.segments.map((seg) => [seg.id, seg]),
  );

  const items: ValidatedExtractedItem[] = [];
  const seenKeys = new Set<string>();

  let skippedInvalidFindings = 0;
  let clearedUnsupportedOwners = 0;
  let clearedUnsupportedDeadlines = 0;
  let deduplicatedFindings = 0;
  const skippedReasons: string[] = [];

  for (const rawItem of params.extraction.items) {
    // Rule 1 & 2: Verify every evidenceLineId exists; reject findings with nonexistent refs
    const lineCheck = validateEvidenceLineIds(
      rawItem.evidenceLineIds,
      segmentMap,
    );
    if (!lineCheck.valid) {
      skippedInvalidFindings += 1;
      const reason =
        lineCheck.invalidIds.length > 0
          ? `Rejected ${rawItem.kind} referencing nonexistent line ID(s): ${lineCheck.invalidIds.join(", ")}`
          : `Rejected ${rawItem.kind} with empty evidenceLineIds`;
      skippedReasons.push(reason);
      continue;
    }

    const dedupeKey = `${rawItem.kind}::${rawItem.text.toLowerCase().replace(/\s+/g, " ")}`;
    if (seenKeys.has(dedupeKey)) {
      deduplicatedFindings += 1;
      continue;
    }
    seenKeys.add(dedupeKey);

    const citedSegments = lineCheck.validIds
      .map((id) => segmentMap.get(id))
      .filter((seg): seg is ParsedTranscriptSegment => Boolean(seg));

    // Rule 5, 7, 10, 11: Validate owner references and transcript support
    const ownerValidation = validateOwnerSupport({
      rawOwner: rawItem.owner,
      rawOwnerLineId: rawItem.ownerLineId,
      citedSegments,
      kind: rawItem.kind,
    });
    if (ownerValidation.cleared) {
      clearedUnsupportedOwners += 1;
    }

    // Rule 6, 7, 10, 12: Validate deadline references and preserved wording
    const deadlineValidation = validateDeadlineSupport({
      rawDeadline: rawItem.deadlineText,
      rawDeadlineLineId: rawItem.deadlineLineId,
      citedSegments,
    });
    if (deadlineValidation.cleared) {
      clearedUnsupportedDeadlines += 1;
    }

    const isAction = rawItem.kind === "action";

    items.push({
      id: `EX${String(items.length + 1).padStart(3, "0")}`,
      kind: rawItem.kind,
      text: rawItem.text,
      owner: ownerValidation.owner,
      deadlineText: deadlineValidation.deadlineText,
      missingOwner: isAction ? ownerValidation.owner === null : false,
      missingDeadline: isAction ? deadlineValidation.deadlineText === null : false,
      evidenceLineIds: lineCheck.validIds,
      ownerLineId: ownerValidation.ownerLineId,
      deadlineLineId: deadlineValidation.deadlineLineId,
    });
  }

  const validationSummary: ExtractionValidationSummary = {
    totalRawFindings: params.extraction.items.length,
    acceptedFindings: items.length,
    skippedInvalidFindings,
    clearedUnsupportedOwners,
    clearedUnsupportedDeadlines,
    deduplicatedFindings,
    skippedReasons,
  };

  const missingInformation: MissingInformationEntry[] = items
    .filter(
      (item) =>
        item.kind === "action" && (item.missingOwner || item.missingDeadline),
    )
    .map((item) => ({
      itemId: item.id,
      task: item.text,
      missingOwner: item.missingOwner,
      missingDeadline: item.missingDeadline,
      evidenceLineIds: item.evidenceLineIds,
    }));

  const decisions: ExplicitDecision[] = [];
  const actionItems: ActionItem[] = [];
  const unresolvedDiscussions: UnresolvedDiscussion[] = [];
  const interpretationsAndSuggestions: AiInterpretationOrSuggestion[] = [];

  for (const item of items) {
    const evidence = makeEvidenceRefs(item.evidenceLineIds, segmentMap);
    if (evidence.length === 0) continue;

    if (item.kind === "decision") {
      decisions.push({
        id: `D${decisions.length + 1}`,
        kind: "explicit_decision",
        statement: item.text,
        madeBy: item.owner,
        evidence,
        reviewStatus: "pending",
        provenance: "ai",
        wasEdited: false,
        reviewerNotes: null,
        reviewerSuppliedFields: [],
        originalAiExtraction: {
          category: "decision",
          text: item.text,
          owner: item.owner,
          deadline: null,
          evidenceSegmentIds: item.evidenceLineIds,
        },
      });
    } else if (item.kind === "action") {
      actionItems.push({
        id: `A${actionItems.length + 1}`,
        task: item.text,
        owner: item.owner,
        deadline: item.deadlineText,
        missingOwner: item.missingOwner,
        missingDeadline: item.missingDeadline,
        priority: null,
        evidence,
        reviewStatus: "pending",
        provenance: "ai",
        wasEdited: false,
        reviewerNotes: null,
        reviewerSuppliedFields: [],
        originalAiExtraction: {
          category: "action",
          text: item.text,
          owner: item.owner,
          deadline: item.deadlineText,
          evidenceSegmentIds: item.evidenceLineIds,
        },
      });
    } else if (item.kind === "open_question") {
      const participants = Array.from(
        new Set(
          item.evidenceLineIds
            .map((id) => segmentMap.get(id)?.speaker)
            .filter((s): s is string => Boolean(s)),
        ),
      );
      unresolvedDiscussions.push({
        id: `U${unresolvedDiscussions.length + 1}`,
        topic: item.text,
        reason: "Flagged as unresolved in transcript.",
        participants,
        evidence,
        reviewStatus: "pending",
        provenance: "ai",
        wasEdited: false,
        reviewerNotes: null,
        reviewerSuppliedFields: [],
        originalAiExtraction: {
          category: "open_question",
          text: item.text,
          owner: null,
          deadline: null,
          evidenceSegmentIds: item.evidenceLineIds,
        },
      });
    } else {
      interpretationsAndSuggestions.push({
        id: `I${interpretationsAndSuggestions.length + 1}`,
        kind: "ai_suggestion",
        title: item.text,
        rationale:
          "Tentative suggestion raised in conversation; requires explicit decision or confirmation.",
        relatedSegmentIds: item.evidenceLineIds,
        reviewStatus: "pending",
        provenance: "ai",
        wasEdited: false,
        reviewerNotes: null,
        reviewerSuppliedFields: [],
        originalAiExtraction: {
          category: "suggestion",
          text: item.text,
          owner: null,
          deadline: null,
          evidenceSegmentIds: item.evidenceLineIds,
        },
      });
    }
  }

  const summaryText =
    params.extraction.summary?.trim() ||
    `Analyzed ${params.segments.length} transcript segments: ${decisions.length} decision(s), ${actionItems.length} action item(s), ${unresolvedDiscussions.length} open question(s), and ${interpretationsAndSuggestions.length} suggestion(s).`;

  const summaryBullets: SummarySection["bullets"] = [
    ...decisions.map((d) => ({
      text: `Decision: ${d.statement}`,
      segmentIds: d.evidence.map((e) => e.segmentId),
    })),
    ...actionItems.map((a) => ({
      text: `Action: ${a.task}${a.owner ? ` (Owner: ${a.owner})` : " (Needs owner)"}${a.deadline ? ` — Due: ${a.deadline}` : " (Needs deadline)"}`,
      segmentIds: a.evidence.map((e) => e.segmentId),
    })),
    ...unresolvedDiscussions.map((u) => ({
      text: `Open Question: ${u.topic}`,
      segmentIds: u.evidence.map((e) => e.segmentId),
    })),
  ];

  const summarySections: SummarySection[] =
    summaryBullets.length > 0
      ? [
          {
            heading: "Extracted Outcomes & Open Items",
            bullets: summaryBullets,
          },
        ]
      : [];

  const nowIso = new Date().toISOString();
  const reportId = `mtg-${params.meetingDate}-${crypto.randomUUID().slice(0, 8)}`;

  const report: MeetingReport = {
    id: reportId,
    title: params.title,
    createdAt: `${params.meetingDate}T00:00:00.000Z`,
    updatedAt: nowIso,
    sourceType: "transcript",
    segments: params.segments,
    summarySections,
    decisions,
    actionItems,
    unresolvedDiscussions,
    interpretationsAndSuggestions,
    originalAiSnapshot: {
      capturedAt: nowIso,
      summarySections,
      decisions,
      actionItems,
      unresolvedDiscussions,
      interpretationsAndSuggestions,
    },
    validationSummary,
    generationMeta: {
      model: `${params.model} (${params.promptVersion})`,
      regeneratedCount: 0,
      lastRegeneratedAt: null,
    },
  };

  return {
    ok: true,
    promptVersion: params.promptVersion,
    provider: params.provider,
    model: params.model,
    title: params.title,
    meetingDate: params.meetingDate,
    segments: params.segments,
    speakers: params.speakers,
    items,
    missingInformation,
    validationSummary,
    summary: summaryText,
    report,
  };
}
