import type { ParsedTranscriptSegment } from "@/lib/validation/transcript";

const PLACEHOLDER_VALUES = new Set([
  "",
  "null",
  "none",
  "n/a",
  "na",
  "tbd",
  "to be determined",
  "unknown",
  "unassigned",
  "unspecified",
  "not specified",
  "not mentioned",
  "missing",
  "someone",
  "anyone",
  "team",
  "needs owner",
  "needs deadline",
]);

const FIRST_PERSON_COMMITMENT_RE =
  /\b(?:i['’]?ll|i\s+will|i\s+shall|i\s+can|i['’]?m\s+going\s+to|i\s+am\s+going\s+to|i['’]?m\s+taking|i\s+will\s+take|i['’]?ll\s+handle|i\s+can\s+handle|i\s+volunteer|let\s+me\s+(?:take|handle|send|update|do|fix|check|prepare|draft|create|test|complete))\b/i;

export function normalizeOptionalMetadata(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export function validateEvidenceLineIds(
  rawIds: string[],
  segmentMap: Map<string, ParsedTranscriptSegment>,
):
  | { valid: true; validIds: string[] }
  | { valid: false; invalidIds: string[] } {
  const cleaned = rawIds.map((id) => id.trim()).filter((id) => id.length > 0);
  if (cleaned.length === 0) {
    return { valid: false, invalidIds: [] };
  }

  const invalidIds = cleaned.filter((id) => !segmentMap.has(id));
  if (invalidIds.length > 0) {
    return { valid: false, invalidIds };
  }

  return {
    valid: true,
    validIds: Array.from(new Set(cleaned)),
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsWholeToken(haystack: string, needle: string): boolean {
  const normalizedNeedle = needle.trim().toLowerCase();
  if (normalizedNeedle.length < 2) return false;
  const pattern = new RegExp(
    `(?:^|[^\\p{L}\\p{N}])${escapeRegex(normalizedNeedle)}(?:[^\\p{L}\\p{N}]|$)`,
    "iu",
  );
  return pattern.test(haystack);
}

function speakerMatchesOwner(speaker: string | null, owner: string): boolean {
  if (!speaker) return false;
  const normSpeaker = speaker.trim().toLowerCase();
  const normOwner = owner.trim().toLowerCase();
  if (!normSpeaker || !normOwner) return false;
  if (normSpeaker === normOwner) return true;

  // Allow first-name/full-name match when unambiguous (e.g., "Maya Lin" <-> "Maya")
  const speakerParts = normSpeaker.split(/\s+/);
  const ownerParts = normOwner.split(/\s+/);
  if (ownerParts.length === 1 && speakerParts[0] === ownerParts[0]) return true;
  if (speakerParts.length === 1 && ownerParts[0] === speakerParts[0]) return true;

  return false;
}

function segmentSupportsOwner(
  segment: ParsedTranscriptSegment,
  owner: string,
  kind: "decision" | "action" | "open_question" | "suggestion",
): boolean {
  // 1. Named owner explicitly appears in the segment text
  if (containsWholeToken(segment.text, owner)) {
    return true;
  }

  // 2. Speaker of a supported first-person commitment (for actions)
  if (speakerMatchesOwner(segment.speaker, owner)) {
    if (kind === "action") {
      return FIRST_PERSON_COMMITMENT_RE.test(segment.text);
    }
    // For explicit decisions, speaker attribution on an agreeing turn is valid support
    if (kind === "decision") {
      return true;
    }
  }

  return false;
}

export function validateOwnerSupport(params: {
  rawOwner: string | null | undefined;
  rawOwnerLineId: string | null | undefined;
  citedSegments: ParsedTranscriptSegment[];
  kind: "decision" | "action" | "open_question" | "suggestion";
}): { owner: string | null; ownerLineId: string | null; cleared: boolean } {
  const owner = normalizeOptionalMetadata(params.rawOwner);
  const ownerLineId = normalizeOptionalMetadata(params.rawOwnerLineId);

  if (!owner) {
    return { owner: null, ownerLineId: null, cleared: false };
  }

  const citedById = new Map(params.citedSegments.map((s) => [s.id, s]));

  // Rule 10: if ownerLineId is specified, it MUST be in the finding's cited lines
  if (ownerLineId !== null) {
    const target = citedById.get(ownerLineId);
    if (!target) {
      return { owner: null, ownerLineId: null, cleared: true };
    }
    if (!segmentSupportsOwner(target, owner, params.kind)) {
      return { owner: null, ownerLineId: null, cleared: true };
    }
    return { owner, ownerLineId: target.id, cleared: false };
  }

  // If ownerLineId was omitted, verify support in at least one cited line
  const supporting = params.citedSegments.find((seg) =>
    segmentSupportsOwner(seg, owner, params.kind),
  );
  if (!supporting) {
    return { owner: null, ownerLineId: null, cleared: true };
  }

  return { owner, ownerLineId: supporting.id, cleared: false };
}

function normalizeForWordingMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[.,;:!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function segmentPreservesDeadlineWording(
  segmentText: string,
  deadlineText: string,
): boolean {
  const normSeg = normalizeForWordingMatch(segmentText);
  const normDeadline = normalizeForWordingMatch(deadlineText);
  if (!normDeadline) return false;

  if (normSeg.includes(normDeadline)) {
    return true;
  }

  // Allow optional leading time preposition variance ("by Friday" <-> "Friday")
  const strippedDeadline = normDeadline
    .replace(/^(?:by|before|on|until|due)\s+/i, "")
    .trim();

  if (strippedDeadline.length >= 2 && normSeg.includes(strippedDeadline)) {
    return true;
  }

  return false;
}

export function validateDeadlineSupport(params: {
  rawDeadline: string | null | undefined;
  rawDeadlineLineId: string | null | undefined;
  citedSegments: ParsedTranscriptSegment[];
}): {
  deadlineText: string | null;
  deadlineLineId: string | null;
  cleared: boolean;
} {
  const deadlineText = normalizeOptionalMetadata(params.rawDeadline);
  const deadlineLineId = normalizeOptionalMetadata(params.rawDeadlineLineId);

  if (!deadlineText) {
    return { deadlineText: null, deadlineLineId: null, cleared: false };
  }

  const citedById = new Map(params.citedSegments.map((s) => [s.id, s]));

  // Rule 10: if deadlineLineId is specified, it MUST be in the finding's cited lines
  if (deadlineLineId !== null) {
    const target = citedById.get(deadlineLineId);
    if (!target) {
      return { deadlineText: null, deadlineLineId: null, cleared: true };
    }
    if (!segmentPreservesDeadlineWording(target.text, deadlineText)) {
      return { deadlineText: null, deadlineLineId: null, cleared: true };
    }
    return { deadlineText, deadlineLineId: target.id, cleared: false };
  }

  const supporting = params.citedSegments.find((seg) =>
    segmentPreservesDeadlineWording(seg.text, deadlineText),
  );
  if (!supporting) {
    return { deadlineText: null, deadlineLineId: null, cleared: true };
  }

  return { deadlineText, deadlineLineId: supporting.id, cleared: false };
}
