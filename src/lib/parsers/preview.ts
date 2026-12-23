import type { TranscriptSegment } from "@/types/meeting";

export interface TranscriptPreviewResult {
  segments: TranscriptSegment[];
  speakers: string[];
  lineCount: number;
  charCount: number;
  hasTimestamps: boolean;
  detectedFormat: "speaker-timestamped" | "speaker-labeled" | "vtt-srt" | "plain-lines" | "empty";
}

const TIMESTAMP_PREFIX_RE =
  /^\[?(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\]?\s*[-–—]?\s*(.+)$/;

const SPEAKER_PREFIX_RE =
  /^([A-Za-z][A-Za-z0-9 .,'-]{0,48})(?:\s*\((\d{1,2}:\d{2}(?::\d{2})?)\))?\s*:\s+(.+)$/;

const VTT_CUE_RE =
  /^(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3})\s*-->\s*\d{1,2}:\d{2}(?::\d{2})?[.,]\d{3}/;

export function parseTranscriptPreview(rawInput: string): TranscriptPreviewResult {
  const normalized = rawInput.replace(/\r\n/g, "\n").trim();
  const charCount = rawInput.length;

  if (!normalized) {
    return {
      segments: [],
      speakers: [],
      lineCount: 0,
      charCount,
      hasTimestamps: false,
      detectedFormat: "empty",
    };
  }

  const rawLines = normalized.split("\n");
  const segments: TranscriptSegment[] = [];
  const speakerSet = new Set<string>();
  let hasTimestamps = false;
  let sawVtt = false;
  let pendingTimestamp: string | null = null;

  for (const rawLine of rawLines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line === "WEBVTT" || /^\d+$/.test(line)) {
      if (line === "WEBVTT") sawVtt = true;
      continue;
    }

    const vttMatch = line.match(VTT_CUE_RE);
    if (vttMatch?.[1]) {
      sawVtt = true;
      pendingTimestamp = vttMatch[1].replace(",", ".").split(".")[0] ?? vttMatch[1];
      hasTimestamps = true;
      continue;
    }

    let timestamp: string | null = pendingTimestamp;
    let remainder = line;
    pendingTimestamp = null;

    const tsMatch = remainder.match(TIMESTAMP_PREFIX_RE);
    if (tsMatch?.[1] && tsMatch[2]) {
      timestamp = tsMatch[1].split(".")[0] ?? tsMatch[1];
      remainder = tsMatch[2].trim();
      hasTimestamps = true;
    }

    let speaker: string | null = null;
    let text = remainder;

    const speakerMatch = remainder.match(SPEAKER_PREFIX_RE);
    if (speakerMatch?.[1] && speakerMatch[3]) {
      const candidateSpeaker = speakerMatch[1].trim();
      // Avoid misclassifying URLs or generic keys if candidate looks like http/https
      if (!/^https?$/i.test(candidateSpeaker)) {
        speaker = candidateSpeaker;
        if (speakerMatch[2]) {
          timestamp = speakerMatch[2];
          hasTimestamps = true;
        }
        text = speakerMatch[3].trim();
        speakerSet.add(speaker);
      }
    }

    if (!text) continue;

    segments.push({
      id: `S${segments.length + 1}`,
      speaker,
      timestamp,
      text,
    });
  }

  let detectedFormat: TranscriptPreviewResult["detectedFormat"] = "plain-lines";
  if (segments.length === 0) {
    detectedFormat = "empty";
  } else if (sawVtt) {
    detectedFormat = "vtt-srt";
  } else if (speakerSet.size > 0 && hasTimestamps) {
    detectedFormat = "speaker-timestamped";
  } else if (speakerSet.size > 0) {
    detectedFormat = "speaker-labeled";
  }

  return {
    segments,
    speakers: Array.from(speakerSet),
    lineCount: rawLines.length,
    charCount,
    hasTimestamps,
    detectedFormat,
  };
}
