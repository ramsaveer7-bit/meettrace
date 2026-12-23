import { NextResponse } from "next/server";
import { getServerAiConfigStatus } from "@/lib/ai/config";
import {
  isAccessProtectionActive,
  isAccessTokenConfigured,
  isHostedDeployment,
  isPublicAiDemoAllowed,
} from "@/lib/security/apiGuard";
import type { HealthResponse } from "@/types/meeting";

export const runtime = "nodejs";

export async function GET(): Promise<NextResponse<HealthResponse>> {
  const aiStatus = getServerAiConfigStatus();

  const payload: HealthResponse = {
    status: "ok",
    app: "MeetTrace AI",
    version: "0.1.0",
    stage: "stage-12-production-ready",
    timestamp: new Date().toISOString(),
    runtime: "nodejs",
    checks: {
      geminiApiKeyConfigured: aiStatus.geminiApiKeyConfigured,
      geminiModelConfigured: aiStatus.geminiModelConfigured,
      accessProtectionActive: isAccessProtectionActive(),
      accessTokenConfigured: isAccessTokenConfigured(),
      hostedDeployment: isHostedDeployment(),
      publicAiDemoAllowed: isPublicAiDemoAllowed(),
    },
  };

  return NextResponse.json(payload, { status: 200 });
}
