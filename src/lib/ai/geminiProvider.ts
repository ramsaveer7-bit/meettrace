import { ApiError, GoogleGenAI, Type, type Schema } from "@google/genai";
import { getServerAiConfigStatus } from "@/lib/ai/config";
import {
  buildExtractionUserPrompt,
  MEETING_EXTRACTION_SYSTEM_INSTRUCTION,
} from "@/lib/ai/prompts";
import {
  AiProviderError,
  type ExtractionProviderInput,
  type ExtractionProviderOutput,
  type MeetingExtractionProvider,
} from "@/lib/ai/provider";

export const DEFAULT_GEMINI_TIMEOUT_MS = 25_000;

const GEMINI_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description:
        "Brief factual overview of the meeting grounded strictly in the transcript.",
    },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          kind: {
            type: Type.STRING,
            enum: ["decision", "action", "open_question", "suggestion"],
          },
          text: {
            type: Type.STRING,
            description: "Concise extracted statement grounded in the transcript.",
          },
          owner: {
            type: Type.STRING,
            nullable: true,
            description:
              "Responsible person explicitly identified in transcript, or null.",
          },
          deadlineText: {
            type: Type.STRING,
            nullable: true,
            description:
              "Original deadline wording from transcript, or null if unspecified.",
          },
          evidenceLineIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "List of supporting segment IDs such as L001, L004.",
          },
          ownerLineId: {
            type: Type.STRING,
            nullable: true,
            description: "Segment ID establishing the owner, or null.",
          },
          deadlineLineId: {
            type: Type.STRING,
            nullable: true,
            description: "Segment ID establishing the deadline, or null.",
          },
        },
        required: [
          "kind",
          "text",
          "owner",
          "deadlineText",
          "evidenceLineIds",
          "ownerLineId",
          "deadlineLineId",
        ],
      },
    },
  },
  required: ["items"],
};

function classifyGeminiError(err: unknown): AiProviderError {
  if (err instanceof AiProviderError) return err;

  if (err instanceof Error && err.name === "AbortError") {
    return new AiProviderError(
      "TIMEOUT",
      "The AI provider request timed out before completing extraction. Please try again.",
      504,
    );
  }

  if (err instanceof ApiError) {
    if (err.status === 401 || err.status === 403) {
      return new AiProviderError(
        "AUTH_ERROR",
        "Gemini API authentication failed. Verify GEMINI_API_KEY in your server environment.",
        502,
      );
    }
    if (err.status === 404) {
      return new AiProviderError(
        "PROVIDER_ERROR",
        "Configured GEMINI_MODEL was not found or is deprecated (HTTP 404). Update GEMINI_MODEL in .env.local (recommended: gemini-3.5-flash-lite).",
        502,
      );
    }
    if (err.status === 429) {
      return new AiProviderError(
        "QUOTA_EXCEEDED",
        "Gemini API rate limit or quota exceeded. Wait a moment or check your API quota.",
        429,
      );
    }
    return new AiProviderError(
      "PROVIDER_ERROR",
      `Gemini API returned status ${err.status}. Please retry shortly.`,
      502,
    );
  }

  const message = err instanceof Error ? err.message : String(err);
  if (
    /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|fetch failed|network/i.test(
      message,
    )
  ) {
    return new AiProviderError(
      "NETWORK_ERROR",
      "Unable to reach the Google Gemini API due to a network error.",
      502,
    );
  }

  return new AiProviderError(
    "PROVIDER_ERROR",
    "Unexpected error while communicating with the AI provider.",
    502,
  );
}

export class GeminiExtractionProvider implements MeetingExtractionProvider {
  readonly name = "google-gemini";

  async extract(
    input: ExtractionProviderInput,
    options?: { timeoutMs?: number },
  ): Promise<ExtractionProviderOutput> {
    const configStatus = getServerAiConfigStatus();
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";

    if (!configStatus.geminiApiKeyConfigured || !apiKey) {
      throw new AiProviderError(
        "MISSING_API_KEY",
        "GEMINI_API_KEY is not configured on the server. Add it to .env.local and restart the server.",
        503,
      );
    }

    const model = configStatus.effectiveModelName;
    const timeoutMs = options?.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const ai = new GoogleGenAI({ apiKey });
      const userPrompt = buildExtractionUserPrompt({
        title: input.title,
        meetingDate: input.meetingDate,
        segments: input.segments,
      });

      const callModel = () =>
        ai.models.generateContent({
          model,
          contents: userPrompt,
          config: {
            systemInstruction: MEETING_EXTRACTION_SYSTEM_INSTRUCTION,
            responseMimeType: "application/json",
            responseSchema: GEMINI_RESPONSE_SCHEMA,
            temperature: 0.1,
            abortSignal: controller.signal,
          },
        });

      let response;
      try {
        response = await callModel();
      } catch (firstErr) {
        const isTransient =
          (firstErr instanceof ApiError &&
            (firstErr.status === 503 || firstErr.status === 502)) ||
          (firstErr instanceof Error &&
            /ECONNRESET|ETIMEDOUT|fetch failed/i.test(firstErr.message));
        if (!isTransient || controller.signal.aborted) {
          throw firstErr;
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
        response = await callModel();
      }

      const rawText = response.text?.trim() ?? "";
      if (!rawText) {
        const blockReason = response.promptFeedback?.blockReason;
        throw new AiProviderError(
          "EMPTY_RESPONSE",
          blockReason
            ? `AI provider returned no output (blocked: ${blockReason}).`
            : "AI provider returned an empty response.",
          502,
        );
      }

      return {
        rawText,
        model,
        provider: this.name,
      };
    } catch (err) {
      throw classifyGeminiError(err);
    } finally {
      clearTimeout(timer);
    }
  }
}
