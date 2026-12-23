import { NextResponse } from "next/server";
import {
  GeminiAudioTranscriptionProvider,
  transcribeAudioWithProvider,
  type AudioTranscriptionProvider,
} from "@/lib/ai/geminiAudio";
import { AiProviderError } from "@/lib/ai/provider";
import { getAppLimits } from "@/lib/config/limits";
import { checkEndpointGuard } from "@/lib/security/apiGuard";
import {
  validateAudioBuffer,
  validateAudioFileMetadata,
} from "@/lib/validation/audio";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function handleTranscribeRequest(
  request: Request,
  provider: AudioTranscriptionProvider = new GeminiAudioTranscriptionProvider(),
): Promise<NextResponse> {
  const blocked = checkEndpointGuard(request, { scope: "ai" });
  if (blocked) return blocked;
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_CONTENT_TYPE",
        error: "Expected multipart/form-data with an audio file and consent.",
      },
      { status: 400 },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_FORM_DATA",
        error: "Unable to parse uploaded multipart form data.",
      },
      { status: 400 },
    );
  }

  const consent = formData.get("consent");
  if (consent !== "true") {
    return NextResponse.json(
      {
        ok: false,
        code: "CONSENT_REQUIRED",
        error:
          "Explicit user consent is required before sending audio recordings to the external AI provider.",
      },
      { status: 400 },
    );
  }

  const fileEntry = formData.get("audio");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      {
        ok: false,
        code: "MISSING_AUDIO",
        error: "No audio file was provided in the upload.",
      },
      { status: 400 },
    );
  }

  const maxAudioBytes = getAppLimits().audio.maxFileBytes;
  // Fast metadata check before buffering full bytes
  const preCheck = validateAudioFileMetadata({
    fileName: fileEntry.name || "recording",
    mimeType: fileEntry.type || "",
    byteLength: fileEntry.size,
  });

  if (!preCheck.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: preCheck.code,
        error: preCheck.error,
        maxBytes: maxAudioBytes,
      },
      { status: preCheck.httpStatus },
    );
  }

  const arrayBuf = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(arrayBuf);

  const signatureCheck = validateAudioBuffer({
    fileName: fileEntry.name || "recording",
    mimeType: fileEntry.type || "",
    bytes,
  });

  if (!signatureCheck.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: signatureCheck.code,
        error: signatureCheck.error,
        maxBytes: maxAudioBytes,
      },
      { status: signatureCheck.httpStatus },
    );
  }

  try {
    // Ephemeral in-memory transcription only — never persist audio bytes to disk
    const output = await transcribeAudioWithProvider(
      {
        audioBytes: bytes,
        formatInfo: signatureCheck.formatInfo,
      },
      provider,
    );

    return NextResponse.json(
      {
        ok: true,
        transcript: output.transcript,
        model: output.model,
        provider: output.provider,
        format: signatureCheck.formatInfo.label,
        mimeType: signatureCheck.formatInfo.canonicalMimeType,
        bytesProcessed: signatureCheck.byteLength,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof AiProviderError) {
      return NextResponse.json(
        {
          ok: false,
          code: err.code,
          error: err.message,
        },
        { status: err.httpStatus },
      );
    }

    return NextResponse.json(
      {
        ok: false,
        code: "PROVIDER_ERROR",
        error: "Unexpected error during server-side audio transcription.",
      },
      { status: 502 },
    );
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleTranscribeRequest(request);
}
