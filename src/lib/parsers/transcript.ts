import {
  type ParsedTranscriptSegment,
  type TranscriptValidationErrorCode,
  validateTranscriptLimits,
} from "@/lib/validation/transcript";

export type DetectedTranscriptFormat =
  | "speaker-timestamped"
  | "speaker-labeled"
  | "plain-paragraphs";

export interface TranscriptProcessingStats {
  charCount: number;
  totalLineCount: number;
  nonEmptyLineCount: number;
  segmentCount: number;
  speakerCount: number;
  hasTimestamps: boolean;
  detectedFormat: DetectedTranscriptFormat;
}

export interface TranscriptProcessingSuccess {
  ok: true;
  segments: ParsedTranscriptSegment[];
  speakers: string[];
  stats: TranscriptProcessingStats;
}

export interface TranscriptProcessingFailure {
  ok: false;
  code: TranscriptValidationErrorCode;
  error: string;
  charCount: number;
  nonEmptyLineCount: number;
}

export type TranscriptProcessingResult =
  | TranscriptProcessingSuccess
  | TranscriptProcessingFailure;

// Bracketed timestamps: [00:01:20], [01:20], [00:01:20.500]
const BRACKETED_TS_RE =
  /^\[(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\]\s*(.*)$/;

// Unbracketed HH:MM:SS timestamp at start of line
const HMS_TS_RE = /^(\d{1,2}:\d{2}:\d{2})(?:\s*[-–—]\s*|\s+)(.+)$/;

// Unbracketed MM:SS followed by explicit dash separator (e.g., 01:20 - Anil: ...)
const MS_DASH_TS_RE = /^(\d{1,2}:\d{2})\s*[-–—]\s*(.+)$/;

// Unbracketed MM:SS followed directly by Speaker: ...
const MS_SPEAKER_TS_RE = /^(\d{1,2}:\d{2})\s+([\p{L}].*?:.*)$/u;

// Unicode-safe speaker prefix (supports combining marks \p{M} for Telugu/Indic & accented scripts)
const SPEAKER_PREFIX_RE =
  /^([\p{L}][\p{L}\p{M}\p{N} .,'’_-]{0,48})(?:\s*\((\d{1,2}:\d{2}(?::\d{2})?)\))?\s*:\s+(.+)$/u;

const URL_START_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)/i;
const DISALLOWED_SPEAKER_LABELS = new Set([
  "http",
  "https",
  "ftp",
  "ftps",
  "mailto",
  "file",
  "data",
  "ws",
  "wss",
  "tel",
]);
const PROSE_STARTERS = new Set([
  "the",
  "a",
  "an",
  "in",
  "on",
  "at",
  "for",
  "to",
  "of",
  "with",
  "this",
  "that",
  "these",
  "those",
  "our",
  "your",
  "we",
  "they",
  "if",
  "when",
  "note",
  "warning",
  "example",
  "summary",
]);

function formatSegmentId(index: number): string {
  return `L${String(index + 1).padStart(3, "0")}`;
}

function isValidSpeakerCandidate(candidate: string, restText: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  if (DISALLOWED_SPEAKER_LABELS.has(trimmed.toLowerCase())) return false;
  if (trimmed.includes("//") || trimmed.includes("@")) return false;
  if (restText.startsWith("//")) return false;
  if (/^\d/.test(trimmed)) return false;

  const words = trimmed.split(/\s+/);
  if (words.length > 4) return false;

  // Guard multi-word prose headings (3-4 words) starting with common English prose starters
  if (words.length >= 3) {
    const firstWord = words[0]?.toLowerCase() ?? "";
    if (PROSE_STARTERS.has(firstWord)) return false;
  }

  return true;
}

interface LineParseResult {
  timestamp: string | null;
  speaker: string | null;
  text: string;
  hasExplicitTurnStart: boolean;
}

function parseNonEmptyLine(trimmedLine: string): LineParseResult {
  let timestamp: string | null = null;
  let remainder = trimmedLine;
  let extractedTimestamp = false;

  // Check URL before treating anything as timestamp or speaker
  if (URL_START_RE.test(remainder)) {
    return {
      timestamp: null,
      speaker: null,
      text: remainder,
      hasExplicitTurnStart: false,
    };
  }

  const bracketMatch = remainder.match(BRACKETED_TS_RE);
  if (bracketMatch?.[1]) {
    timestamp = bracketMatch[1].split(/[.,]/)[0] ?? bracketMatch[1];
    remainder = (bracketMatch[2] ?? "").trim();
    extractedTimestamp = true;
  } else {
    const hmsMatch = remainder.match(HMS_TS_RE);
    if (hmsMatch?.[1] && hmsMatch[2]) {
      timestamp = hmsMatch[1];
      remainder = hmsMatch[2].trim();
      extractedTimestamp = true;
    } else {
      const msDashMatch = remainder.match(MS_DASH_TS_RE);
      if (msDashMatch?.[1] && msDashMatch[2]) {
        timestamp = msDashMatch[1];
        remainder = msDashMatch[2].trim();
        extractedTimestamp = true;
      } else {
        const msSpeakerMatch = remainder.match(MS_SPEAKER_TS_RE);
        if (msSpeakerMatch?.[1] && msSpeakerMatch[2]) {
          timestamp = msSpeakerMatch[1];
          remainder = msSpeakerMatch[2].trim();
          extractedTimestamp = true;
        }
      }
    }
  }

  if (!remainder) {
    return {
      timestamp,
      speaker: null,
      text: "",
      hasExplicitTurnStart: extractedTimestamp,
    };
  }

  if (URL_START_RE.test(remainder)) {
    return {
      timestamp,
      speaker: null,
      text: remainder,
      hasExplicitTurnStart: extractedTimestamp,
    };
  }

  const speakerMatch = remainder.match(SPEAKER_PREFIX_RE);
  if (speakerMatch?.[1] && speakerMatch[3]) {
    const candidateSpeaker = speakerMatch[1].trim();
    const candidateText = speakerMatch[3].trim();
    if (isValidSpeakerCandidate(candidateSpeaker, candidateText)) {
      const inlineTs = speakerMatch[2] ?? null;
      return {
        timestamp: timestamp ?? inlineTs,
        speaker: candidateSpeaker,
        text: candidateText,
        hasExplicitTurnStart: true,
      };
    }
  }

  return {
    timestamp,
    speaker: null,
    text: remainder,
    hasExplicitTurnStart: extractedTimestamp,
  };
}

export function processTranscriptInput(
  rawInput: string,
): TranscriptProcessingResult {
  const limits = validateTranscriptLimits(rawInput);
  if (!limits.ok) {
    return {
      ok: false,
      code: limits.code,
      error: limits.error,
      charCount: limits.charCount,
      nonEmptyLineCount: limits.nonEmptyLineCount,
    };
  }

  const lines = limits.normalized.split("\n");
  const draftSegments: Omit<ParsedTranscriptSegment, "id">[] = [];
  const speakerSet = new Set<string>();
  let hasTimestamps = false;
  let currentActive = false;

  for (let i = 0; i < lines.length; i += 1) {
    const originalLine = i + 1;
    const rawLine = lines[i] ?? "";
    const trimmed = rawLine.trim();

    if (!trimmed) {
      currentActive = false;
      continue;
    }

    const parsed = parseNonEmptyLine(trimmed);
    if (!parsed.text) {
      continue;
    }

    if (parsed.timestamp) hasTimestamps = true;
    if (parsed.speaker) speakerSet.add(parsed.speaker);

    if (parsed.hasExplicitTurnStart || !currentActive || draftSegments.length === 0) {
      draftSegments.push({
        speaker: parsed.speaker,
        timestamp: parsed.timestamp,
        text: parsed.text,
        originalLine,
      });
      currentActive = true;
    } else {
      const previous = draftSegments[draftSegments.length - 1];
      if (previous) {
        previous.text = `${previous.text} ${parsed.text}`;
      }
    }
  }

  if (draftSegments.length === 0) {
    return {
      ok: false,
      code: "EMPTY_CONTENT",
      error: "Transcript contains no analyzable text segments.",
      charCount: limits.charCount,
      nonEmptyLineCount: limits.nonEmptyLineCount,
    };
  }

  const segments: ParsedTranscriptSegment[] = draftSegments.map(
    (seg, idx) => ({
      id: formatSegmentId(idx),
      speaker: seg.speaker,
      timestamp: seg.timestamp,
      text: seg.text,
      originalLine: seg.originalLine,
    }),
  );

  let detectedFormat: DetectedTranscriptFormat = "plain-paragraphs";
  if (speakerSet.size > 0 && hasTimestamps) {
    detectedFormat = "speaker-timestamped";
  } else if (speakerSet.size > 0) {
    detectedFormat = "speaker-labeled";
  }

  return {
    ok: true,
    segments,
    speakers: Array.from(speakerSet),
    stats: {
      charCount: limits.charCount,
      totalLineCount: limits.totalLineCount,
      nonEmptyLineCount: limits.nonEmptyLineCount,
      segmentCount: segments.length,
      speakerCount: speakerSet.size,
      hasTimestamps,
      detectedFormat,
    },
  };
}
