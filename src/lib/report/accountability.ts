import type {
  ActionItem,
  MeetingReport,
  TranscriptSegment,
} from "@/types/meeting";

export interface AccountabilityMetrics {
  totalConfirmedActions: number;
  completeAssignments: number;
  missingOwners: number;
  missingDeadlines: number;
  scorePercent: number | null;
  formattedScore: string;
}

export interface FollowUpQuestion {
  id: string;
  actionId: string;
  task: string;
  missingField: "owner" | "deadline";
  question: string;
  evidenceSegmentIds: string[];
}

export interface RevisedCommitmentCandidate {
  id: string;
  speaker: string | null;
  originalSegmentId: string;
  originalText: string;
  originalDeadline: string;
  revisedSegmentId: string;
  revisedText: string;
  revisedDeadline: string;
  uncertainConflict: boolean;
  reason: string;
}

/**
 * Computes transparent accountability coverage across confirmed action items only.
 * Never represents AI extraction accuracy.
 */
export function computeAccountabilityMetricsFromActions(
  actions: ActionItem[],
): AccountabilityMetrics {
  const confirmed = actions.filter((a) => a.reviewStatus === "confirmed");
  const totalConfirmedActions = confirmed.length;

  if (totalConfirmedActions === 0) {
    return {
      totalConfirmedActions: 0,
      completeAssignments: 0,
      missingOwners: 0,
      missingDeadlines: 0,
      scorePercent: null,
      formattedScore: "N/A",
    };
  }

  const completeAssignments = confirmed.filter(
    (a) => !a.missingOwner && !a.missingDeadline,
  ).length;
  const missingOwners = confirmed.filter((a) => a.missingOwner).length;
  const missingDeadlines = confirmed.filter((a) => a.missingDeadline).length;

  const rawPercent = (completeAssignments / totalConfirmedActions) * 100;
  const rounded = Number(rawPercent.toFixed(1));
  const formattedScore = Number.isInteger(rounded)
    ? `${rounded}%`
    : `${rounded.toFixed(1)}%`;

  return {
    totalConfirmedActions,
    completeAssignments,
    missingOwners,
    missingDeadlines,
    scorePercent: rounded,
    formattedScore,
  };
}

export function computeAccountabilityMetrics(
  report: MeetingReport,
): AccountabilityMetrics {
  return computeAccountabilityMetricsFromActions(report.actionItems);
}

function normalizeTaskPhrase(task: string): string {
  const trimmed = task.trim().replace(/[.!?]+$/, "");
  if (!trimmed) return "complete this task";
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

/**
 * Feature 1: Generates editable follow-up questions strictly from confirmed
 * action items that have missing owners or missing deadlines.
 */
export function generateFollowUpQuestions(
  report: MeetingReport,
): FollowUpQuestion[] {
  const confirmedMissing = report.actionItems.filter(
    (a) =>
      a.reviewStatus === "confirmed" && (a.missingOwner || a.missingDeadline),
  );

  const questions: FollowUpQuestion[] = [];

  for (const item of confirmedMissing) {
    const phrase = normalizeTaskPhrase(item.task);
    const segIds = item.evidence.map((e) => e.segmentId);

    if (item.missingOwner) {
      questions.push({
        id: `FU-${item.id}-owner`,
        actionId: item.id,
        task: item.task,
        missingField: "owner",
        question: `Who will ${phrase}?`,
        evidenceSegmentIds: segIds,
      });
    }

    if (item.missingDeadline) {
      questions.push({
        id: `FU-${item.id}-deadline`,
        actionId: item.id,
        task: item.task,
        missingField: "deadline",
        question: `When should ${phrase} be completed?`,
        evidenceSegmentIds: segIds,
      });
    }
  }

  return questions;
}

/**
 * Feature 3: Generates a structured plain-text follow-up email draft strictly
 * using confirmed meeting outcomes. Never sends emails automatically.
 */
export function buildFollowUpEmailDraft(report: MeetingReport): {
  subject: string;
  body: string;
} {
  const confirmedDecisions = report.decisions.filter(
    (d) => d.reviewStatus === "confirmed",
  );
  const confirmedActions = report.actionItems.filter(
    (a) => a.reviewStatus === "confirmed",
  );
  const confirmedUnresolved = report.unresolvedDiscussions.filter(
    (u) => u.reviewStatus === "confirmed",
  );
  const missingActions = confirmedActions.filter(
    (a) => a.missingOwner || a.missingDeadline,
  );
  const followUps = generateFollowUpQuestions(report);

  const meetingDate = report.createdAt.slice(0, 10);
  const subject = `Meeting Follow-Up: ${report.title} (${meetingDate})`;

  const lines: string[] = [
    "Hi team,",
    "",
    `Here are the confirmed outcomes and follow-up items from "${report.title}" (${meetingDate}):`,
    "",
    "CONFIRMED DECISIONS",
  ];

  if (confirmedDecisions.length === 0) {
    lines.push("- No confirmed decisions recorded.");
  } else {
    for (const d of confirmedDecisions) {
      const refs = d.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      const byPart = d.madeBy ? ` (Agreed by: ${d.madeBy})` : "";
      lines.push(`- ${d.statement}${byPart} ${refs}`);
    }
  }

  lines.push("", "ASSIGNED RESPONSIBILITIES & DEADLINES");
  if (confirmedActions.length === 0) {
    lines.push("- No confirmed action items recorded.");
  } else {
    for (const a of confirmedActions) {
      const ownerPart = a.owner
        ? `${a.owner}${a.reviewerSuppliedFields?.includes("owner") ? " (Reviewer-supplied)" : ""}`
        : "Needs owner";
      const deadlinePart = a.deadline
        ? `${a.deadline}${a.reviewerSuppliedFields?.includes("deadline") ? " (Reviewer-supplied · not spoken in meeting)" : ""}`
        : "Needs deadline";
      const refs = a.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      lines.push(
        `- ${a.task} — Owner: ${ownerPart} | Deadline: ${deadlinePart} ${refs}`,
      );
    }
  }

  lines.push("", "OPEN QUESTIONS");
  if (confirmedUnresolved.length === 0) {
    lines.push("- No confirmed open questions.");
  } else {
    for (const u of confirmedUnresolved) {
      const refs = u.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      lines.push(`- ${u.topic} ${refs}`);
    }
  }

  if (missingActions.length > 0 || followUps.length > 0) {
    lines.push("", "MISSING INFORMATION / CLARIFICATION NEEDED");
    for (const fq of followUps) {
      const refs = fq.evidenceSegmentIds.map((id) => `[${id}]`).join(", ");
      lines.push(`- ${fq.question} (Ref: ${refs})`);
    }
  }

  lines.push(
    "",
    "Please reply with any missing owners, target dates, or corrections.",
    "",
    "Best regards,",
  );

  return {
    subject,
    body: lines.join("\n"),
  };
}

const CORRECTION_MARKER_REGEX =
  /\b(?:correction|actually|instead|changed?\s+to|move(?:d)?\s+(?:it\s+)?to|make\s+that|update:|rather\s+than|sorry,?\s+i\s+meant)\b/i;

const DEADLINE_EXTRACT_REGEX =
  /\b(?:(?:on|by|before|until)\s+)?((?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Today|Tomorrow|Tonight|next\s+(?:week|month|Monday|Tuesday|Wednesday|Thursday|Friday))|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s+\d{4})?|(?:EOD|end\s+of\s+(?:day|week|month)))\b/i;

function extractTemporalExpression(text: string): string | null {
  const match = text.match(DEADLINE_EXTRACT_REGEX);
  return match?.[1]?.trim() ?? null;
}

/**
 * Feature 4: Detects explicit corrections to previously stated deadlines or commitments
 * and flags any uncertain conflicts for human verification without auto-resolving ambiguity.
 */
export function detectRevisedCommitments(
  segments: TranscriptSegment[],
): RevisedCommitmentCandidate[] {
  const candidates: RevisedCommitmentCandidate[] = [];

  for (let i = 1; i < segments.length; i += 1) {
    const current = segments[i];
    if (!current || !CORRECTION_MARKER_REGEX.test(current.text)) continue;

    const revisedDeadline = extractTemporalExpression(current.text);
    if (!revisedDeadline) continue;

    // Look back up to 3 prior turns for an earlier deadline expression
    for (let j = i - 1; j >= Math.max(0, i - 3); j -= 1) {
      const prior = segments[j];
      if (!prior) continue;
      const originalDeadline = extractTemporalExpression(prior.text);
      if (!originalDeadline) continue;

      if (originalDeadline.toLowerCase() === revisedDeadline.toLowerCase()) {
        continue;
      }

      const sameSpeaker =
        Boolean(prior.speaker) &&
        Boolean(current.speaker) &&
        prior.speaker?.toLowerCase() === current.speaker?.toLowerCase();

      const missingSpeaker = !prior.speaker || !current.speaker;
      const uncertainConflict = !sameSpeaker || missingSpeaker;

      candidates.push({
        id: `REV-${prior.id}-${current.id}`,
        speaker: current.speaker ?? prior.speaker,
        originalSegmentId: prior.id,
        originalText: prior.text,
        originalDeadline,
        revisedSegmentId: current.id,
        revisedText: current.text,
        revisedDeadline,
        uncertainConflict,
        reason: uncertainConflict
          ? "Speakers differ or speaker labels are missing — human confirmation required before treating this as a settled revision."
          : `Explicit revision by ${current.speaker} superseding earlier timing from [${prior.id}].`,
      });
      break;
    }
  }

  return candidates;
}
