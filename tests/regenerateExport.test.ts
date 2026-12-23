import { describe, expect, it } from "vitest";
import { POST as regeneratePost } from "@/app/api/regenerate/route";
import { ILLUSTRATIVE_SAMPLE_REPORT } from "@/data/sampleMeeting";
import {
  exportReportAsJson,
  exportReportAsMarkdown,
  parseImportedReportJson,
} from "@/lib/report/export";
import { regenerateReportFromReviewedItems } from "@/lib/report/regenerate";
import type { MeetingReport } from "@/types/meeting";

describe("Stage 7 report regeneration and JSON/Markdown export/import", () => {
  it("includes confirmed items only and excludes rejected/unconfirmed items during regeneration", async () => {
    const editedReport: MeetingReport = {
      ...ILLUSTRATIVE_SAMPLE_REPORT,
      decisions: ILLUSTRATIVE_SAMPLE_REPORT.decisions.map((d, idx) =>
        idx === 0
          ? {
              ...d,
              statement:
                "Human-edited decision: upgrade PDF worker to 3.2 immediately.",
              wasEdited: true,
              reviewStatus: "confirmed",
            }
          : { ...d, reviewStatus: "rejected" },
      ),
      actionItems: ILLUSTRATIVE_SAMPLE_REPORT.actionItems.map((a, idx) =>
        idx === 2
          ? {
              ...a,
              owner: "Platform Team Lead",
              missingOwner: false,
              wasEdited: true,
              reviewerSuppliedFields: ["owner"],
              reviewStatus: "confirmed",
            }
          : a,
      ),
    };

    const req = new Request("http://localhost:3000/api/regenerate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report: editedReport }),
    });

    const res = await regeneratePost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; report: MeetingReport };
    expect(json.ok).toBe(true);
    expect(json.report.generationMeta.regeneratedCount).toBe(1);
    expect(json.report.generationMeta.lastRegeneratedAt).not.toBeNull();
    expect(json.report.generationMeta.approvedDigest).toBeDefined();

    // Human edit preserved verbatim
    expect(json.report.decisions[0]?.statement).toBe(
      "Human-edited decision: upgrade PDF worker to 3.2 immediately.",
    );
    expect(json.report.actionItems[2]?.owner).toBe("Platform Team Lead");

    // Rejected decision excluded & only confirmed decision included in regenerated summary bullets
    const decisionSection = json.report.summarySections.find((s) =>
      s.heading.includes("Decisions"),
    );
    expect(decisionSection?.bullets).toHaveLength(1);
    expect(decisionSection?.bullets[0]?.text).toContain(
      "Human-edited decision",
    );
  });

  it("round-trips MeetingReport via JSON export/import and rejects malformed JSON", () => {
    const exported = exportReportAsJson(ILLUSTRATIVE_SAMPLE_REPORT);
    const imported = parseImportedReportJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.report.id).toBe(ILLUSTRATIVE_SAMPLE_REPORT.id);
      expect(imported.report.actionItems).toHaveLength(
        ILLUSTRATIVE_SAMPLE_REPORT.actionItems.length,
      );
    }

    const badJson = parseImportedReportJson("{bad json");
    expect(badJson.ok).toBe(false);

    const wrongSchema = parseImportedReportJson(JSON.stringify({ title: "x" }));
    expect(wrongSchema.ok).toBe(false);
  });

  it("exports Markdown report strictly from confirmed items, excluding rejected and pending items", () => {
    const modified = regenerateReportFromReviewedItems({
      ...ILLUSTRATIVE_SAMPLE_REPORT,
      decisions: ILLUSTRATIVE_SAMPLE_REPORT.decisions.map((d, i) =>
        i === 0
          ? { ...d, reviewStatus: "confirmed" }
          : { ...d, reviewStatus: "rejected" },
      ),
      actionItems: ILLUSTRATIVE_SAMPLE_REPORT.actionItems.map((a, i) =>
        i === 3 ? { ...a, reviewStatus: "confirmed" } : a,
      ),
    });

    const md = exportReportAsMarkdown(modified);
    expect(md).toContain(modified.title);
    expect(md).toContain("Needs owner");
    expect(md).toContain("Needs deadline");
    expect(md).toContain("D1 [Confirmed]");
    expect(md).not.toContain("D2 [Confirmed]");
    // Pending A1 was not confirmed, so it must be excluded from Action Items table
    expect(md).not.toContain("(A1)");
    // Confirmed A4 must appear
    expect(md).toContain("(A4)");
    expect(md).toContain("## 7. Evidence Appendix");
    expect(md).toContain("## 8. Review Summary");
  });
});
