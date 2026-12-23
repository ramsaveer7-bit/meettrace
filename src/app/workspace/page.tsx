"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileText,
  Save,
  SplitSquareHorizontal,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { AnalysisWorkspaceView } from "@/components/reports/AnalysisWorkspaceView";
import {
  TranscriptEvidencePane,
  type ActiveEvidenceTrace,
} from "@/components/reports/TranscriptEvidencePane";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { ILLUSTRATIVE_SAMPLE_REPORT } from "@/data/sampleMeeting";
import {
  exportReportAsJson,
  parseImportedReportJson,
} from "@/lib/report/export";
import {
  getActiveStoredReport,
  isLocalHistoryEnabled,
  saveActiveSessionReport,
  saveAnalyzedReport,
} from "@/lib/storage/sessionState";
import { cn } from "@/lib/utils/cn";
import type { MeetingReport } from "@/types/meeting";

type MobilePaneTab = "transcript" | "report";

export default function AnalysisWorkspacePage() {
  const tickRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeEvidence, setActiveEvidence] =
    useState<ActiveEvidenceTrace | null>(null);
  const [returnedFindingTarget, setReturnedFindingTarget] = useState<{
    findingId: string;
    tick: number;
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<MobilePaneTab>("report");
  const [activeReport, setActiveReport] = useState<MeetingReport>(
    ILLUSTRATIVE_SAMPLE_REPORT,
  );
  const [isLiveReport, setIsLiveReport] = useState(false);
  const [historyEnabled, setHistoryEnabled] = useState(true);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [sessionRevision, setSessionRevision] = useState(0);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [exportConfirmOpen, setExportConfirmOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const enabled = isLocalHistoryEnabled();
      setHistoryEnabled(enabled);
      const params = new URLSearchParams(window.location.search);
      const requestedId = params.get("id");
      const stored = getActiveStoredReport(requestedId);
      if (stored) {
        setActiveReport(stored);
        setIsLiveReport(true);
      } else {
        setActiveReport(ILLUSTRATIVE_SAMPLE_REPORT);
        setIsLiveReport(false);
      }
      setHasUnsavedChanges(false);
      setSessionRevision((prev) => prev + 1);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  function handleShowEvidence(params: {
    findingId: string;
    findingLabel: string;
    segmentIds: string[];
    focusedSegmentId?: string;
  }) {
    if (params.segmentIds.length === 0) return;
    tickRef.current += 1;
    setActiveEvidence({
      findingId: params.findingId,
      findingLabel: params.findingLabel,
      segmentIds: params.segmentIds,
      focusedSegmentId: params.focusedSegmentId ?? params.segmentIds[0] ?? "",
      requestTick: tickRef.current,
    });
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileTab("transcript");
    }
  }

  function handleSelectSegment(segmentId: string | null) {
    if (!segmentId) {
      setActiveEvidence(null);
      return;
    }
    tickRef.current += 1;
    setActiveEvidence({
      findingId: activeEvidence?.findingId ?? "",
      findingLabel: `Segment ${segmentId}`,
      segmentIds: [segmentId],
      focusedSegmentId: segmentId,
      requestTick: tickRef.current,
    });
  }

  function handleFocusSupportingSegment(segmentId: string) {
    if (!activeEvidence) return;
    tickRef.current += 1;
    setActiveEvidence({
      ...activeEvidence,
      focusedSegmentId: segmentId,
      requestTick: tickRef.current,
    });
  }

  function handleReturnToItem(findingId: string) {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      setMobileTab("report");
    }
    if (!findingId) return;
    tickRef.current += 1;
    setReturnedFindingTarget({ findingId, tick: tickRef.current });
  }

  function handleReportChange(updated: MeetingReport) {
    setActiveReport(updated);
    setSessionError(null);
    setSessionNotice(null);
    saveActiveSessionReport(updated);

    if (isLiveReport) {
      if (historyEnabled) {
        saveAnalyzedReport(updated);
        setHasUnsavedChanges(false);
      } else {
        setHasUnsavedChanges(true);
      }
    } else {
      setHasUnsavedChanges(true);
    }
  }

  function handleSaveSessionExplicit() {
    setSessionError(null);
    saveAnalyzedReport(activeReport, { forceHistory: true });
    setIsLiveReport(true);
    setHasUnsavedChanges(false);
    setSessionNotice(
      historyEnabled
        ? "Session saved to browser history."
        : "Session saved explicitly to local browser storage. Original AI snapshot preserved.",
    );
  }

  async function handleReopenSessionFile(
    e: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSessionError(null);
    setSessionNotice(null);

    try {
      const content = await file.text();
      const parsed = parseImportedReportJson(content);
      if (!parsed.ok) {
        setSessionError(parsed.error);
        return;
      }
      saveAnalyzedReport(parsed.report, { forceHistory: true });
      setActiveReport(parsed.report);
      setIsLiveReport(true);
      setHasUnsavedChanges(false);
      setActiveEvidence(null);
      setSessionRevision((prev) => prev + 1);
      setSessionNotice(
        `Reopened saved session "${parsed.report.title}" with review state & original AI snapshot intact.`,
      );
    } catch {
      setSessionError("Failed to read the selected session JSON file.");
    } finally {
      e.target.value = "";
    }
  }

  function handleConfirmExportJson() {
    const json = exportReportAsJson(activeReport);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${activeReport.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "meettrace-session"}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setExportConfirmOpen(false);
    setSessionNotice(
      "Saved meeting session JSON to your device (includes transcript & review history).",
    );
  }

  return (
    <div className="space-y-5 overflow-x-clip">
      <PageHeader
        title="Analysis Workspace"
        description={activeReport.title}
        actions={
          <div className="flex max-w-full flex-wrap items-center gap-2">
            {activeReport.id.startsWith("demo-backup-") ? (
              <Badge variant="warning" className="max-w-full truncate">
                Previously Analyzed Example (Stored · Not Live AI)
              </Badge>
            ) : isLiveReport ? (
              <Badge variant="neutral" className="max-w-full truncate">
                Stored Session · {activeReport.generationMeta.model}
              </Badge>
            ) : (
              <Badge variant="warning">Illustrative Sample Preview</Badge>
            )}
            {hasUnsavedChanges ? (
              <Badge variant="warning">Unsaved changes</Badge>
            ) : isLiveReport ? (
              <Badge variant="neutral">
                {historyEnabled ? "Saved locally" : "Session-only"}
              </Badge>
            ) : null}

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => void handleReopenSessionFile(e)}
            />

            <Button
              variant="secondary"
              size="sm"
              onClick={handleSaveSessionExplicit}
              title="Persist current session and review state to local browser storage"
            >
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save Session</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExportConfirmOpen(true)}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save JSON</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reopen JSON</span>
            </Button>

            <Link
              href={
                isLiveReport
                  ? `/reports?id=${encodeURIComponent(activeReport.id)}`
                  : "/reports"
              }
            >
              <Button variant="secondary" size="sm">
                <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Printable Report</span>
              </Button>
            </Link>
          </div>
        }
      />

      {sessionNotice ? (
        <div className="rounded-[var(--radius-md)] border border-[var(--status-decision-border)] bg-[var(--accent-secondary)] px-3.5 py-2 text-xs font-medium text-[var(--accent-secondary-text)]">
          {sessionNotice}
        </div>
      ) : null}

      {sessionError ? (
        <div
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2 text-xs font-medium text-[var(--status-danger)]"
        >
          {sessionError}
        </div>
      ) : null}

      {/* Mobile / Tablet Tab Switcher (< 1024px) */}
      <div
        role="tablist"
        aria-label="Workspace View Switcher"
        className="flex rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 lg:hidden"
      >
        {(
          [
            {
              id: "report",
              label: "Extracted Report & Review",
              icon: SplitSquareHorizontal,
            },
            { id: "transcript", label: "Transcript Evidence", icon: FileText },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileTab(id)}
              className={cn(
                "relative flex flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]",
              )}
            >
              {active ? (
                <motion.span
                  layoutId="workspace-mobile-tab"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                  className="absolute inset-0 rounded-[var(--radius-sm)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]"
                  aria-hidden="true"
                />
              ) : null}
              <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Responsive Split-Screen (Desktop) / Tabbed (Mobile & Tablet) */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div
          className={cn(
            "lg:col-span-5 lg:block",
            mobileTab === "transcript" ? "block" : "hidden",
          )}
        >
          <div className="lg:sticky lg:top-6">
            <TranscriptEvidencePane
              segments={activeReport.segments}
              activeEvidence={activeEvidence}
              onSelectSegment={handleSelectSegment}
              onFocusSupportingSegment={handleFocusSupportingSegment}
              onReturnToItem={handleReturnToItem}
              onClearEvidence={() => setActiveEvidence(null)}
            />
          </div>
        </div>

        <div
          className={cn(
            "lg:col-span-7 lg:block",
            mobileTab === "report" ? "block" : "hidden",
          )}
        >
          <AnalysisWorkspaceView
            key={`${activeReport.id}-${sessionRevision}`}
            initialReport={activeReport}
            activeEvidence={activeEvidence}
            returnedFindingTarget={returnedFindingTarget}
            onShowEvidence={handleShowEvidence}
            onReportChange={handleReportChange}
          />
        </div>
      </div>

      {/* Privacy Warning Modal before Exporting Session JSON */}
      <Modal
        open={exportConfirmOpen}
        onClose={() => setExportConfirmOpen(false)}
        title="Save Meeting Session as JSON"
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
                This JSON session file includes the full meeting transcript,
                speaker labels, extracted findings, reviewer edits, and
                preserved original AI snapshot. Store and share it carefully.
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
              onClick={handleConfirmExportJson}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download Session JSON</span>
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
