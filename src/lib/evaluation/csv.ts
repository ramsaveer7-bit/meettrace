import type {
  BenchmarkTranscript,
  GroundTruthItem,
} from "@/lib/evaluation/types";
import type { ExtractedItemKind } from "@/lib/validation/analysis";

const ALLOWED_CATEGORIES = new Set<ExtractedItemKind>([
  "decision",
  "action",
  "open_question",
  "suggestion",
]);

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function escapeCsvCell(value: string): string {
  if (value.includes(",") || value.includes('"') || value.includes("\n")) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export interface ParsedCsvAnnotationsResult {
  ok: true;
  byMeetingId: Record<string, GroundTruthItem[]>;
  annotatedMeetingIds: string[];
}

export function parseHumanAnnotationsCsv(
  rawCsv: string,
): ParsedCsvAnnotationsResult | { ok: false; error: string } {
  const normalized = rawCsv.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");

  const byMeetingId: Record<string, GroundTruthItem[]> = {};
  const annotatedSet = new Set<string>();
  let headerSeen = false;

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineNum = idx + 1;
    const rawLine = lines[idx]?.trim() ?? "";
    if (!rawLine) continue;

    if (rawLine.startsWith("#")) {
      const emptyMarker = rawLine.match(/^#\s*annotated-empty:\s*([a-z0-9_-]+)/i);
      if (emptyMarker?.[1]) {
        const meetingId = emptyMarker[1].trim();
        annotatedSet.add(meetingId);
        if (!byMeetingId[meetingId]) byMeetingId[meetingId] = [];
      }
      continue;
    }

    const cells = splitCsvLine(rawLine);
    if (!headerSeen) {
      headerSeen = true;
      const normalizedHeader = cells.map((c) => c.toLowerCase());
      if (
        normalizedHeader[0] !== "meeting_id" ||
        normalizedHeader[1] !== "category" ||
        normalizedHeader[2] !== "expected_description"
      ) {
        return {
          ok: false,
          error:
            "Invalid CSV header. Expected: meeting_id,category,expected_description,expected_owner,expected_deadline,supporting_line_id",
        };
      }
      continue;
    }

    if (cells.length < 6) {
      return {
        ok: false,
        error: `Line ${lineNum}: expected 6 comma-separated columns.`,
      };
    }

    const meetingId = (cells[0] ?? "").trim();
    const categoryRaw = (cells[1] ?? "").trim().toLowerCase();
    const description = (cells[2] ?? "").trim();
    const ownerRaw = (cells[3] ?? "").trim();
    const deadlineRaw = (cells[4] ?? "").trim();
    const lineIdsRaw = (cells[5] ?? "").trim();

    if (!meetingId || !description) {
      return {
        ok: false,
        error: `Line ${lineNum}: meeting_id and expected_description are required.`,
      };
    }

    if (!ALLOWED_CATEGORIES.has(categoryRaw as ExtractedItemKind)) {
      return {
        ok: false,
        error: `Line ${lineNum}: invalid category "${categoryRaw}". Allowed: decision, action, open_question, suggestion.`,
      };
    }

    const lineIds = lineIdsRaw
      .split(/[;|]/)
      .map((id) => id.trim().toUpperCase())
      .filter((id) => /^L\d{3,}$/.test(id));

    if (lineIds.length === 0) {
      return {
        ok: false,
        error: `Line ${lineNum}: supporting_line_id must reference at least one segment ID (e.g., L001).`,
      };
    }

    const list = (byMeetingId[meetingId] ??= []);
    list.push({
      id: `GT-${meetingId}-${list.length + 1}`,
      kind: categoryRaw as ExtractedItemKind,
      text: description,
      owner: ownerRaw.length > 0 ? ownerRaw : null,
      deadlineText: deadlineRaw.length > 0 ? deadlineRaw : null,
      expectedEvidenceLineIds: lineIds,
    });
    annotatedSet.add(meetingId);
  }

  return {
    ok: true,
    byMeetingId,
    annotatedMeetingIds: Array.from(annotatedSet),
  };
}

export function exportHumanAnnotationsCsv(
  meetings: BenchmarkTranscript[],
): string {
  const rows: string[] = [
    "meeting_id,category,expected_description,expected_owner,expected_deadline,supporting_line_id",
  ];

  for (const m of meetings) {
    if (m.annotatedByHuman && m.groundTruth.length === 0) {
      rows.push(`# annotated-empty: ${m.id}`);
      continue;
    }
    for (const gt of m.groundTruth) {
      rows.push(
        [
          escapeCsvCell(m.id),
          escapeCsvCell(gt.kind),
          escapeCsvCell(gt.text),
          escapeCsvCell(gt.owner ?? ""),
          escapeCsvCell(gt.deadlineText ?? ""),
          escapeCsvCell(gt.expectedEvidenceLineIds.join(";")),
        ].join(","),
      );
    }
  }

  return rows.join("\n") + "\n";
}
