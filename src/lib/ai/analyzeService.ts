import {
  buildValidatedAnalysisResult,
  parseAndValidateExtractionJson,
} from "@/lib/ai/postprocess";
import { EXTRACTION_PROMPT_VERSION } from "@/lib/ai/prompts";
import type { MeetingExtractionProvider } from "@/lib/ai/provider";
import type { AnalyzeSuccessResponse } from "@/lib/validation/analysis";
import type { ParsedTranscriptSegment } from "@/lib/validation/transcript";

export async function analyzeTranscriptWithProvider(params: {
  title: string;
  meetingDate: string;
  segments: ParsedTranscriptSegment[];
  speakers: string[];
  provider: MeetingExtractionProvider;
  timeoutMs?: number;
}): Promise<AnalyzeSuccessResponse> {
  const providerOutput = await params.provider.extract(
    {
      title: params.title,
      meetingDate: params.meetingDate,
      segments: params.segments,
      promptVersion: EXTRACTION_PROMPT_VERSION,
    },
    { timeoutMs: params.timeoutMs },
  );

  const validatedJson = parseAndValidateExtractionJson(providerOutput.rawText);

  return buildValidatedAnalysisResult({
    title: params.title,
    meetingDate: params.meetingDate,
    model: providerOutput.model,
    provider: providerOutput.provider,
    promptVersion: EXTRACTION_PROMPT_VERSION,
    segments: params.segments,
    speakers: params.speakers,
    extraction: validatedJson,
  });
}
