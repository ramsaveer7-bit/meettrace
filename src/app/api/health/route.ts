import { NextResponse } from "next/server";
import { getServerAiConfigStatus } from "@/lib/ai/config";
import { getAppLimits } from "@/lib/config/limits";
import {
  isAccessProtectionActive,
  isAccessTokenConfigured,
  isHostedDeployment,
  isPresenterSessionAuthenticated,
  isPublicAiDemoAllowed,
} from "@/lib/security/apiGuard";
import type { AiServiceStatusSummary, HealthResponse } from "@/types/meeting";

export const runtime = "nodejs";

export async function GET(
  request?: Request,
): Promise<NextResponse<HealthResponse>> {
  const aiStatus = getServerAiConfigStatus();
  const hostedDeployment = isHostedDeployment();
  const accessTokenConfigured = isAccessTokenConfigured();
  const publicAiDemoAllowed = isPublicAiDemoAllowed();
  const presenterSessionAuthenticated = request
    ? isPresenterSessionAuthenticated(request)
    : false;

  const authorizedForAi =
    (!hostedDeployment && !accessTokenConfigured) ||
    presenterSessionAuthenticated ||
    (!accessTokenConfigured && publicAiDemoAllowed);

  const aiServiceAvailable = aiStatus.geminiApiKeyConfigured && authorizedForAi;
  const audioProcessingAvailable = aiServiceAvailable;

  let statusSummary: AiServiceStatusSummary = "ai_unavailable";
  let statusMessage = "AI service temporarily unavailable.";

  if (aiServiceAvailable) {
    statusSummary = "ai_available";
    statusMessage = "AI service available.";
  } else if (aiStatus.geminiApiKeyConfigured && accessTokenConfigured) {
    statusSummary = "presenter_required";
    statusMessage = "Presenter access required.";
  } else if (hostedDeployment && !accessTokenConfigured && !publicAiDemoAllowed) {
    statusSummary = "ai_unavailable";
    statusMessage = "AI service temporarily unavailable on this deployment.";
  }

  const limits = getAppLimits();

  const payload: HealthResponse = {
    status: "ok",
    app: "MeetTrace AI",
    version: "0.1.0",
    stage: "stage-14-production-hardened",
    timestamp: new Date().toISOString(),
    runtime: "nodejs",
    checks: {
      geminiApiKeyConfigured: aiStatus.geminiApiKeyConfigured,
      geminiModelConfigured: aiStatus.geminiModelConfigured,
      accessProtectionActive: isAccessProtectionActive(),
      accessTokenConfigured,
      hostedDeployment,
      publicAiDemoAllowed,
      presenterSessionAuthenticated,
      aiServiceAvailable,
      audioProcessingAvailable,
      statusSummary,
      statusMessage,
    },
    limits: {
      maxTranscriptChars: limits.transcript.maxChars,
      maxTranscriptLines: limits.transcript.maxNonEmptyLines,
      maxUploadBytes: limits.transcript.maxUploadBytes,
      maxAudioFileBytes: limits.audio.maxFileBytes,
      supportedTranscriptFormats: limits.transcript.allowedExtensions,
      supportedAudioFormats: limits.audio.allowedExtensions,
      videoUploadSupported: limits.video.supported,
    },
  };

  return NextResponse.json(payload, { status: 200 });
}
