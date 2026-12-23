import { ApiError, createPartFromBase64, GoogleGenAI } from "@google/genai";
import { getServerAiConfigStatus } from "@/lib/ai/config";
import { AiProviderError } from "@/lib/ai/provider";
import type { AudioFormatInfo } from "@/lib/validation/audio";

export const DEFAULT_AUDIO_TIMEOUT_MS = 55_000;
const FALLBACK_AUDIO_MODEL = "gemini-3.5-flash-lite";

export const AUDIO_TRANSCRIPTION_SYSTEM_INSTRUCTION = `You are a strict verbatim meeting audio transcription engine.

Follow these rules without exception:
1. Transcribe the supplied meeting recording accurately and verbatim.
2. Preserve spoken Telugu and English words accurately in their original script or natural bilingual mix when spoken.
3. Retain timestamps like [00:00:12] only when reliably anchored to spoken segments.
4. Use anonymous speaker labels ("Speaker 1:", "Speaker 2:") ONLY when multiple distinct voices can be separated reliably. Never guess or invent real names.
5. Mark unclear or distorted speech explicitly as [inaudible].
6. Do NOT summarize, interpret, extract action items, or add commentary.
7. If the recording contains only silence, static, or background noise with no intelligible human speech, respond strictly with: NO_SPEECH`;

export const AUDIO_TRANSCRIPTION_USER_PROMPT =
  "Transcribe this meeting recording verbatim following the transcription rules. Return plain transcript lines only (or NO_SPEECH if there is no intelligible speech).";

export interface AudioTranscriptionInput {
  audioBytes: Uint8Array;
  formatInfo: AudioFormatInfo;
}

export interface AudioTranscriptionOutput {
  transcript: string;
  model: string;
  provider: string;
}

export interface AudioTranscriptionProvider {
  readonly name: string;
  transcribe(
    input: AudioTranscriptionInput,
    options?: { timeoutMs?: number },
  ): Promise<AudioTranscriptionOutput>;
}

export function getEffectiveAudioModel(): string {
  const override = process.env.GEMINI_AUDIO_MODEL?.trim() ?? "";
  if (override) return override;

  const status = getServerAiConfigStatus();
  // Keep working default when legacy gemini-2.5-flash is configured and returns 404 on newer accounts
  if (
    status.effectiveModelName &&
    status.effectiveModelName !== "gemini-2.5-flash"
  ) {
    return status.effectiveModelName;
  }
  return FALLBACK_AUDIO_MODEL;
}

function classifyAudioProviderError(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;

  if (err instanceof Error && err.name === "AbortError") {
    return new AiProviderError(
      "TIMEOUT",
      "Audio transcription timed out before completion. Try a shorter recording.",
      504,
    );
  }

  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) {
      return new AiProviderError(
        "AUTH_ERROR",
        "Gemini API authentication failed. Verify GEMINI_API_KEY in server configuration.",
        502,
      );
    }
    if (err.status === 400 || err.status === 415) {
      return new AiProviderError(
        "UNSUPPORTED_AUDIO",
        "The audio recording could not be decoded by the transcription provider.",
        415,
      );
    }
    if (err.status === 404) {
      return new AiProviderError(
        "PROVIDER_ERROR",
        "Configured Gemini audio model is unavailable (HTTP 404). Update GEMINI_AUDIO_MODEL or GEMINI_MODEL to gemini-3.5-flash-lite.",
        502,
      );
    }
    if (err.status === 429) {
      return new AiProviderError(
        "QUOTA_EXCEEDED",
        "Gemini API quota or rate limit exceeded. Wait and retry shortly.",
        429,
      );
    }
    return new AiProviderError(
      "PROVIDER_ERROR",
      `Transcription provider returned status ${err.status}.`,
      502,
    );
  }

  const msg = err instanceof Error ? err.message : String(err);
  if (/ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|fetch failed|network/i.test(msg)) {
    return new AiProviderError(
      "NETWORK_ERROR",
      "Network error while contacting the Google Gemini audio API.",
      502,
    );
  }

  return new AiProviderError(
    "PROVIDER_ERROR",
    "Unexpected error while transcribing audio recording.",
    502,
  );
}

export class GeminiAudioTranscriptionProvider
  implements AudioTranscriptionProvider
{
  readonly name = "google-gemini-audio";

  async transcribe(
    input: AudioTranscriptionInput,
    options?: { timeoutMs?: number },
  ): Promise<AudioTranscriptionOutput> {
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    if (!apiKey) {
      throw new AiProviderError(
        "MISSING_API_KEY",
        "GEMINI_API_KEY is not configured on the server.",
        503,
      );
    }

    const model = getEffectiveAudioModel();
    const timeoutMs = options?.timeoutMs ?? DEFAULT_AUDIO_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const ai = new GoogleGenAI({ apiKey });
      const base64Audio = Buffer.from(input.audioBytes).toString("base64");
      const audioPart = createPartFromBase64(
        base64Audio,
        input.formatInfo.canonicalMimeType,
      );

      const response = await ai.models.generateContent({
        model,
        contents: [audioPart, AUDIO_TRANSCRIPTION_USER_PROMPT],
        config: {
          systemInstruction: AUDIO_TRANSCRIPTION_SYSTEM_INSTRUCTION,
          temperature: 0,
          abortSignal: controller.signal,
        },
      });

      const raw = response.text?.trim() ?? "";
      if (!raw) {
        const blockReason = response.promptFeedback?.blockReason;
        throw new AiProviderError(
          "EMPTY_RESPONSE",
          blockReason
            ? `Transcription blocked (${blockReason}).`
            : "Transcription provider returned an empty response.",
          502,
        );
      }

      if (/^NO_SPEECH(?:_DETECTED)?$/i.test(raw)) {
        throw new AiProviderError(
          "EMPTY_AUDIO",
          "No intelligible speech was detected in the recording.",
          422,
        );
      }

      return {
        transcript: raw,
        model,
        provider: this.name,
      };
    } catch (err) {
      throw classifyAudioProviderError(err);
    } finally {
      clearTimeout(timer);
    }
  }
}

export async function transcribeAudioWithProvider(
  input: AudioTranscriptionInput,
  provider: AudioTranscriptionProvider = new GeminiAudioTranscriptionProvider(),
): Promise<AudioTranscriptionOutput> {
  const result = await provider.transcribe(input);
  const trimmed = result.transcript.trim();
  if (!trimmed || /^NO_SPEECH(?:_DETECTED)?$/i.test(trimmed)) {
    throw new AiProviderError(
      "EMPTY_AUDIO",
      "No intelligible speech was detected in the recording.",
      422,
    );
  }
  return {
    ...result,
    transcript: trimmed,
  };
}
