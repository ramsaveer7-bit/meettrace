import { DEFAULT_APP_LIMITS, getAppLimits } from "@/lib/config/limits";

export const MAX_AUDIO_FILE_BYTES = DEFAULT_APP_LIMITS.audio.maxFileBytes;

export type SupportedAudioFormat = "wav" | "mp3" | "m4a";

export interface AudioFormatInfo {
  format: SupportedAudioFormat;
  canonicalMimeType: "audio/wav" | "audio/mpeg" | "audio/mp4";
  label: string;
}

const EXTENSION_MAP: Record<string, AudioFormatInfo> = {
  ".wav": { format: "wav", canonicalMimeType: "audio/wav", label: "WAV" },
  ".mp3": { format: "mp3", canonicalMimeType: "audio/mpeg", label: "MP3" },
  ".m4a": { format: "m4a", canonicalMimeType: "audio/mp4", label: "M4A" },
};

const MIME_MAP: Record<string, SupportedAudioFormat> = {
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/vnd.wave": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/m4a": "m4a",
  "audio/aac": "m4a",
};

function getLowerExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot >= 0 ? fileName.slice(dot).toLowerCase() : "";
}

function matchesAscii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i += 1) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

export function detectAudioSignature(
  bytes: Uint8Array,
): SupportedAudioFormat | null {
  if (bytes.length < 12) return null;

  // WAV: "RIFF" at 0..3 and "WAVE" at 8..11
  if (matchesAscii(bytes, 0, "RIFF") && matchesAscii(bytes, 8, "WAVE")) {
    return "wav";
  }

  // MP3: "ID3" tag OR MPEG frame sync (0xFF followed by 0xE0..0xFF mask, excluding 0xFF 0xFF)
  const b0 = bytes[0] ?? 0;
  const b1 = bytes[1] ?? 0;
  if (
    matchesAscii(bytes, 0, "ID3") ||
    (b0 === 0xff && (b1 & 0xe0) === 0xe0 && b1 !== 0xff)
  ) {
    return "mp3";
  }

  // M4A / ISO BMFF: "ftyp" at bytes 4..7
  if (matchesAscii(bytes, 4, "ftyp")) {
    return "m4a";
  }

  return null;
}

export function hasEmptyWavPayload(bytes: Uint8Array): boolean {
  if (!matchesAscii(bytes, 0, "RIFF") || !matchesAscii(bytes, 8, "WAVE")) {
    return false;
  }
  // Standard minimal PCM WAV is 44 bytes header; data chunk size <= 0 means empty audio
  if (bytes.length <= 44) return true;
  // Locate "data" subchunk if present
  for (let i = 12; i <= Math.min(bytes.length - 8, 256); i += 1) {
    if (matchesAscii(bytes, i, "data")) {
      const size =
        (bytes[i + 4] ?? 0) |
        ((bytes[i + 5] ?? 0) << 8) |
        ((bytes[i + 6] ?? 0) << 16) |
        ((bytes[i + 7] ?? 0) << 24);
      return size <= 0;
    }
  }
  return false;
}

export type AudioValidationResult =
  | {
      ok: true;
      formatInfo: AudioFormatInfo;
      byteLength: number;
    }
  | {
      ok: false;
      code:
        | "EMPTY_AUDIO"
        | "FILE_TOO_LARGE"
        | "UNSUPPORTED_FORMAT"
        | "INVALID_SIGNATURE";
      error: string;
      httpStatus: number;
    };

export function validateAudioFileMetadata(params: {
  fileName: string;
  mimeType: string;
  byteLength: number;
}): { ok: true; formatInfo: AudioFormatInfo } | { ok: false; code: "EMPTY_AUDIO" | "FILE_TOO_LARGE" | "UNSUPPORTED_FORMAT"; error: string; httpStatus: number } {
  if (params.byteLength <= 0) {
    return {
      ok: false,
      code: "EMPTY_AUDIO",
      error: "The selected audio file is empty (0 bytes).",
      httpStatus: 400,
    };
  }

  const maxBytes = getAppLimits().audio.maxFileBytes;
  if (params.byteLength > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, "");
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      error: `Audio file exceeds the ${maxMb} MB limit (${(params.byteLength / (1024 * 1024)).toFixed(2)} MB uploaded).`,
      httpStatus: 413,
    };
  }

  const ext = getLowerExtension(params.fileName);
  const byExt = EXTENSION_MAP[ext];
  const normalizedMime = params.mimeType.trim().toLowerCase().split(";")[0] ?? "";
  const byMimeFormat = normalizedMime ? MIME_MAP[normalizedMime] : undefined;

  if (!byExt && !byMimeFormat) {
    return {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
      error: "Unsupported audio format. Allowed formats: MP3, WAV, and M4A.",
      httpStatus: 415,
    };
  }

  if (byExt && byMimeFormat && byExt.format !== byMimeFormat) {
    return {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
      error: `File extension (${ext}) does not match declared audio MIME type (${normalizedMime}).`,
      httpStatus: 415,
    };
  }

  const resolvedFormat =
    byExt ??
    Object.values(EXTENSION_MAP).find((info) => info.format === byMimeFormat);

  if (!resolvedFormat) {
    return {
      ok: false,
      code: "UNSUPPORTED_FORMAT",
      error: "Unsupported audio format. Allowed formats: MP3, WAV, and M4A.",
      httpStatus: 415,
    };
  }

  return { ok: true, formatInfo: resolvedFormat };
}

export function validateAudioBuffer(params: {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
}): AudioValidationResult {
  const metaCheck = validateAudioFileMetadata({
    fileName: params.fileName,
    mimeType: params.mimeType,
    byteLength: params.bytes.length,
  });

  if (!metaCheck.ok) return metaCheck;

  const detected = detectAudioSignature(params.bytes);
  if (!detected) {
    return {
      ok: false,
      code: "INVALID_SIGNATURE",
      error:
        "Invalid audio file content. File signature does not match a valid MP3, WAV, or M4A recording.",
      httpStatus: 415,
    };
  }

  if (detected !== metaCheck.formatInfo.format) {
    return {
      ok: false,
      code: "INVALID_SIGNATURE",
      error: `Audio binary content (${detected.toUpperCase()}) does not match the declared ${metaCheck.formatInfo.label} file type.`,
      httpStatus: 415,
    };
  }

  if (detected === "wav" && hasEmptyWavPayload(params.bytes)) {
    return {
      ok: false,
      code: "EMPTY_AUDIO",
      error: "WAV recording contains no audio sample data.",
      httpStatus: 400,
    };
  }

  return {
    ok: true,
    formatInfo: metaCheck.formatInfo,
    byteLength: params.bytes.length,
  };
}
