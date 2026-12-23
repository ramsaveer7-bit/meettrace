import { NextResponse } from "next/server";
import { stripTranscriptExtension } from "@/lib/parsers/subtitles";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { checkEndpointGuard } from "@/lib/security/apiGuard";
import {
  decodeAndNormalizeTranscriptFileBytes,
  IngestTranscriptRequestSchema,
  type TranscriptValidationErrorCode,
} from "@/lib/validation/transcript";

export const runtime = "nodejs";
export const maxDuration = 30;

function mapErrorStatus(code: TranscriptValidationErrorCode): number {
  switch (code) {
    case "UNSUPPORTED_FILE":
      return 415;
    case "FILE_TOO_LARGE":
    case "EXCEEDS_CHAR_LIMIT":
    case "EXCEEDS_LINE_LIMIT":
      return 413;
    default:
      return 400;
  }
}

function getDefaultTitle(rawTitle: string | null | undefined, fileName: string | null): string {
  const trimmed = rawTitle?.trim() ?? "";
  if (trimmed.length > 0) return trimmed.slice(0, 200);
  if (fileName) {
    const stripped = stripTranscriptExtension(fileName);
    if (stripped.length > 0) return stripped.slice(0, 200);
  }
  return "Untitled Meeting";
}

function getDefaultDate(rawDate: string | null | undefined): string {
  const trimmed = rawDate?.trim() ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  return new Date().toISOString().slice(0, 10);
}

export async function POST(request: Request): Promise<NextResponse> {
  const blocked = checkEndpointGuard(request, { scope: "utility" });
  if (blocked) return blocked;

  const contentType = request.headers.get("content-type") ?? "";
  let transcriptText = "";
  let title: string | null | undefined;
  let meetingDate: string | null | undefined;
  let fileName: string | null = null;

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { ok: false, code: "INVALID_FORMAT", error: "Malformed multipart form payload." },
        { status: 400 },
      );
    }

    const fileEntry = formData.get("file");
    const rawTitle = formData.get("title");
    const rawDate = formData.get("meetingDate");
    title = typeof rawTitle === "string" ? rawTitle : undefined;
    meetingDate = typeof rawDate === "string" ? rawDate : undefined;

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { ok: false, code: "EMPTY_CONTENT", error: "No transcript file was uploaded." },
        { status: 400 },
      );
    }

    fileName = fileEntry.name;
    const buffer = new Uint8Array(await fileEntry.arrayBuffer());
    const decoded = decodeAndNormalizeTranscriptFileBytes(buffer, fileEntry.name);

    if (!decoded.ok) {
      return NextResponse.json(
        { ok: false, code: decoded.code, error: decoded.error },
        { status: mapErrorStatus(decoded.code) },
      );
    }

    transcriptText = decoded.text;
  } else {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, code: "INVALID_FORMAT", error: "Invalid JSON request body." },
        { status: 400 },
      );
    }

    const parsed = IngestTranscriptRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_FORMAT",
          error: parsed.error.issues[0]?.message ?? "Request validation failed.",
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    title = parsed.data.title;
    meetingDate = parsed.data.meetingDate;
    transcriptText = parsed.data.transcript;
  }

  const processed = processTranscriptInput(transcriptText);
  if (!processed.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: processed.code,
        error: processed.error,
        charCount: processed.charCount,
        nonEmptyLineCount: processed.nonEmptyLineCount,
      },
      { status: mapErrorStatus(processed.code) },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      title: getDefaultTitle(title, fileName),
      meetingDate: getDefaultDate(meetingDate),
      fileName,
      segments: processed.segments,
      speakers: processed.speakers,
      stats: processed.stats,
    },
    { status: 200 },
  );
}
