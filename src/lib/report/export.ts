import {
  buildExecutiveSummaryLines,
  extractApprovedReportData,
} from "@/lib/report/regenerate";
import { MeetingReportSchema } from "@/lib/validation/meeting";
import type { MeetingReport } from "@/types/meeting";

export function exportReportAsJson(report: MeetingReport): string {
  const validated = MeetingReportSchema.parse(report);
  return JSON.stringify(validated, null, 2);
}

export function parseImportedReportJson(
  rawJson: string,
): { ok: true; report: MeetingReport } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: "File is not valid JSON.",
    };
  }

  const result = MeetingReportSchema.safeParse(parsed);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const path = firstIssue?.path.join(".") || "root";
    return {
      ok: false,
      error: `Imported JSON does not match MeetTrace report schema (${path}: ${firstIssue?.message ?? "invalid structure"}).`,
    };
  }

  // Verify every cited evidence segmentId exists in the imported segments
  const segIds = new Set(result.data.segments.map((s) => s.id));
  const invalidRefs: string[] = [];
  for (const d of result.data.decisions) {
    for (const ev of d.evidence) {
      if (!segIds.has(ev.segmentId)) invalidRefs.push(ev.segmentId);
    }
  }
  for (const a of result.data.actionItems) {
    for (const ev of a.evidence) {
      if (!segIds.has(ev.segmentId)) invalidRefs.push(ev.segmentId);
    }
  }
  for (const u of result.data.unresolvedDiscussions) {
    for (const ev of u.evidence) {
      if (!segIds.has(ev.segmentId)) invalidRefs.push(ev.segmentId);
    }
  }
  for (const s of result.data.interpretationsAndSuggestions) {
    for (const segId of s.relatedSegmentIds) {
      if (!segIds.has(segId)) invalidRefs.push(segId);
    }
  }

  if (invalidRefs.length > 0) {
    return {
      ok: false,
      error: `Imported session contains invalid evidence references not present in transcript segments: ${Array.from(new Set(invalidRefs)).join(", ")}.`,
    };
  }

  return { ok: true, report: result.data };
}

export function exportReportAsMarkdown(report: MeetingReport): string {
  const approved = extractApprovedReportData(report);
  const segMap = new Map(report.segments.map((s) => [s.id, s]));
  const executiveLines = buildExecutiveSummaryLines(report);

  const meetingDate = report.createdAt.slice(0, 10);
  const generatedAt = (
    report.generationMeta.lastRegeneratedAt ?? report.updatedAt
  ).slice(0, 19).replace("T", " ") + " UTC";

  const participantsText =
    approved.identifiedParticipants.length > 0
      ? approved.identifiedParticipants.join(", ")
      : "Not identified in transcript";

  const lines: string[] = [
    "# MeetTrace AI — Meeting Report",
    "",
    "Every decision backed by evidence. Every task accounted for.",
    "",
    `- **Meeting Title:** ${report.title}`,
    `- **Meeting Date:** ${meetingDate}`,
    `- **Report Generated:** ${generatedAt}`,
    `- **Report Version:** v${report.generationMeta.regeneratedCount + 1} (${report.generationMeta.regeneratedCount} regeneration(s))`,
    `- **Identified Participants:** ${participantsText}`,
    `- **Report ID:** \`${report.id}\``,
    "",
    "## 1. Executive Summary",
    "",
    ...executiveLines.map((line) => `- ${line}`),
    "",
    "## 2. Confirmed Decisions",
    "",
  ];

  if (approved.decisions.length === 0) {
    lines.push("_No confirmed explicit decisions._", "");
  } else {
    for (const d of approved.decisions) {
      const refs = d.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      const speakersFromSegments = Array.from(
        new Set(
          d.evidence
            .map((e) => segMap.get(e.segmentId)?.speaker)
            .filter((s): s is string => Boolean(s)),
        ),
      );
      const supportingSpeaker =
        d.madeBy ??
        (speakersFromSegments.length > 0
          ? speakersFromSegments.join(", ")
          : "Unspecified in transcript");
      const provenanceNote = d.provenance === "human" ? " · Human-added" : "";
      const ownerTag = d.reviewerSuppliedFields?.includes("owner")
        ? " (Reviewer-supplied)"
        : "";
      lines.push(
        `- **${d.id} [Confirmed${provenanceNote}]:** ${d.statement} — _Supporting Speaker:_ ${supportingSpeaker}${ownerTag} · _Evidence:_ ${refs}`,
      );
    }
    lines.push("");
  }

  lines.push("## 3. Action Items", "");
  if (approved.actionItems.length === 0) {
    lines.push("_No confirmed action items._", "");
  } else {
    lines.push(
      "| # | Task Description | Responsible Owner | Deadline | Missing Information | Evidence |",
    );
    lines.push("| --- | --- | --- | --- | --- | --- |");
    approved.actionItems.forEach((a, idx) => {
      const ownerText = a.owner
        ? `${a.owner}${a.reviewerSuppliedFields?.includes("owner") ? " (Reviewer-supplied)" : ""}`
        : "Needs owner";
      const deadlineText = a.deadline
        ? `${a.deadline}${a.reviewerSuppliedFields?.includes("deadline") ? " (Reviewer-supplied · not spoken)" : ""}`
        : "Needs deadline";
      const missingFlags: string[] = [];
      if (a.missingOwner) missingFlags.push("Needs owner");
      if (a.missingDeadline) missingFlags.push("Needs deadline");
      const missingText =
        missingFlags.length > 0 ? missingFlags.join(", ") : "None";
      const refs = a.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      const safeTask =
        `${a.task}${a.provenance === "human" ? " (Human-added)" : ""}`.replace(
          /\|/g,
          "\\|",
        );
      lines.push(
        `| ${idx + 1} (${a.id}) | ${safeTask} | ${ownerText} | ${deadlineText} | ${missingText} | ${refs} |`,
      );
    });
    lines.push("");
  }

  lines.push("## 4. Unresolved Discussions", "");
  if (approved.unresolvedDiscussions.length === 0) {
    lines.push("_No confirmed unresolved discussions._", "");
  } else {
    for (const u of approved.unresolvedDiscussions) {
      const refs = u.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      const humanTag = u.provenance === "human" ? " · Human-added" : "";
      lines.push(`- **${u.id} [Confirmed${humanTag}]:** ${u.topic} (${refs})`);
      lines.push(`  - ${u.reason}`);
    }
    lines.push("");
  }

  lines.push("## 5. Suggestions (Non-Binding)", "");
  if (approved.suggestions.length === 0) {
    lines.push("_No confirmed suggestions._", "");
  } else {
    for (const s of approved.suggestions) {
      const refs = s.relatedSegmentIds.map((id) => `[${id}]`).join(", ");
      const humanTag = s.provenance === "human" ? " · Human-added" : "";
      lines.push(`- **${s.id} [Confirmed${humanTag}]:** ${s.title} (${refs})`);
      lines.push(`  - ${s.rationale}`);
    }
    lines.push("");
  }

  lines.push("## 6. Missing Information (Confirmed Tasks Needing Clarification)", "");
  if (approved.missingActionItems.length === 0) {
    lines.push("_All confirmed action items have assigned owners and deadlines._", "");
  } else {
    for (const a of approved.missingActionItems) {
      const gaps: string[] = [];
      if (a.missingOwner) gaps.push("Needs owner");
      if (a.missingDeadline) gaps.push("Needs deadline");
      const refs = a.evidence.map((e) => `[${e.segmentId}]`).join(", ");
      lines.push(`- **${a.id}:** ${a.task} — _Missing:_ ${gaps.join(", ")} (${refs})`);
    }
    lines.push("");
  }

  lines.push("## 7. Evidence Appendix", "");
  lines.push("| Reference ID | Timestamp | Speaker | Original Quotation |");
  lines.push("| --- | --- | --- | --- |");
  for (const seg of report.segments) {
    const ts = seg.timestamp ?? "—";
    const spk = seg.speaker ?? "Unknown speaker";
    const safeQuote = seg.text.replace(/\|/g, "\\|");
    lines.push(`| [${seg.id}] | ${ts} | ${spk} | "${safeQuote}" |`);
  }
  lines.push("");

  lines.push("## 8. Review Summary", "");
  lines.push(`- **Total Findings:** ${approved.reviewSummary.totalFindings}`);
  lines.push(`- **Confirmed Findings Included:** ${approved.reviewSummary.confirmedCount}`);
  lines.push(`- **Rejected Count (Excluded):** ${approved.reviewSummary.rejectedCount}`);
  lines.push(`- **Pending Review Count (Excluded):** ${approved.reviewSummary.pendingCount}`);
  lines.push("");

  return lines.join("\n");
}
