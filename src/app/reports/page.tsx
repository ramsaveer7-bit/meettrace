"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileJson,
  Printer,
  RefreshCw,
  SplitSquareHorizontal,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { FollowUpToolsPanel } from "@/components/reports/FollowUpToolsPanel";
import { apiUrl } from "@/lib/config/apiBase";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ILLUSTRATIVE_SAMPLE_REPORT } from "@/data/sampleMeeting";
import { computeAccountabilityMetrics } from "@/lib/report/accountability";
import {
  exportReportAsJson,
  exportReportAsMarkdown,
} from "@/lib/report/export";
import {
  buildExecutiveSummaryLines,
  extractApprovedReportData,
  isReportOutdated,
} from "@/lib/report/regenerate";
import {
  getActiveStoredReport,
  isLocalHistoryEnabled,
  saveActiveSessionReport,
  saveAnalyzedReport,
} from "@/lib/storage/sessionState";
import { cn } from "@/lib/utils/cn";
import type { MeetingReport } from "@/types/meeting";

function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function ReportPage() {
  const [report, setReport] = useState<MeetingReport>(ILLUSTRATIVE_SAMPLE_REPORT);
  const [isLiveReport, setIsLiveReport] = useState(false);
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const requestedId = params.get("id");
      const stored = getActiveStoredReport(requestedId);
      if (stored) {
        setReport(stored);
        setIsLiveReport(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const approved = extractApprovedReportData(report);
  const accountability = computeAccountabilityMetrics(report);
  const executiveLines = buildExecutiveSummaryLines(report);
  const outdated = isReportOutdated(report);
  const segMap = new Map(report.segments.map((s) => [s.id, s]));

  const safeSlug =
    report.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "meeting-report";

  const generatedAtLabel = (
    report.generationMeta.lastRegeneratedAt ?? report.updatedAt
  )
    .slice(0, 19)
    .replace("T", " ");

  async function handleRegenerateReport() {
    if (regenerating) return;
    setRegenerating(true);
    setErrorMessage(null);
    setStatusNotice(null);

    try {
      const res = await fetch(apiUrl("/api/regenerate"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report }),
      });

      const json = (await res.json()) as {
        ok: boolean;
        report?: MeetingReport;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.report) {
        setErrorMessage(
          json.error ?? `Regeneration failed (HTTP ${res.status}).`,
        );
        return;
      }

      setReport(json.report);
      if (isLiveReport) {
        saveActiveSessionReport(json.report);
        if (isLocalHistoryEnabled()) {
          saveAnalyzedReport(json.report);
        }
      }
      setStatusNotice(
        `Report rebuilt (v${json.report.generationMeta.regeneratedCount + 1}) from ${extractApprovedReportData(json.report).reviewSummary.confirmedCount} confirmed finding(s). Exports unlocked.`,
      );
    } catch {
      setErrorMessage("Network error while regenerating report.");
    } finally {
      setRegenerating(false);
    }
  }

  function handleExportJson() {
    if (outdated) return;
    const json = exportReportAsJson(report);
    downloadTextFile(`${safeSlug}.json`, json, "application/json;charset=utf-8");
    setStatusNotice("Saved complete session JSON.");
  }

  function handleExportMarkdown() {
    if (outdated) return;
    const md = exportReportAsMarkdown(report);
    downloadTextFile(`${safeSlug}.md`, md, "text/markdown;charset=utf-8");
    setStatusNotice("Downloaded approved meeting report as Markdown (.md).");
  }

  async function handleCopyMarkdown() {
    if (outdated) return;
    setErrorMessage(null);
    try {
      const md = exportReportAsMarkdown(report);
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setStatusNotice("Copied formatted report to clipboard.");
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setErrorMessage(
        "Clipboard access was blocked by the browser. Use Export Markdown instead.",
      );
    }
  }

  function handlePrintPdf() {
    if (outdated) return;
    window.print();
  }

  return (
    <div className="space-y-6">
      <div className="no-print space-y-4">
        <PageHeader
          title="Meeting Report & Export"
          description="Evidence-backed report generated strictly from reviewer-approved findings."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={
                  isLiveReport
                    ? `/workspace?id=${encodeURIComponent(report.id)}`
                    : "/workspace"
                }
              >
                <Button variant="secondary" size="sm">
                  <SplitSquareHorizontal
                    className="h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  <span>Back to Workspace</span>
                </Button>
              </Link>

              <Button
                variant={outdated ? "primary" : "secondary"}
                size="sm"
                disabled={regenerating}
                onClick={() => void handleRegenerateReport()}
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", regenerating && "animate-spin")}
                  aria-hidden="true"
                />
                <span>
                  {regenerating
                    ? "Regenerating…"
                    : outdated
                      ? "Regenerate Report"
                      : "Rebuild Report"}
                </span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                disabled={outdated || regenerating}
                onClick={() => void handleCopyMarkdown()}
                title={
                  outdated
                    ? "Regenerate report before copying"
                    : "Copy approved Markdown report to clipboard"
                }
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copied ? "Copied" : "Copy Report"}</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                disabled={outdated || regenerating}
                onClick={handleExportMarkdown}
                title={
                  outdated
                    ? "Regenerate report before downloading Markdown"
                    : "Download approved meeting report as Markdown"
                }
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export Markdown</span>
              </Button>

              <Button
                variant="secondary"
                size="sm"
                disabled={outdated || regenerating}
                onClick={() => setExportConfirmOpen(true)}
                title={
                  outdated
                    ? "Regenerate report before exporting session JSON"
                    : "Export complete session JSON"
                }
              >
                <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export JSON</span>
              </Button>

              <Button
                variant="primary"
                size="sm"
                disabled={outdated || regenerating}
                onClick={handlePrintPdf}
                title={
                  outdated
                    ? "Regenerate report before printing PDF"
                    : "Print or save A4 PDF"
                }
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Print / Save PDF</span>
              </Button>
            </div>
          }
        />

        {outdated ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/70 px-4 py-3 text-xs text-[var(--text-primary)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">
                  Report Outdated — Regeneration Required Before Export
                </p>
                <p className="text-[var(--text-secondary)]">
                  Reviewer changes were made after the last report build. Export
                  and PDF printing are locked until you regenerate the report from
                  approved findings.
                </p>
              </div>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={regenerating}
              onClick={() => void handleRegenerateReport()}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", regenerating && "animate-spin")}
                aria-hidden="true"
              />
              <span>Regenerate Report</span>
            </Button>
          </div>
        ) : null}

        {statusNotice ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--status-decision-border)] bg-[var(--accent-secondary)] px-4 py-2 text-xs font-medium text-[var(--accent-secondary-text)]">
            {statusNotice}
          </div>
        ) : null}

        {errorMessage ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-2 text-xs font-medium text-[var(--status-danger)]"
          >
            {errorMessage}
          </div>
        ) : null}
      </div>

      {/* Printable A4 Document Sheet */}
      <article className="print-sheet mx-auto max-w-4xl rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-sm)] sm:p-10">
        {/* 1. Report Header */}
        <header className="border-b border-[var(--border-subtle)] pb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono-code text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                MeetTrace AI · Evidence-Backed Meeting Report
              </span>
              <p className="text-[11px] text-[var(--text-muted)]">
                Every decision backed by evidence. Every task accounted for.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {outdated ? (
                <Badge variant="warning">Outdated · Regenerate Required</Badge>
              ) : null}
              {report.id.startsWith("demo-backup-") ? (
                <Badge variant="warning">
                  Previously Analyzed Example · v{report.generationMeta.regeneratedCount + 1}
                </Badge>
              ) : isLiveReport ? (
                <Badge variant="decision">
                  Approved Report · v{report.generationMeta.regeneratedCount + 1}
                </Badge>
              ) : (
                <Badge variant="warning">Illustrative Sample Content</Badge>
              )}
            </div>
          </div>

          <h2 className="font-editorial text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            {report.title}
          </h2>

          <dl className="mt-4 grid gap-x-6 gap-y-2 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
            <div>
              <dt className="inline font-medium text-[var(--text-muted)]">
                Meeting Date:{" "}
              </dt>
              <dd className="font-mono-code inline text-[var(--text-primary)]">
                {report.createdAt.slice(0, 10)}
              </dd>
            </div>
            <div>
              <dt className="inline font-medium text-[var(--text-muted)]">
                Report Generated:{" "}
              </dt>
              <dd className="font-mono-code inline text-[var(--text-primary)]">
                {generatedAtLabel} UTC
              </dd>
            </div>
            <div>
              <dt className="inline font-medium text-[var(--text-muted)]">
                Identified Participants:{" "}
              </dt>
              <dd className="inline text-[var(--text-primary)]">
                {approved.identifiedParticipants.length > 0
                  ? approved.identifiedParticipants.join(", ")
                  : "Not identified in transcript"}
              </dd>
            </div>
            <div>
              <dt className="inline font-medium text-[var(--text-muted)]">
                Report ID:{" "}
              </dt>
              <dd className="font-mono-code inline text-[var(--text-primary)]">
                {report.id}
              </dd>
            </div>
          </dl>
        </header>

        {/* 2. Executive Summary */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <h3 className="mb-3 text-base font-semibold text-[var(--text-primary)]">
            2. Executive Summary
          </h3>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--text-primary)]">
            {executiveLines.map((line, idx) => (
              <li key={idx}>{line}</li>
            ))}
          </ul>

          {report.generationMeta.regeneratedCount > 0 &&
          report.summarySections.length > 0 ? (
            <div className="mt-4 space-y-3 border-t border-[var(--border-subtle)] pt-4">
              {report.summarySections.map((sec) => (
                <div key={sec.heading}>
                  <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {sec.heading}
                  </h4>
                  <ul className="list-disc space-y-1 pl-5 text-xs text-[var(--text-secondary)]">
                    {sec.bullets.map((bullet, idx) => (
                      <li key={idx}>
                        <span>{bullet.text}</span>{" "}
                        <span className="font-mono-code text-[var(--accent-primary)]">
                          [{bullet.segmentIds.join(", ")}]
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* 3. Confirmed Decisions */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <h3 className="mb-4 text-base font-semibold text-[var(--text-primary)]">
            3. Confirmed Decisions
          </h3>
          {approved.decisions.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No confirmed decisions included. Confirm explicit decisions in the
              Analysis Workspace and regenerate to include them here.
            </p>
          ) : (
            <div className="space-y-3">
              {approved.decisions.map((d) => {
                const speakersFromSegs = Array.from(
                  new Set(
                    d.evidence
                      .map((e) => segMap.get(e.segmentId)?.speaker)
                      .filter((s): s is string => Boolean(s)),
                  ),
                );
                const supportingSpeaker =
                  d.madeBy ??
                  (speakersFromSegs.length > 0
                    ? speakersFromSegs.join(", ")
                    : "Unspecified in transcript");

                return (
                  <div
                    key={d.id}
                    className="print-avoid-break rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono-code text-xs font-semibold text-[var(--accent-primary)]">
                          {d.id} · Confirmed Decision
                        </span>
                        {d.provenance === "human" ? (
                          <Badge variant="accent">Human-added</Badge>
                        ) : null}
                      </div>
                      <span className="font-mono-code text-xs text-[var(--text-muted)]">
                        Evidence: [{d.evidence.map((e) => e.segmentId).join(", ")}]
                      </span>
                    </div>
                    <p className="mt-1.5 text-sm font-medium text-[var(--text-primary)]">
                      {d.statement}
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      Supporting speaker: {supportingSpeaker}
                      {d.reviewerSuppliedFields?.includes("owner")
                        ? " (Reviewer-supplied)"
                        : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Action Items Table */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <h3 className="mb-4 text-base font-semibold text-[var(--text-primary)]">
            4. Action Items
          </h3>

          {approved.actionItems.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No confirmed action items included.
            </p>
          ) : (
            <>
              {/* Mobile Stacked Cards (screen only) */}
              <div className="space-y-3 sm:hidden print:hidden">
                {approved.actionItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="font-mono-code font-semibold text-[var(--text-primary)]">
                        #{idx + 1} ({item.id})
                      </span>
                      <span className="font-mono-code text-[var(--accent-primary)]">
                        [{item.evidence.map((e) => e.segmentId).join(", ")}]
                      </span>
                    </div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {item.task}
                      {item.provenance === "human" ? " (Human-added)" : ""}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {item.owner ? (
                        <Badge variant="neutral">
                          Owner: {item.owner}
                          {item.reviewerSuppliedFields?.includes("owner")
                            ? " (Reviewer-supplied)"
                            : ""}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Needs owner</Badge>
                      )}
                      {item.deadline ? (
                        <Badge variant="neutral">
                          Due: {item.deadline}
                          {item.reviewerSuppliedFields?.includes("deadline")
                            ? " (Reviewer-supplied · not spoken)"
                            : ""}
                        </Badge>
                      ) : (
                        <Badge variant="warning">Needs deadline</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop & Print Table */}
              <div className="hidden overflow-x-auto sm:block print:block print:overflow-visible">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-strong)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2 pr-3">Task #</th>
                      <th className="py-2 pr-3">Task Description</th>
                      <th className="py-2 pr-3">Responsible Owner</th>
                      <th className="py-2 pr-3">Deadline</th>
                      <th className="py-2 pr-3">Missing Info</th>
                      <th className="py-2">Evidence</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {approved.actionItems.map((item, idx) => {
                      const missingTags: string[] = [];
                      if (item.missingOwner) missingTags.push("Needs owner");
                      if (item.missingDeadline)
                        missingTags.push("Needs deadline");

                      return (
                        <tr
                          key={item.id}
                          className="print-avoid-break align-top"
                        >
                          <td className="font-mono-code py-2.5 pr-3 font-semibold text-[var(--text-primary)]">
                            {idx + 1} ({item.id})
                          </td>
                          <td className="py-2.5 pr-3 text-sm text-[var(--text-primary)]">
                            <span>{item.task}</span>
                            {item.provenance === "human" ? (
                              <span className="ml-1.5 rounded bg-[var(--accent-secondary)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-secondary-text)]">
                                Human-added
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2.5 pr-3">
                            {item.owner ? (
                              <div>
                                <span className="font-medium text-[var(--text-primary)]">
                                  {item.owner}
                                </span>
                                {item.reviewerSuppliedFields?.includes(
                                  "owner",
                                ) ? (
                                  <p className="text-[10px] text-[var(--text-muted)]">
                                    Reviewer-supplied
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <Badge variant="warning">Needs owner</Badge>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            {item.deadline ? (
                              <div>
                                <span className="font-medium text-[var(--text-primary)]">
                                  {item.deadline}
                                </span>
                                {item.reviewerSuppliedFields?.includes(
                                  "deadline",
                                ) ? (
                                  <p className="text-[10px] text-[var(--text-muted)]">
                                    Reviewer-supplied · not spoken in meeting
                                  </p>
                                ) : null}
                              </div>
                            ) : (
                              <Badge variant="warning">Needs deadline</Badge>
                            )}
                          </td>
                          <td className="py-2.5 pr-3">
                            {missingTags.length > 0 ? (
                              <span className="font-medium text-[var(--status-warning)]">
                                {missingTags.join(", ")}
                              </span>
                            ) : (
                              <span className="text-[var(--text-muted)]">
                                Complete
                              </span>
                            )}
                          </td>
                          <td className="font-mono-code py-2.5 text-[var(--accent-primary)]">
                            [{item.evidence.map((e) => e.segmentId).join(", ")}]
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        {/* 5. Unresolved Discussions */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <h3 className="mb-4 text-base font-semibold text-[var(--text-primary)]">
            5. Unresolved Discussions
          </h3>
          {approved.unresolvedDiscussions.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No confirmed unresolved discussions included.
            </p>
          ) : (
            <div className="space-y-3">
              {approved.unresolvedDiscussions.map((u) => (
                <div
                  key={u.id}
                  className="print-avoid-break rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {u.id}. {u.topic}
                    </p>
                    <span className="font-mono-code text-xs text-[var(--accent-primary)]">
                      [{u.evidence.map((e) => e.segmentId).join(", ")}]
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {u.reason}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 6. Approved Suggestions (Non-Binding) */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-[var(--text-primary)]">
              6. Suggestions
            </h3>
            <Badge variant="neutral">Non-Binding Recommendations</Badge>
          </div>
          {approved.suggestions.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              No confirmed non-binding suggestions included.
            </p>
          ) : (
            <div className="space-y-3">
              {approved.suggestions.map((s) => (
                <div
                  key={s.id}
                  className="print-avoid-break rounded-[var(--radius-md)] border border-[var(--status-ai-border)] bg-[var(--status-ai-bg)]/45 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-[var(--status-ai)]">
                      {s.id} ·{" "}
                      {s.kind === "ai_interpretation"
                        ? "AI Interpretation"
                        : "Suggestion"}
                    </span>
                    <span className="font-mono-code text-xs text-[var(--text-muted)]">
                      Refs: [{s.relatedSegmentIds.join(", ")}]
                    </span>
                  </div>
                  <p className="mt-1 text-sm font-medium text-[var(--text-primary)]">
                    {s.title}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {s.rationale}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 7. Missing Information */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <h3 className="mb-4 text-base font-semibold text-[var(--text-primary)]">
            7. Missing Information (Confirmed Tasks Needing Clarification)
          </h3>
          {approved.missingActionItems.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              All confirmed action items have assigned owners and deadlines.
            </p>
          ) : (
            <div className="space-y-2">
              {approved.missingActionItems.map((item) => (
                <div
                  key={item.id}
                  className="print-avoid-break flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/45 px-3 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-medium text-[var(--text-primary)]">
                      {item.id}: {item.task}
                    </p>
                    <p className="mt-0.5 text-[var(--status-warning)]">
                      {[
                        item.missingOwner ? "Needs owner" : null,
                        item.missingDeadline ? "Needs deadline" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="font-mono-code text-[var(--accent-primary)]">
                    [{item.evidence.map((e) => e.segmentId).join(", ")}]
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 8. Evidence Appendix */}
        <section className="print-section border-b border-[var(--border-subtle)] py-6">
          <h3 className="mb-4 text-base font-semibold text-[var(--text-primary)]">
            8. Evidence Appendix
          </h3>
          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-strong)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-2 pr-3">Ref ID</th>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Speaker</th>
                  <th className="py-2">Original Quotation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {report.segments.map((seg) => (
                  <tr key={seg.id} className="print-avoid-break align-top">
                    <td className="font-mono-code py-2 pr-3 font-semibold text-[var(--accent-primary)]">
                      [{seg.id}]
                    </td>
                    <td className="font-mono-code py-2 pr-3 text-[var(--text-muted)]">
                      {seg.timestamp ?? "—"}
                    </td>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">
                      {seg.speaker ?? "Unknown"}
                    </td>
                    <td className="py-2 text-[var(--text-secondary)]">
                      &ldquo;{seg.text}&rdquo;
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 9. Review Summary */}
        <section className="print-section pt-6">
          <h3 className="mb-4 text-base font-semibold text-[var(--text-primary)]">
            9. Review Summary
          </h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Total Findings
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[var(--text-primary)]">
                {approved.reviewSummary.totalFindings}
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--status-decision-border)] bg-[var(--accent-secondary)]/45 p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--accent-primary)]">
                Confirmed Included
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[var(--accent-primary)]">
                {approved.reviewSummary.confirmedCount}
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40 p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--status-danger)]">
                Rejected Excluded
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[var(--status-danger)]">
                {approved.reviewSummary.rejectedCount}
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                Pending Excluded
              </div>
              <div className="font-mono-code mt-1 text-xl font-semibold text-[var(--text-secondary)]">
                {approved.reviewSummary.pendingCount}
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-primary)]">
                Accountability Coverage (Confirmed Tasks):{" "}
                <span className="font-mono-code text-[var(--accent-primary)]">
                  {accountability.formattedScore}
                </span>
              </span>
              <span className="font-mono-code text-[var(--text-secondary)]">
                {accountability.completeAssignments} complete /{" "}
                {accountability.totalConfirmedActions} confirmed ·{" "}
                {accountability.missingOwners} missing owner ·{" "}
                {accountability.missingDeadlines} missing deadline
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              Measures task ownership &amp; deadline completeness across confirmed
              action items (not AI extraction accuracy).
            </p>
          </div>
        </section>
      </article>

      {/* Stage 10 Follow-Up Questions & Email Draft Tools (Screen-only) */}
      <div className="no-print mx-auto max-w-4xl">
        <FollowUpToolsPanel report={report} />
      </div>

      <Modal
        open={exportConfirmOpen}
        onClose={() => setExportConfirmOpen(false)}
        title="Export Complete Meeting Session JSON"
        description="Please review privacy guidance before downloading."
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/60 p-3 text-[var(--text-primary)]">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-semibold">
                Exported files contain meeting information
              </p>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                This JSON archive contains the meeting transcript, speaker
                identities, extracted findings, and human review history.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setExportConfirmOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                handleExportJson();
                setExportConfirmOpen(false);
              }}
            >
              Download Session JSON
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
