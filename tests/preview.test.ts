import { describe, expect, it } from "vitest";
import { ILLUSTRATIVE_SAMPLE_REPORT } from "@/data/sampleMeeting";
import { parseTranscriptPreview } from "@/lib/parsers/preview";
import { computeDashboardMetrics } from "@/lib/storage/sessionState";

describe("parseTranscriptPreview", () => {
  it("retains speaker labels, timestamps, and sequential segment IDs", () => {
    const input = [
      "[00:00:14] Maya Lin: Finalize the v2.4 rollout date.",
      "[00:00:42] David Park: Staging load tests passed.",
      "Priya Nair (00:01:15): Upgrade worker to 3.2.",
    ].join("\n");

    const result = parseTranscriptPreview(input);
    expect(result.detectedFormat).toBe("speaker-timestamped");
    expect(result.speakers).toEqual(["Maya Lin", "David Park", "Priya Nair"]);
    expect(result.hasTimestamps).toBe(true);
    expect(result.segments).toEqual([
      {
        id: "S1",
        speaker: "Maya Lin",
        timestamp: "00:00:14",
        text: "Finalize the v2.4 rollout date.",
      },
      {
        id: "S2",
        speaker: "David Park",
        timestamp: "00:00:42",
        text: "Staging load tests passed.",
      },
      {
        id: "S3",
        speaker: "Priya Nair",
        timestamp: "00:01:15",
        text: "Upgrade worker to 3.2.",
      },
    ]);
  });

  it("handles WebVTT cues and preserves speaker attribution", () => {
    const vtt = [
      "WEBVTT",
      "",
      "00:00:05.000 --> 00:00:09.000",
      "Elena: We need a security review before Friday.",
    ].join("\n");

    const result = parseTranscriptPreview(vtt);
    expect(result.detectedFormat).toBe("vtt-srt");
    expect(result.speakers).toEqual(["Elena"]);
    expect(result.segments[0]?.timestamp).toBe("00:00:05");
  });

  it("returns empty state for whitespace-only input", () => {
    const result = parseTranscriptPreview("   \n  ");
    expect(result.detectedFormat).toBe("empty");
    expect(result.segments).toEqual([]);
    expect(result.speakers).toEqual([]);
  });
});

describe("computeDashboardMetrics", () => {
  it("returns zero counts when no reports exist", () => {
    expect(computeDashboardMetrics([])).toEqual({
      totalMeetings: 0,
      extractedActions: 0,
      missingOwners: 0,
      pendingReviews: 0,
    });
  });

  it("computes real counts from report records", () => {
    const metrics = computeDashboardMetrics([ILLUSTRATIVE_SAMPLE_REPORT]);
    expect(metrics.totalMeetings).toBe(1);
    expect(metrics.extractedActions).toBe(4);
    expect(metrics.missingOwners).toBe(2);
    expect(metrics.pendingReviews).toBe(9);
  });
});
