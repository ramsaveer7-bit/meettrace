import { z } from "zod";

export const MAX_TRANSCRIPT_CHARS = 20_000;
export const MAX_TRANSCRIPT_NONEMPTY_LINES = 300;
export const MAX_UPLOAD_BYTES = 256 * 1024; // 256 KB raw UTF-8 ceiling
export const ALLOWED_TRANSCRIPT_EXTENSIONS = [".txt"] as const;

export type TranscriptValidationErrorCode =
  | "EMPTY_CONTENT"
  | "UNSUPPORTED_FILE"
  | "INVALID_BINARY"
  | "INVALID_UTF8"
  | "EXCEEDS_CHAR_LIMIT"
  | "EXCEEDS_LINE_LIMIT"
  | "FILE_TOO_LARGE";

export interface TranscriptLimitsValidationSuccess {
  ok: true;
  normalized: string;
  charCount: number;
  totalLineCount: number;
  nonEmptyLineCount: number;
}

export interface TranscriptLimitsValidationFailure {
  ok: false;
  code: TranscriptValidationErrorCode;
  error: string;
  charCount: number;
  nonEmptyLineCount: number;
}

export type TranscriptLimitsValidationResult =
  | TranscriptLimitsValidationSuccess
  | TranscriptLimitsValidationFailure;

// Disallow NUL and ASCII control bytes except \t (0x09), \n (0x0A), \r (0x0D)
const BINARY_CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function normalizeLineEndings(input: string): string {
  return input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

export function containsBinaryOrControlChars(text: string): boolean {
  return BINARY_CONTROL_CHAR_RE.test(text);
}

export function hasBinaryMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return false;
  // NUL byte anywhere in byte payload indicates binary data
  for (let i = 0; i < bytes.length; i += 1) {
    if (bytes[i] === 0x00) return true;
  }

  // Common binary headers: PDF, ZIP/DOCX/XLSX, PNG, JPEG, GIF, ELF, PE/EXE
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];

  if (b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46) return true; // %PDF
  if (b0 === 0x50 && b1 === 0x4b && b2 === 0x03 && b3 === 0x04) return true; // PK..
  if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4e && b3 === 0x47) return true; // PNG
  if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) return true; // JPEG
  if (b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38) return true; // GIF8
  if (b0 === 0x7f && b1 === 0x45 && b2 === 0x4c && b3 === 0x46) return true; // ELF
  if (b0 === 0x4d && b1 === 0x5a) return true; // MZ

  return false;
}

export function isAllowedTranscriptFileName(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return ALLOWED_TRANSCRIPT_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function decodeAndValidateUtf8FileBytes(
  bytes: Uint8Array,
  fileName: string,
): { ok: true; text: string } | { ok: false; code: TranscriptValidationErrorCode; error: string } {
  if (!isAllowedTranscriptFileName(fileName)) {
    return {
      ok: false,
      code: "UNSUPPORTED_FILE",
      error: `Unsupported file "${fileName}". Only UTF-8 .txt transcript files are supported.`,
    };
  }

  if (bytes.byteLength > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      error: `File exceeds the maximum upload size (${Math.round(MAX_UPLOAD_BYTES / 1024)} KB).`,
    };
  }

  if (bytes.byteLength === 0) {
    return {
      ok: false,
      code: "EMPTY_CONTENT",
      error: "Uploaded file is empty.",
    };
  }

  if (hasBinaryMagicBytes(bytes)) {
    return {
      ok: false,
      code: "INVALID_BINARY",
      error: "Invalid binary content detected. Upload a plain UTF-8 .txt transcript file.",
    };
  }

  let decoded: string;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    decoded = decoder.decode(bytes);
  } catch {
    return {
      ok: false,
      code: "INVALID_UTF8",
      error: "File is not valid UTF-8 encoded text.",
    };
  }

  if (containsBinaryOrControlChars(decoded)) {
    return {
      ok: false,
      code: "INVALID_BINARY",
      error: "File contains unsupported control or binary characters.",
    };
  }

  return { ok: true, text: decoded };
}

export function validateTranscriptLimits(
  rawText: string,
): TranscriptLimitsValidationResult {
  const normalized = normalizeLineEndings(rawText);
  const charCount = normalized.length;

  if (containsBinaryOrControlChars(normalized)) {
    return {
      ok: false,
      code: "INVALID_BINARY",
      error:
        "Transcript contains invalid binary or control characters and cannot be processed.",
      charCount,
      nonEmptyLineCount: 0,
    };
  }

  const lines = normalized.split("\n");
  const nonEmptyLineCount = lines.filter((line) => line.trim().length > 0).length;

  if (nonEmptyLineCount === 0) {
    return {
      ok: false,
      code: "EMPTY_CONTENT",
      error: "Transcript content is empty. Paste text or upload a .txt file.",
      charCount,
      nonEmptyLineCount: 0,
    };
  }

  if (charCount > MAX_TRANSCRIPT_CHARS) {
    return {
      ok: false,
      code: "EXCEEDS_CHAR_LIMIT",
      error: `Transcript exceeds the ${MAX_TRANSCRIPT_CHARS.toLocaleString()} character limit (${charCount.toLocaleString()} characters provided).`,
      charCount,
      nonEmptyLineCount,
    };
  }

  if (nonEmptyLineCount > MAX_TRANSCRIPT_NONEMPTY_LINES) {
    return {
      ok: false,
      code: "EXCEEDS_LINE_LIMIT",
      error: `Transcript exceeds the ${MAX_TRANSCRIPT_NONEMPTY_LINES} non-empty line limit (${nonEmptyLineCount} non-empty lines provided).`,
      charCount,
      nonEmptyLineCount,
    };
  }

  return {
    ok: true,
    normalized,
    charCount,
    totalLineCount: lines.length,
    nonEmptyLineCount,
  };
}

export const ParsedTranscriptSegmentSchema = z.object({
  id: z.string().regex(/^L\d{3,}$/),
  speaker: z.string().min(1).nullable(),
  timestamp: z.string().min(1).nullable(),
  text: z.string().min(1),
  originalLine: z.number().int().positive(),
});

export const IngestTranscriptRequestSchema = z.object({
  title: z.string().trim().max(200).optional(),
  meetingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Meeting date must use YYYY-MM-DD format.")
    .optional(),
  transcript: z.string(),
});

export type ParsedTranscriptSegment = z.infer<
  typeof ParsedTranscriptSegmentSchema
>;
