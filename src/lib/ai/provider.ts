import type { ParsedTranscriptSegment } from "@/lib/validation/transcript";

export type AiErrorCode =
  | "MISSING_API_KEY"
  | "AUTH_ERROR"
  | "QUOTA_EXCEEDED"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "EMPTY_RESPONSE"
  | "MALFORMED_JSON"
  | "SCHEMA_VALIDATION_FAILED"
  | "UNSUPPORTED_AUDIO"
  | "EMPTY_AUDIO"
  | "PROVIDER_ERROR";

export class AiProviderError extends Error {
  readonly code: AiErrorCode;
  readonly httpStatus: number;

  constructor(code: AiErrorCode, message: string, httpStatus?: number) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
    this.httpStatus = httpStatus ?? mapAiErrorToHttpStatus(code);
  }
}

export function mapAiErrorToHttpStatus(code: AiErrorCode): number {
  switch (code) {
    case "MISSING_API_KEY":
      return 503;
    case "QUOTA_EXCEEDED":
      return 429;
    case "TIMEOUT":
      return 504;
    case "UNSUPPORTED_AUDIO":
      return 415;
    case "EMPTY_AUDIO":
      return 422;
    case "AUTH_ERROR":
    case "NETWORK_ERROR":
    case "EMPTY_RESPONSE":
    case "MALFORMED_JSON":
    case "SCHEMA_VALIDATION_FAILED":
    case "PROVIDER_ERROR":
      return 502;
  }
}

export interface ExtractionProviderInput {
  title: string;
  meetingDate: string;
  segments: ParsedTranscriptSegment[];
  promptVersion: string;
}

export interface ExtractionProviderOutput {
  rawText: string;
  model: string;
  provider: string;
}

export interface MeetingExtractionProvider {
  readonly name: string;
  extract(
    input: ExtractionProviderInput,
    options?: { timeoutMs?: number },
  ): Promise<ExtractionProviderOutput>;
}
