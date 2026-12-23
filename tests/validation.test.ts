import { describe, expect, it } from "vitest";
import {
  ActionItemSchema,
  AnalyzeTranscriptRequestSchema,
  ExplicitDecisionSchema,
} from "@/lib/validation/meeting";

describe("Meeting validation schemas", () => {
  it("accepts an action item when missingOwner and missingDeadline match null fields", () => {
    const valid = ActionItemSchema.safeParse({
      id: "A1",
      task: "Prepare security audit checklist",
      owner: null,
      deadline: null,
      missingOwner: true,
      missingDeadline: true,
      priority: "high",
      evidence: [{ segmentId: "S4", quote: "We need a security audit checklist." }],
      reviewStatus: "pending",
    });

    expect(valid.success).toBe(true);
  });

  it("rejects an action item whose missingOwner flag contradicts null owner", () => {
    const invalid = ActionItemSchema.safeParse({
      id: "A2",
      task: "Send client update",
      owner: null,
      deadline: "Friday",
      missingOwner: false,
      missingDeadline: false,
      priority: null,
      evidence: [{ segmentId: "S7", quote: "Send client update by Friday." }],
      reviewStatus: "pending",
    });

    expect(invalid.success).toBe(false);
  });

  it("requires at least one evidence reference on an explicit decision", () => {
    const invalid = ExplicitDecisionSchema.safeParse({
      id: "D1",
      kind: "explicit_decision",
      statement: "Adopt Postgres for primary storage",
      madeBy: "Priya",
      evidence: [],
      reviewStatus: "pending",
    });

    expect(invalid.success).toBe(false);
  });

  it("rejects empty transcript input on analyze request", () => {
    const invalid = AnalyzeTranscriptRequestSchema.safeParse({
      transcript: "   ",
    });

    expect(invalid.success).toBe(false);
  });
});
