export type SubtitleFormat = "vtt" | "srt";

export interface SubtitleParseSuccess {
  ok: true;
  format: SubtitleFormat;
  cueCount: number;
  normalizedTranscript: string;
}

export interface SubtitleParseFailure {
  ok: false;
  code: "MALFORMED_SUBTITLE";
  error: string;
}

export type SubtitleParseResult = SubtitleParseSuccess | SubtitleParseFailure;

const VTT_TIMING_RE =
  /^(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})\s+-->\s+(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})(?:\s+.*)?$/;

const SRT_TIMING_RE =
  /^(\d{1,2}):(\d{2}):(\d{2})[.,](\d{3})\s+-->\s+(\d{1,2}):(\d{2}):(\d{2})[.,](\d{3})(?:\s+.*)?$/;

const VTT_VOICE_OPEN_RE = /<v(?:\.[^>\s]+)?\s+([^>]+)>/i;
const VTT_VOICE_SELF_OR_FULL_RE = /<v(?:\.[^>\s]+)?\s+([^>]+)>([\s\S]*?)(?:<\/v>|$)/i;
const INLINE_SPEAKER_RE =
  /^([\p{L}][\p{L}\p{M}\p{N} .,'’_-]{0,48})\s*:\s+(.+)$/u;

function formatClock(hours: string | undefined, mins: string, secs: string): string {
  const hh = hours ? hours.padStart(2, "0") : "00";
  return `${hh}:${mins.padStart(2, "0")}:${secs.padStart(2, "0")}`;
}

function stripSubtitleMarkup(text: string): string {
  return text
    .replace(/<\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}>/g, "")
    .replace(/<\/?(?:b|i|u|c|lang|ruby|rt|v|font)[^>]*>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatCueLine(
  timestamp: string,
  speaker: string | null,
  text: string,
): string {
  if (speaker) {
    return `[${timestamp}] ${speaker}: ${text}`;
  }
  return `[${timestamp}] ${text}`;
}

function splitBlocks(normalizedText: string): string[][] {
  const lines = normalizedText.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[][] = [];
  let current: string[] = [];

  for (const line of lines) {
    if (line.trim().length === 0) {
      if (current.length > 0) {
        blocks.push(current);
        current = [];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length > 0) {
    blocks.push(current);
  }
  return blocks;
}

function extractSpeakerAndBody(rawCueLines: string[]): {
  speaker: string | null;
  text: string;
} {
  const joinedRaw = rawCueLines.join(" ").trim();
  if (!joinedRaw) return { speaker: null, text: "" };

  const voiceMatch = joinedRaw.match(VTT_VOICE_SELF_OR_FULL_RE);
  if (voiceMatch?.[1]) {
    const speaker = voiceMatch[1].trim();
    const cleanedBody = stripSubtitleMarkup(
      joinedRaw.replace(VTT_VOICE_OPEN_RE, "").replace(/<\/v>/gi, ""),
    );
    return {
      speaker: speaker.length > 0 ? speaker : null,
      text: cleanedBody,
    };
  }

  const cleaned = stripSubtitleMarkup(joinedRaw);
  if (!cleaned) return { speaker: null, text: "" };

  const inlineSpeaker = cleaned.match(INLINE_SPEAKER_RE);
  if (inlineSpeaker?.[1] && inlineSpeaker[2]) {
    const candidate = inlineSpeaker[1].trim();
    if (!/^https?$/i.test(candidate) && candidate.split(/\s+/).length <= 4) {
      return { speaker: candidate, text: inlineSpeaker[2].trim() };
    }
  }

  return { speaker: null, text: cleaned };
}

export function parseVttContent(rawText: string): SubtitleParseResult {
  const blocks = splitBlocks(rawText);
  if (blocks.length === 0) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error: "WebVTT file is empty and contains no subtitle cues.",
    };
  }

  const headerFirstLine = blocks[0]?.[0]?.trim() ?? "";
  if (!/^WEBVTT(?:\s|$|-)/i.test(headerFirstLine)) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error:
        "Malformed WebVTT (.vtt) file: missing required WEBVTT file header.",
    };
  }

  const cueLinesOut: string[] = [];

  for (let b = 0; b < blocks.length; b += 1) {
    const block = blocks[b] ?? [];
    const first = block[0]?.trim() ?? "";

    // Skip WEBVTT header block, NOTE comments, STYLE, and REGION blocks
    if (b === 0) {
      // Allow edge case where a timing cue was mistakenly put inside header block after WEBVTT
      const timingIdx = block.findIndex((l) => l.includes("-->"));
      if (timingIdx < 0) continue;
      const cueSlice = block.slice(timingIdx);
      const parsed = parseSingleVttCueBlock(cueSlice);
      if (!parsed.ok) return parsed;
      if (parsed.line) cueLinesOut.push(parsed.line);
      continue;
    }

    if (/^(?:NOTE(?:\s|$)|STYLE(?:\s|$)|REGION(?:\s|$))/i.test(first)) {
      continue;
    }

    const parsed = parseSingleVttCueBlock(block);
    if (!parsed.ok) return parsed;
    if (parsed.line) cueLinesOut.push(parsed.line);
  }

  if (cueLinesOut.length === 0) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error:
        "WebVTT (.vtt) file does not contain any valid timed caption cues.",
    };
  }

  return {
    ok: true,
    format: "vtt",
    cueCount: cueLinesOut.length,
    normalizedTranscript: cueLinesOut.join("\n"),
  };
}

function parseSingleVttCueBlock(
  block: string[],
): { ok: true; line: string | null } | SubtitleParseFailure {
  const timingIdx = block.findIndex((line) => line.includes("-->"));
  if (timingIdx < 0) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error: `Malformed WebVTT cue block near "${block[0]?.slice(0, 48) ?? ""}": missing timestamp range (-->).`,
    };
  }

  // Only an optional identifier line may precede timing line
  if (timingIdx > 1) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error: `Malformed WebVTT cue block near "${block[0]?.slice(0, 48) ?? ""}".`,
    };
  }

  const timingLine = (block[timingIdx] ?? "").trim();
  const match = timingLine.match(VTT_TIMING_RE);
  if (!match) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error: `Malformed WebVTT timestamp "${timingLine}". Expected format like 00:00:02.000 --> 00:00:08.000.`,
    };
  }

  const timestamp = formatClock(match[1], match[2] ?? "00", match[3] ?? "00");
  const payloadLines = block.slice(timingIdx + 1);
  if (payloadLines.length === 0) {
    return { ok: true, line: null };
  }

  const { speaker, text } = extractSpeakerAndBody(payloadLines);
  if (!text) return { ok: true, line: null };

  return { ok: true, line: formatCueLine(timestamp, speaker, text) };
}

export function parseSrtContent(rawText: string): SubtitleParseResult {
  const blocks = splitBlocks(rawText);
  if (blocks.length === 0) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error: "SubRip (.srt) file is empty and contains no subtitle cues.",
    };
  }

  const cueLinesOut: string[] = [];

  for (const block of blocks) {
    const first = (block[0] ?? "").trim();
    const hasNumericIndex = /^\d+$/.test(first);
    const timingLineIdx = hasNumericIndex ? 1 : 0;
    const timingLine = (block[timingLineIdx] ?? "").trim();

    if (!timingLine || !timingLine.includes("-->")) {
      return {
        ok: false,
        code: "MALFORMED_SUBTITLE",
        error: `Malformed SubRip (.srt) cue near "${first.slice(0, 48)}": expected numeric index and HH:MM:SS,mmm --> HH:MM:SS,mmm timestamp.`,
      };
    }

    const match = timingLine.match(SRT_TIMING_RE);
    if (!match) {
      return {
        ok: false,
        code: "MALFORMED_SUBTITLE",
        error: `Malformed SubRip (.srt) timestamp "${timingLine}". Expected format like 00:00:02,000 --> 00:00:08,000.`,
      };
    }

    const timestamp = formatClock(match[1], match[2] ?? "00", match[3] ?? "00");
    const payloadLines = block.slice(timingLineIdx + 1);
    if (payloadLines.length === 0) continue;

    const { speaker, text } = extractSpeakerAndBody(payloadLines);
    if (!text) continue;

    cueLinesOut.push(formatCueLine(timestamp, speaker, text));
  }

  if (cueLinesOut.length === 0) {
    return {
      ok: false,
      code: "MALFORMED_SUBTITLE",
      error:
        "SubRip (.srt) file does not contain any valid timed caption text.",
    };
  }

  return {
    ok: true,
    format: "srt",
    cueCount: cueLinesOut.length,
    normalizedTranscript: cueLinesOut.join("\n"),
  };
}

export function normalizeUploadedTranscriptByExtension(
  text: string,
  fileName: string,
): SubtitleParseResult | { ok: true; format: "txt"; cueCount: 0; normalizedTranscript: string } {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith(".vtt")) {
    return parseVttContent(text);
  }
  if (lower.endsWith(".srt")) {
    return parseSrtContent(text);
  }
  return {
    ok: true,
    format: "txt",
    cueCount: 0,
    normalizedTranscript: text,
  };
}

export function stripTranscriptExtension(fileName: string): string {
  return fileName.replace(/\.(?:txt|vtt|srt)$/i, "").trim();
}
