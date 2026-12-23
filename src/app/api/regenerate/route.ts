import { NextResponse } from "next/server";
import { z } from "zod";
import { regenerateReportFromReviewedItems } from "@/lib/report/regenerate";
import { checkEndpointGuard } from "@/lib/security/apiGuard";
import { MeetingReportSchema } from "@/lib/validation/meeting";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_REGENERATE_BODY_BYTES = 512 * 1024;

const RegenerateRequestSchema = z.object({
  report: MeetingReportSchema,
});

export async function POST(request: Request): Promise<NextResponse> {
  const blocked = checkEndpointGuard(request, { scope: "utility" });
  if (blocked) return blocked;

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_REGENERATE_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Regenerate request payload exceeds 512 KB limit." },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    const rawBody = await request.text();
    if (Buffer.byteLength(rawBody, "utf8") > MAX_REGENERATE_BODY_BYTES) {
      return NextResponse.json(
        { ok: false, error: "Regenerate request payload exceeds 512 KB limit." },
        { status: 413 },
      );
    }
    body = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = RegenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: "Invalid MeetingReport payload for regeneration.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const regenerated = regenerateReportFromReviewedItems(parsed.data.report);

  return NextResponse.json(
    {
      ok: true,
      report: regenerated,
    },
    { status: 200 },
  );
}
