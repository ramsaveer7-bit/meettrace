"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileJson,
  FilePlus2,
  FileSpreadsheet,
  History,
  SplitSquareHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { useMeetingsState } from "@/hooks/useMeetingsState";
import {
  exportReportAsJson,
  parseImportedReportJson,
} from "@/lib/report/export";
import { saveAnalyzedReport } from "@/lib/storage/sessionState";
import type { MeetingReport } from "@/types/meeting";

function downloadJson(report: MeetingReport) {
  const slug =
    report.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "meeting-report";
  const blob = new Blob([exportReportAsJson(report)], {
    type: "application/json;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function MeetingsHistoryPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const {
    loaded,
    reports,
    historyEnabled,
    setHistoryEnabled,
    deleteReport,
    clearAll,
    refresh,
  } = useMeetingsState();
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MeetingReport | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [pendingExport, setPendingExport] = useState<MeetingReport | null>(null);

  async function handleImportJson(e: ChangeEvent<HTMLInputElement>) {
    setImportError(null);
    setImportSuccess(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".json")) {
      setImportError("Only .json MeetTrace session files can be reopened.");
      e.target.value = "";
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseImportedReportJson(text);
      if (!parsed.ok) {
        setImportError(parsed.error);
        return;
      }

      saveAnalyzedReport(parsed.report, { forceHistory: true });
      refresh();
      setImportSuccess(
        `Reopened "${parsed.report.title}" with review state & original AI snapshot intact.`,
      );
    } catch {
      setImportError("Unable to read selected JSON file.");
    } finally {
      e.target.value = "";
    }
  }

  function handleConfirmDelete() {
    if (!pendingDelete) return;
    deleteReport(pendingDelete.id);
    setImportSuccess(`Deleted "${pendingDelete.title}" from local browser history.`);
    setPendingDelete(null);
  }

  function handleConfirmClearHistory() {
    clearAll();
    setConfirmClearAll(false);
    setImportSuccess("Cleared all saved meetings from browser storage.");
  }

  function handleConfirmExport() {
    if (!pendingExport) return;
    downloadJson(pendingExport);
    setImportSuccess(
      `Exported "${pendingExport.title}" JSON session to your device.`,
    );
    setPendingExport(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meeting History"
        description="Reopen saved sessions, import or export JSON files, and manage local browser history."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reopen Session JSON</span>
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="sr-only"
              aria-label="Reopen saved MeetTrace JSON session"
            />
            {reports.length > 0 ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmClearAll(true)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear History</span>
              </Button>
            ) : null}
            <Link href="/analyze">
              <Button variant="primary" size="sm">
                <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>New Meeting</span>
              </Button>
            </Link>
          </div>
        }
      />

      {/* Local Storage Opt-in Banner */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5 text-xs">
          <p className="font-semibold text-[var(--text-primary)]">
            Local Browser History ({historyEnabled ? "Enabled" : "Disabled"})
          </p>
          <p className="text-[var(--text-secondary)]">
            Sessions are stored strictly in your browser&apos;s local storage
            and are never uploaded to external databases.
          </p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={historyEnabled}
            onChange={(e) => setHistoryEnabled(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
          <span>Save meeting history locally</span>
        </label>
      </Card>

      {importError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{importError}</span>
        </div>
      ) : null}

      {importSuccess ? (
        <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-decision-border)] bg-[var(--status-decision-bg)] px-4 py-3 text-xs text-[var(--status-decision)]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{importSuccess}</span>
        </div>
      ) : null}

      <Card>
        {!loaded ? (
          <p className="py-6 text-center text-sm text-[var(--text-muted)]">
            Loading meeting history…
          </p>
        ) : reports.length === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 py-10 text-center">
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
              <History className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              No saved meetings in history
            </h2>
            <p className="mx-auto mt-1 max-w-md text-xs text-[var(--text-secondary)]">
              Analyze a transcript in New Meeting or reopen a previously saved
              MeetTrace JSON session to restore your work.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {reports.map((report) => {
              const totalFindings =
                report.decisions.length +
                report.actionItems.length +
                report.unresolvedDiscussions.length +
                report.interpretationsAndSuggestions.length;
              return (
                <div
                  key={report.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {report.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {report.createdAt.slice(0, 10)} · {report.decisions.length}{" "}
                      decisions · {report.actionItems.length} action items ·{" "}
                      {totalFindings} total findings
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPendingExport(report)}
                    >
                      <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Save JSON</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPendingDelete(report)}
                      title={`Delete "${report.title}"`}
                    >
                      <Trash2
                        className="h-3.5 w-3.5 text-[var(--status-danger)]"
                        aria-hidden="true"
                      />
                      <span className="text-[var(--status-danger)]">Delete</span>
                    </Button>
                    <Link href={`/reports?id=${encodeURIComponent(report.id)}`}>
                      <Button variant="secondary" size="sm">
                        Report
                      </Button>
                    </Link>
                    <Link href={`/workspace?id=${encodeURIComponent(report.id)}`}>
                      <Button variant="primary" size="sm">
                        Open Workspace
                      </Button>
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Illustrative UI Preview Links */}
      <Card>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Sample UI Previews
          </h2>
          <Badge variant="warning">Illustrative Sample Only</Badge>
        </div>
        <p className="mb-4 text-xs text-[var(--text-secondary)]">
          Explore the interactive split-screen Analysis Workspace and Print-Ready
          Report layouts using our clearly labeled illustrative meeting sample.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/workspace">
            <Button variant="soft" size="sm">
              <SplitSquareHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Analysis Workspace</span>
            </Button>
          </Link>
          <Link href="/reports">
            <Button variant="secondary" size="sm">
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Open Printable Report</span>
            </Button>
          </Link>
        </div>
      </Card>

      {/* Delete Single Session Confirmation Modal */}
      <Modal
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Delete Saved Meeting Session"
        description="This action permanently removes the session from local browser storage."
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            Are you sure you want to delete{" "}
            <strong className="text-[var(--text-primary)]">
              {pendingDelete?.title}
            </strong>
            ? Export a JSON copy first if you want a backup.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPendingDelete(null)}
            >
              Cancel
            </Button>
            <Button variant="danger" size="sm" onClick={handleConfirmDelete}>
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete Session</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Clear All History Confirmation Modal */}
      <Modal
        open={confirmClearAll}
        onClose={() => setConfirmClearAll(false)}
        title="Clear All Local Meeting History"
        description="Removes all saved sessions from this browser."
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            This will remove all {reports.length} saved meeting session
            {reports.length === 1 ? "" : "s"} from local browser storage.
            This cannot be undone unless you exported JSON copies.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmClearAll(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleConfirmClearHistory}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear All History</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Export JSON Privacy Warning Modal */}
      <Modal
        open={pendingExport !== null}
        onClose={() => setPendingExport(null)}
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
                The downloaded file contains the original transcript, speaker
                labels, extracted items, reviewer edits, and original AI snapshot
                for &ldquo;{pendingExport?.title}&rdquo;.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setPendingExport(null)}
            >
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleConfirmExport}>
              Download Session JSON
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
