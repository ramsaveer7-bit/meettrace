import { NextResponse } from "next/server";
import { analyzeTranscriptWithProvider } from "@/lib/ai/analyzeService";
import { GeminiExtractionProvider } from "@/lib/ai/geminiProvider";
import { EXTRACTION_PROMPT_VERSION } from "@/lib/ai/prompts";
import { AiProviderError } from "@/lib/ai/provider";
import { getAppLimits } from "@/lib/config/limits";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { checkEndpointGuard } from "@/lib/security/apiGuard";
import { AnalyzeRequestSchema } from "@/lib/validation/analysis";
import { MeetingReportSchema } from "@/lib/validation/meeting";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request): Promise<NextResponse> {
  const blocked = checkEndpointGuard(request, { scope: "ai" });
  if (blocked) return blocked;
  const maxAnalyzeBodyBytes = getAppLimits().transcript.maxAnalyzeBodyBytes;
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > maxAnalyzeBodyBytes) {
    return NextResponse.json(
      {
        ok: false,
        code: "PAYLOAD_TOO_LARGE",
        error: `Analyze request payload exceeds the ${Math.round(maxAnalyzeBodyBytes / 1024)} KB server limit.`,
      },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > maxAnalyzeBodyBytes) {
      return NextResponse.json(
        {
          ok: false,
          code: "PAYLOAD_TOO_LARGE",
          error: `Analyze request payload exceeds the ${Math.round(maxAnalyzeBodyBytes / 1024)} KB server limit.`,
        },
        { status: 413 },
      );
    }
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_JSON",
        error: "Invalid JSON request body.",
      },
      { status: 400 },
    );
  }

  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Request validation failed.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  // Always reparse and validate transcript limits on the server
  const processed = processTranscriptInput(parsed.data.transcript);
  if (!processed.ok) {
    const status =
      processed.code === "EXCEEDS_CHAR_LIMIT" ||
      processed.code === "EXCEEDS_LINE_LIMIT"
        ? 413
        : 400;
    return NextResponse.json(
      {
        ok: false,
        code: processed.code,
        error: processed.error,
      },
      { status },
    );
  }

  const title = parsed.data.title?.trim() || "Untitled Meeting";
  const meetingDate =
    parsed.data.meetingDate?.trim() || new Date().toISOString().slice(0, 10);

  try {
    const result = await analyzeTranscriptWithProvider({
      title,
      meetingDate,
      segments: processed.segments,
      speakers: processed.speakers,
      provider: new GeminiExtractionProvider(),
    });

    const reportCheck = MeetingReportSchema.safeParse(result.report);
    if (!reportCheck.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "SCHEMA_VALIDATION_FAILED",
          error: "Generated meeting report failed schema validation.",
          promptVersion: EXTRACTION_PROMPT_VERSION,
        },
        { status: 502 },
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof AiProviderError) {
      return NextResponse.json(
        {
          ok: false,
          code: err.code,
          error: err.message,
          promptVersion: EXTRACTION_PROMPT_VERSION,
        },
        { status: err.httpStatus },
      );
    }

    return NextResponse.json(
      {
        ok: false,
        code: "PROVIDER_ERROR",
        error: "Unexpected error during meeting analysis.",
        promptVersion: EXTRACTION_PROMPT_VERSION,
      },
      { status: 502 },
    );
  }
}
