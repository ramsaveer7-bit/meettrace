"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { apiUrl } from "@/lib/config/apiBase";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  Filter,
  HelpCircle,
  History,
  MessageSquare,
  Pencil,
  Plus,
  Quote,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { FollowUpToolsPanel } from "@/components/reports/FollowUpToolsPanel";
import {
  ReviewItemDrawer,
  type ReviewDrawerInitialData,
} from "@/components/reports/ReviewItemDrawer";
import type { ActiveEvidenceTrace } from "@/components/reports/TranscriptEvidencePane";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { computeAccountabilityMetrics } from "@/lib/report/accountability";
import {
  isReportOutdated,
} from "@/lib/report/regenerate";
import {
  addManualItem,
  applyItemEdit,
  restoreItemFromSnapshot,
  setItemReviewStatus,
  type ReviewCategory,
} from "@/lib/report/reviewMutations";
import { cn } from "@/lib/utils/cn";
import type {
  ActionItem,
  AiInterpretationOrSuggestion,
  ExplicitDecision,
  MeetingReport,
  Provenance,
  ReviewerSuppliedField,
  ReviewStatus,
  TranscriptSegment,
  UnresolvedDiscussion,
} from "@/types/meeting";

export type ReviewFilter =
  | "all"
  | "pending"
  | "confirmed"
  | "rejected"
  | "missing_any"
  | "missing_owner"
  | "missing_deadline";

interface UndoEntry {
  itemId?: string;
  label: string;
  snapshot: MeetingReport;
}

interface AnalysisWorkspaceViewProps {
  initialReport: MeetingReport;
  activeEvidence: ActiveEvidenceTrace | null;
  returnedFindingTarget: { findingId: string; tick: number } | null;
  onShowEvidence: (params: {
    findingId: string;
    findingLabel: string;
    segmentIds: string[];
    focusedSegmentId?: string;
  }) => void;
  onReportChange?: (updatedReport: MeetingReport) => void;
}

function ReviewStatusBadge({
  status,
  wasEdited,
}: {
  status: ReviewStatus;
  wasEdited?: boolean;
}) {
  if (status === "confirmed") {
    return <Badge variant="decision">Confirmed</Badge>;
  }
  if (status === "rejected") {
    return <Badge variant="danger">Rejected</Badge>;
  }
  if (wasEdited) {
    return <Badge variant="pending">Pending re-confirm</Badge>;
  }
  return <Badge variant="pending">Pending review</Badge>;
}

function ProvenanceBadges({
  provenance,
  wasEdited,
  currentCategory,
  originalCategory,
}: {
  provenance?: Provenance;
  wasEdited?: boolean;
  currentCategory: ReviewCategory;
  originalCategory?: ReviewCategory;
}) {
  const categoryLabels: Record<ReviewCategory, string> = {
    decision: "Decision",
    action: "Action",
    open_question: "Open Question",
    suggestion: "Suggestion",
  };
  const reclassified =
    originalCategory !== undefined && originalCategory !== currentCategory;

  return (
    <>
      {provenance === "human" ? (
        <Badge variant="accent">
          <UserCheck className="h-3 w-3" aria-hidden="true" />
          Human-added
        </Badge>
      ) : null}
      {wasEdited && provenance !== "human" ? (
        <Badge variant="neutral">Edited by reviewer</Badge>
      ) : null}
      {reclassified && originalCategory ? (
        <Badge variant="neutral">
          Reclassified from {categoryLabels[originalCategory]}
        </Badge>
      ) : null}
    </>
  );
}

function getSourceMetadata(
  segmentIds: string[],
  segmentMap: Map<string, TranscriptSegment>,
): {
  speakers: string[];
  timestamps: string[];
  quotes: { segmentId: string; text: string }[];
} {
  const speakerSet = new Set<string>();
  const timestampSet = new Set<string>();
  const quotes: { segmentId: string; text: string }[] = [];

  for (const id of segmentIds) {
    const seg = segmentMap.get(id);
    if (!seg) continue;
    if (seg.speaker) speakerSet.add(seg.speaker);
    if (seg.timestamp) timestampSet.add(seg.timestamp);
    quotes.push({ segmentId: seg.id, text: seg.text });
  }

  return {
    speakers: Array.from(speakerSet),
    timestamps: Array.from(timestampSet),
    quotes,
  };
}

function EvidenceChips({
  segmentIds,
  activeEvidence,
  findingId,
  findingLabel,
  onShowEvidence,
}: {
  segmentIds: string[];
  activeEvidence: ActiveEvidenceTrace | null;
  findingId: string;
  findingLabel: string;
  onShowEvidence: AnalysisWorkspaceViewProps["onShowEvidence"];
}) {
  const isThisFinding = activeEvidence?.findingId === findingId;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {segmentIds.map((segId) => {
        const active =
          isThisFinding && activeEvidence?.focusedSegmentId === segId;
        const highlighted =
          isThisFinding && activeEvidence?.segmentIds.includes(segId);
        return (
          <button
            key={segId}
            type="button"
            onClick={() =>
              onShowEvidence({
                findingId,
                findingLabel,
                segmentIds,
                focusedSegmentId: segId,
              })
            }
            className={cn(
              "font-mono-code rounded-[var(--radius-sm)] border px-1.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
              active
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white"
                : highlighted
                  ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]"
                  : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--accent-primary)] hover:bg-[var(--accent-secondary)]",
            )}
          >
            [{segId}]
          </button>
        );
      })}
    </div>
  );
}

function SourceAttributionRow({
  speakers,
  timestamps,
}: {
  speakers: string[];
  timestamps: string[];
}) {
  if (speakers.length === 0 && timestamps.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[var(--text-muted)]">
      {speakers.length > 0 ? (
        <span className="inline-flex items-center gap-1">
          <User className="h-3 w-3" aria-hidden="true" />
          <span>Speaker: {speakers.join(", ")}</span>
        </span>
      ) : null}
      {timestamps.length > 0 ? (
        <span className="font-mono-code inline-flex items-center gap-1">
          <Clock className="h-3 w-3" aria-hidden="true" />
          <span>{timestamps.join(", ")}</span>
        </span>
      ) : null}
    </div>
  );
}

function ReviewerNoteCallout({ notes }: { notes?: string | null }) {
  if (!notes) return null;
  return (
    <div className="mt-2 flex items-start gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)]">
      <MessageSquare
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]"
        aria-hidden="true"
      />
      <span>
        <strong className="font-medium text-[var(--text-primary)]">
          Reviewer note:
        </strong>{" "}
        {notes}
      </span>
    </div>
  );
}

function CollapsibleSection({
  title,
  count,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  count?: number;
  badge?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-xs)]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--bg-canvas)] cursor-pointer"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </h3>
          {typeof count === "number" ? (
            <span className="font-mono-code rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-xs text-[var(--text-secondary)]">
              {count}
            </span>
          ) : null}
          {badge}
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-[var(--text-muted)] transition-transform duration-150",
            open ? "rotate-180" : "rotate-0",
          )}
          aria-hidden="true"
        />
      </button>

      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="overflow-hidden border-t border-[var(--border-subtle)]"
          >
            <div className="p-4">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

function matchesStatusFilter(
  status: ReviewStatus,
  filter: ReviewFilter,
  wasEdited?: boolean,
): boolean {
  if (filter === "all") return true;
  if (filter === "pending") {
    return status === "pending" || (status === "edited" && Boolean(wasEdited));
  }
  if (filter === "confirmed") return status === "confirmed";
  if (filter === "rejected") return status === "rejected";
  return false;
}

export function AnalysisWorkspaceView({
  initialReport,
  activeEvidence,
  returnedFindingTarget,
  onShowEvidence,
  onReportChange,
}: AnalysisWorkspaceViewProps) {
  const [report, setReport] = useState<MeetingReport>(initialReport);
  const [activeFilter, setActiveFilter] = useState<ReviewFilter>("all");
  const [pulsingFindingId, setPulsingFindingId] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState(false);
  const [regenNotice, setRegenNotice] = useState<string | null>(null);
  const [regenError, setRegenError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [showOriginalDiff, setShowOriginalDiff] = useState(false);
  const [drawerInitial, setDrawerInitial] =
    useState<ReviewDrawerInitialData | null>(null);
  const findingRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!returnedFindingTarget) return;
    const { findingId } = returnedFindingTarget;
    const timer = window.setTimeout(() => {
      const el = findingRefs.current[findingId];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setPulsingFindingId(findingId);
      }
    }, 60);
    const clearTimer = window.setTimeout(() => setPulsingFindingId(null), 1800);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(clearTimer);
    };
  }, [returnedFindingTarget]);

  const segmentMap = useMemo(
    () => new Map(report.segments.map((s) => [s.id, s])),
    [report.segments],
  );

  const missingItems = useMemo(
    () =>
      report.actionItems.filter(
        (item) =>
          item.reviewStatus !== "rejected" &&
          (item.missingOwner || item.missingDeadline),
      ),
    [report.actionItems],
  );

  const missingOwnerCount = useMemo(
    () =>
      report.actionItems.filter(
        (a) => a.reviewStatus !== "rejected" && a.missingOwner,
      ).length,
    [report.actionItems],
  );

  const missingDeadlineCount = useMemo(
    () =>
      report.actionItems.filter(
        (a) => a.reviewStatus !== "rejected" && a.missingDeadline,
      ).length,
    [report.actionItems],
  );

  const filteredMissingItems = useMemo(() => {
    if (activeFilter === "missing_owner") {
      return missingItems.filter((item) => item.missingOwner);
    }
    if (activeFilter === "missing_deadline") {
      return missingItems.filter((item) => item.missingDeadline);
    }
    return missingItems;
  }, [activeFilter, missingItems]);

  const filteredActionItems = useMemo(() => {
    if (activeFilter === "missing_owner") {
      return report.actionItems.filter(
        (a) => a.reviewStatus !== "rejected" && a.missingOwner,
      );
    }
    if (activeFilter === "missing_deadline") {
      return report.actionItems.filter(
        (a) => a.reviewStatus !== "rejected" && a.missingDeadline,
      );
    }
    if (activeFilter === "missing_any") {
      return report.actionItems.filter(
        (a) =>
          a.reviewStatus !== "rejected" &&
          (a.missingOwner || a.missingDeadline),
      );
    }
    return report.actionItems.filter((a) =>
      matchesStatusFilter(a.reviewStatus, activeFilter, a.wasEdited),
    );
  }, [activeFilter, report.actionItems]);

  const filteredDecisions = useMemo(
    () =>
      report.decisions.filter((d) =>
        matchesStatusFilter(d.reviewStatus, activeFilter, d.wasEdited),
      ),
    [activeFilter, report.decisions],
  );

  const filteredUnresolved = useMemo(
    () =>
      report.unresolvedDiscussions.filter((u) =>
        matchesStatusFilter(u.reviewStatus, activeFilter, u.wasEdited),
      ),
    [activeFilter, report.unresolvedDiscussions],
  );

  const filteredSuggestions = useMemo(
    () =>
      report.interpretationsAndSuggestions.filter((s) =>
        matchesStatusFilter(s.reviewStatus, activeFilter, s.wasEdited),
      ),
    [activeFilter, report.interpretationsAndSuggestions],
  );

  const reviewCounts = useMemo(() => {
    const allStatuses: ReviewStatus[] = [
      ...report.decisions.map((d) => d.reviewStatus),
      ...report.actionItems.map((a) => a.reviewStatus),
      ...report.unresolvedDiscussions.map((u) => u.reviewStatus),
      ...report.interpretationsAndSuggestions.map((s) => s.reviewStatus),
    ];
    return {
      total: allStatuses.length,
      confirmed: allStatuses.filter((s) => s === "confirmed").length,
      pending: allStatuses.filter((s) => s === "pending" || s === "edited")
        .length,
      rejected: allStatuses.filter((s) => s === "rejected").length,
      missingOwner: missingOwnerCount,
      missingDeadline: missingDeadlineCount,
    };
  }, [report, missingOwnerCount, missingDeadlineCount]);

  function applyReportMutation(
    nextReport: MeetingReport,
    undoLabel: string,
    itemId?: string,
  ) {
    setRegenNotice(null);
    setRegenError(null);
    setUndoStack((prevStack) => [
      { itemId, label: undoLabel, snapshot: report },
      ...prevStack.slice(0, 24),
    ]);
    setActionFeedback(undoLabel);
    setReport(nextReport);
    onReportChange?.(nextReport);
  }

  function handleUndoLast() {
    const latest = undoStack[0];
    if (!latest) return;
    setUndoStack((prev) => prev.slice(1));
    setReport(latest.snapshot);
    onReportChange?.(latest.snapshot);
    setActionFeedback(`Undid: ${latest.label}`);
  }

  function handleItemUndo(
    category: ReviewCategory,
    itemId: string,
    currentStatus: ReviewStatus,
    wasEdited?: boolean,
  ) {
    const idx = undoStack.findIndex((entry) => entry.itemId === itemId);
    if (idx === 0 && undoStack[0]) {
      handleUndoLast();
      return;
    }
    if (idx > 0 && undoStack[idx]) {
      const target = undoStack[idx];
      if (target) {
        setUndoStack((prev) => prev.filter((_, i) => i !== idx));
        setReport(target.snapshot);
        onReportChange?.(target.snapshot);
        setActionFeedback(`Undid: ${target.label}`);
        return;
      }
    }
    if (currentStatus !== "pending" || wasEdited) {
      const next = setItemReviewStatus(report, category, itemId, "pending");
      applyReportMutation(next, "Reset item status to pending review", itemId);
    }
  }

  function handleStatusAction(
    category: ReviewCategory,
    itemId: string,
    status: ReviewStatus,
    label: string,
  ) {
    const next = setItemReviewStatus(report, category, itemId, status);
    applyReportMutation(next, label, itemId);
  }

  function openEditDrawer(data: ReviewDrawerInitialData) {
    setDrawerInitial(data);
  }

  function openCreateDrawer() {
    setDrawerInitial({
      mode: "create",
      sourceCategory: "action",
      text: "",
      owner: "",
      deadline: "",
      evidenceSegmentIds: [],
      reviewerNotes: "",
    });
  }

  function handleDrawerSubmit(data: {
    mode: "edit" | "create";
    sourceCategory: ReviewCategory;
    itemId?: string;
    targetCategory: ReviewCategory;
    text: string;
    owner: string | null;
    deadline: string | null;
    evidenceSegmentIds: string[];
    reviewerNotes: string | null;
  }) {
    if (data.mode === "create") {
      const next = addManualItem(report, {
        category: data.targetCategory,
        text: data.text,
        owner: data.owner,
        deadline: data.deadline,
        evidenceSegmentIds: data.evidenceSegmentIds,
        reviewerNotes: data.reviewerNotes,
      });
      applyReportMutation(
        next,
        `Added human-created ${data.targetCategory.replace("_", " ")}`,
      );
      setDrawerInitial(null);
      return;
    }

    if (!data.itemId) return;
    const next = applyItemEdit(report, {
      sourceCategory: data.sourceCategory,
      itemId: data.itemId,
      targetCategory: data.targetCategory,
      text: data.text,
      owner: data.owner,
      deadline: data.deadline,
      evidenceSegmentIds: data.evidenceSegmentIds,
      reviewerNotes: data.reviewerNotes,
    });
    applyReportMutation(
      next,
      data.sourceCategory !== data.targetCategory
        ? `Reclassified item to ${data.targetCategory.replace("_", " ")} (pending re-confirmation)`
        : "Edited finding (pending re-confirmation)",
      data.itemId,
    );
    setDrawerInitial(null);
  }

  function handleRestoreOriginalFromDrawer() {
    if (
      !drawerInitial?.itemId ||
      !drawerInitial.originalAiExtraction
    ) {
      return;
    }
    const next = restoreItemFromSnapshot(
      report,
      drawerInitial.sourceCategory,
      drawerInitial.itemId,
      drawerInitial.originalAiExtraction,
    );
    applyReportMutation(
      next,
      "Restored original AI extraction",
      drawerInitial.itemId,
    );
    setDrawerInitial(null);
  }

  async function handleRegenerateReport() {
    if (regenerating) return;
    setRegenerating(true);
    setRegenError(null);
    setRegenNotice(null);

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
        setRegenError(json.error ?? `Regeneration failed (HTTP ${res.status}).`);
        return;
      }

      setReport(json.report);
      onReportChange?.(json.report);
      setRegenNotice(
        `Report regenerated (v${json.report.generationMeta.regeneratedCount}) — built from confirmed findings only; rejected and pending items excluded.`,
      );
    } catch {
      setRegenError("Network error while regenerating report.");
    } finally {
      setRegenerating(false);
    }
  }

  function hasUndoForItem(
    itemId: string,
    status: ReviewStatus,
    wasEdited?: boolean,
  ) {
    return (
      status !== "pending" ||
      Boolean(wasEdited) ||
      undoStack.some((entry) => entry.itemId === itemId)
    );
  }

  function renderSuppliedTag(
    fields: ReviewerSuppliedField[] | undefined,
    field: "owner" | "deadline",
  ) {
    if (!fields?.includes(field)) return null;
    return (
      <span
        className="ml-1.5 inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]"
        title="Added or modified by human reviewer; not explicitly stated in the meeting transcript"
      >
        Reviewer-supplied · not spoken in meeting
      </span>
    );
  }

  const outdated = isReportOutdated(report);
  const accountability = computeAccountabilityMetrics(report);

  const showMissingSection =
    activeFilter === "all" ||
    activeFilter === "missing_any" ||
    activeFilter === "missing_owner" ||
    activeFilter === "missing_deadline";

  const showDecisionsOpenSuggestions =
    activeFilter === "all" ||
    activeFilter === "pending" ||
    activeFilter === "confirmed" ||
    activeFilter === "rejected";

  return (
    <div className="space-y-4">
      {/* Review Dashboard Metrics & Actions */}
      <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 shadow-[var(--shadow-xs)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Human Review Dashboard
              </h2>
              <Badge
                variant="neutral"
                title="Confirmed tasks with both owner and deadline / total confirmed tasks (not an AI extraction accuracy score)"
              >
                Accountability: {accountability.formattedScore}
              </Badge>
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Verify, edit, add missed items, or reject findings before final
              report export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={openCreateDrawer}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Missed Item</span>
            </Button>
            {report.originalAiSnapshot ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowOriginalDiff((prev) => !prev)}
                aria-expanded={showOriginalDiff}
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {showOriginalDiff ? "Hide Original AI" : "Original AI vs Review"}
                </span>
              </Button>
            ) : null}
            <Button
              variant={outdated ? "primary" : "secondary"}
              size="sm"
              disabled={regenerating}
              onClick={() => void handleRegenerateReport()}
              title="Rebuild the final report strictly from confirmed findings while excluding unconfirmed and rejected items"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", regenerating && "animate-spin")}
                aria-hidden="true"
              />
              <span>
                {regenerating
                  ? "Regenerating…"
                  : outdated
                    ? "Regenerate Outdated Report"
                    : "Regenerate Report"}
              </span>
            </Button>
          </div>
        </div>

        {outdated ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/65 px-3 py-2 text-xs text-[var(--text-primary)]">
            <span className="flex items-center gap-1.5 font-medium">
              <AlertTriangle
                className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]"
                aria-hidden="true"
              />
              Report summary is outdated because findings changed during review.
              Regenerate before exporting the final report.
            </span>
            <Button
              variant="secondary"
              size="sm"
              disabled={regenerating}
              onClick={() => void handleRegenerateReport()}
            >
              Regenerate Now
            </Button>
          </div>
        ) : null}

        {/* Real-time 6-metric Review Counts */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
              Total Findings
            </p>
            <p className="font-mono-code mt-0.5 text-base font-semibold text-[var(--text-primary)]">
              {reviewCounts.total}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
              Confirmed
            </p>
            <p className="font-mono-code mt-0.5 text-base font-semibold text-[var(--accent-primary)]">
              {reviewCounts.confirmed}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
              Pending
            </p>
            <p className="font-mono-code mt-0.5 text-base font-semibold text-[var(--text-primary)]">
              {reviewCounts.pending}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
              Rejected
            </p>
            <p className="font-mono-code mt-0.5 text-base font-semibold text-[var(--status-danger)]">
              {reviewCounts.rejected}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/40 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-[var(--status-warning)]">
              Missing Owners
            </p>
            <p className="font-mono-code mt-0.5 text-base font-semibold text-[var(--status-warning)]">
              {reviewCounts.missingOwner}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/40 px-2.5 py-2">
            <p className="text-[10px] uppercase tracking-wide text-[var(--status-warning)]">
              Missing Deadlines
            </p>
            <p className="font-mono-code mt-0.5 text-base font-semibold text-[var(--status-warning)]">
              {reviewCounts.missingDeadline}
            </p>
          </div>
        </div>

        {/* Review Filters */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
          <span className="mr-1 inline-flex items-center gap-1 font-medium text-[var(--text-secondary)]">
            <Filter className="h-3.5 w-3.5" aria-hidden="true" />
            Filter:
          </span>
          {(
            [
              { key: "all", label: `All items (${reviewCounts.total})` },
              {
                key: "pending",
                label: `Pending review (${reviewCounts.pending})`,
              },
              {
                key: "confirmed",
                label: `Confirmed (${reviewCounts.confirmed})`,
              },
              {
                key: "rejected",
                label: `Rejected (${reviewCounts.rejected})`,
              },
              {
                key: "missing_any",
                label: `Missing information (${missingItems.length})`,
              },
              {
                key: "missing_owner",
                label: `Needs owner (${missingOwnerCount})`,
              },
              {
                key: "missing_deadline",
                label: `Needs deadline (${missingDeadlineCount})`,
              },
            ] as const
          ).map(({ key, label }) => {
            const active = activeFilter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveFilter(key)}
                className={cn(
                  "rounded-[var(--radius-sm)] border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
                )}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Feedback & Global Undo Strip */}
        {(actionFeedback || regenNotice || regenError) && (
          <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-2.5">
            {actionFeedback ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs">
                <span className="text-[var(--text-secondary)]">
                  {actionFeedback}
                </span>
                {undoStack.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleUndoLast}
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>Undo Last</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
            {regenNotice ? (
              <p className="text-xs font-medium text-[var(--accent-primary)]">
                {regenNotice}
              </p>
            ) : null}
            {regenError ? (
              <p className="text-xs font-medium text-[var(--status-danger)]">
                {regenError}
              </p>
            ) : null}
          </div>
        )}
      </div>

      {/* Preserved Original AI Extraction Comparison Panel */}
      {showOriginalDiff && report.originalAiSnapshot ? (
        <section className="rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-xs shadow-[var(--shadow-xs)]">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Preserved Original AI Extraction Snapshot
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Immutable baseline captured at{" "}
                <span className="font-mono-code">
                  {new Date(report.originalAiSnapshot.capturedAt).toLocaleString()}
                </span>
                . Reviewer edits never overwrite this baseline.
              </p>
            </div>
            <Badge variant="neutral">Read-Only Baseline</Badge>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
              <p className="mb-1.5 font-semibold text-[var(--text-primary)]">
                Decisions ({report.originalAiSnapshot.decisions.length}) &amp;
                Suggestions (
                {
                  report.originalAiSnapshot.interpretationsAndSuggestions
                    .length
                }
                )
              </p>
              <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                {report.originalAiSnapshot.decisions.map((d) => (
                  <li key={d.id}>
                    [Decision] {d.statement}
                  </li>
                ))}
                {report.originalAiSnapshot.interpretationsAndSuggestions.map(
                  (s) => (
                    <li key={s.id}>
                      [Suggestion] {s.title}
                    </li>
                  ),
                )}
              </ul>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5">
              <p className="mb-1.5 font-semibold text-[var(--text-primary)]">
                Action Items ({report.originalAiSnapshot.actionItems.length})
                &amp; Open Questions (
                {report.originalAiSnapshot.unresolvedDiscussions.length})
              </p>
              <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                {report.originalAiSnapshot.actionItems.map((a) => (
                  <li key={a.id}>
                    [Action] {a.task} — Owner: {a.owner ?? "null"}, Deadline:{" "}
                    {a.deadline ?? "null"}
                  </li>
                ))}
                {report.originalAiSnapshot.unresolvedDiscussions.map((u) => (
                  <li key={u.id}>[Open Question] {u.topic}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {/* Deterministic Evidence Verification Summary */}
      {report.validationSummary ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs shadow-[var(--shadow-xs)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
              <ShieldCheck
                className="h-4 w-4 text-[var(--accent-primary)]"
                aria-hidden="true"
              />
              <span>Evidence Trace Verification</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="decision">
                {report.validationSummary.acceptedFindings} verified refs
              </Badge>
              {report.validationSummary.skippedInvalidFindings > 0 ? (
                <Badge variant="danger">
                  {report.validationSummary.skippedInvalidFindings} invalid
                  skipped
                </Badge>
              ) : null}
              {report.validationSummary.clearedUnsupportedOwners > 0 ? (
                <Badge variant="warning">
                  {report.validationSummary.clearedUnsupportedOwners} unsupported
                  owner(s) cleared
                </Badge>
              ) : null}
              {report.validationSummary.clearedUnsupportedDeadlines > 0 ? (
                <Badge variant="warning">
                  {report.validationSummary.clearedUnsupportedDeadlines}{" "}
                  unsupported deadline(s) cleared
                </Badge>
              ) : null}
            </div>
          </div>
          <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
            Deterministic checks verify transcript line references and field
            support; they do not prove semantic correctness.
          </p>
        </div>
      ) : null}

      {/* 1. Missing Information Section */}
      {showMissingSection ? (
        <CollapsibleSection
          title="Missing Information"
          count={filteredMissingItems.length}
          badge={
            filteredMissingItems.length > 0 ? (
              <Badge variant="warning">Accountability Gaps</Badge>
            ) : (
              <Badge variant="decision">Complete</Badge>
            )
          }
        >
          {filteredMissingItems.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)]">
              All active action items currently have assigned owners and
              deadlines.
            </p>
          ) : (
            <div className="space-y-2">
              {filteredMissingItems.map((item) => {
                const segIds = item.evidence.map((e) => e.segmentId);
                const meta = getSourceMetadata(segIds, segmentMap);
                const findingId = `finding-${item.id}`;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/55 px-3 py-2.5 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <AlertTriangle
                          className="h-3.5 w-3.5 text-[var(--status-warning)]"
                          aria-hidden="true"
                        />
                        <span className="font-medium text-[var(--text-primary)]">
                          {item.task}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {item.missingOwner ? (
                          <Badge variant="warning">Needs owner</Badge>
                        ) : null}
                        {item.missingDeadline ? (
                          <Badge variant="warning">Needs deadline</Badge>
                        ) : null}
                      </div>
                      <SourceAttributionRow
                        speakers={meta.speakers}
                        timestamps={meta.timestamps}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onShowEvidence({
                            findingId,
                            findingLabel: `Action ${item.id}`,
                            segmentIds: segIds,
                          })
                        }
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Show Evidence</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          openEditDrawer({
                            mode: "edit",
                            sourceCategory: "action",
                            itemId: item.id,
                            text: item.task,
                            owner: item.owner ?? "",
                            deadline: item.deadline ?? "",
                            evidenceSegmentIds: segIds,
                            reviewerNotes: item.reviewerNotes ?? "",
                            originalAiExtraction: item.originalAiExtraction,
                          })
                        }
                      >
                        Assign / Edit
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CollapsibleSection>
      ) : null}

      {/* 2. Action Items */}
      <CollapsibleSection
        title="Action Items"
        count={filteredActionItems.length}
      >
        {filteredActionItems.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            {activeFilter === "all"
              ? "No action items in this report yet."
              : "No action items match the selected filter."}
          </p>
        ) : (
          <div className="space-y-3">
            {filteredActionItems.map((item: ActionItem) => {
              const findingId = `finding-${item.id}`;
              const findingLabel = `Action Item ${item.id}`;
              const segIds = item.evidence.map((e) => e.segmentId);
              const meta = getSourceMetadata(segIds, segmentMap);
              const isPulsing = pulsingFindingId === findingId;
              const canUndo = hasUndoForItem(
                item.id,
                item.reviewStatus,
                item.wasEdited,
              );

              return (
                <div
                  key={item.id}
                  id={findingId}
                  ref={(el) => {
                    findingRefs.current[findingId] = el;
                  }}
                  className={cn(
                    "scroll-mt-20 rounded-[var(--radius-md)] border p-3.5 transition-all",
                    item.reviewStatus === "rejected"
                      ? "border-[var(--status-danger-border)] bg-[var(--bg-subtle)] opacity-70"
                      : isPulsing
                        ? "border-2 border-[var(--accent-primary)] bg-[var(--accent-secondary)]/35 shadow-[var(--shadow-sm)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                  )}
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="accent">Action Item</Badge>
                      <ReviewStatusBadge
                        status={item.reviewStatus}
                        wasEdited={item.wasEdited}
                      />
                      <ProvenanceBadges
                        provenance={item.provenance}
                        wasEdited={item.wasEdited}
                        currentCategory="action"
                        originalCategory={item.originalAiExtraction?.category}
                      />
                      {item.missingOwner ? (
                        <Badge variant="warning">Needs owner</Badge>
                      ) : null}
                      {item.missingDeadline ? (
                        <Badge variant="warning">Needs deadline</Badge>
                      ) : null}
                    </div>
                    <EvidenceChips
                      segmentIds={segIds}
                      activeEvidence={activeEvidence}
                      findingId={findingId}
                      findingLabel={findingLabel}
                      onShowEvidence={onShowEvidence}
                    />
                  </div>

                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    {item.task}
                  </p>

                  <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--text-secondary)]">
                    <span>
                      Owner:{" "}
                      {item.owner ? (
                        <>
                          <strong className="font-medium text-[var(--text-primary)]">
                            {item.owner}
                          </strong>
                          {renderSuppliedTag(
                            item.reviewerSuppliedFields,
                            "owner",
                          )}
                        </>
                      ) : (
                        <span className="font-medium text-[var(--status-warning)]">
                          Needs owner
                        </span>
                      )}
                    </span>
                    <span>
                      Deadline:{" "}
                      {item.deadline ? (
                        <>
                          <strong className="font-medium text-[var(--text-primary)]">
                            {item.deadline}
                          </strong>
                          {renderSuppliedTag(
                            item.reviewerSuppliedFields,
                            "deadline",
                          )}
                        </>
                      ) : (
                        <span className="font-medium text-[var(--status-warning)]">
                          Needs deadline
                        </span>
                      )}
                    </span>
                  </div>

                  <SourceAttributionRow
                    speakers={meta.speakers}
                    timestamps={meta.timestamps}
                  />

                  {meta.quotes[0] ? (
                    <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--text-muted)]">
                      <Quote className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>
                        <span className="font-mono-code text-[11px]">
                          [{meta.quotes[0].segmentId}]
                        </span>{" "}
                        &ldquo;{meta.quotes[0].text}&rdquo;
                      </span>
                    </p>
                  ) : null}

                  <ReviewerNoteCallout notes={item.reviewerNotes} />

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="soft"
                        size="sm"
                        onClick={() =>
                          handleStatusAction(
                            "action",
                            item.id,
                            "confirmed",
                            `Confirmed action "${item.task.slice(0, 32)}"`,
                          )
                        }
                      >
                        <Check className="h-3 w-3" />
                        Confirm
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          openEditDrawer({
                            mode: "edit",
                            sourceCategory: "action",
                            itemId: item.id,
                            text: item.task,
                            owner: item.owner ?? "",
                            deadline: item.deadline ?? "",
                            evidenceSegmentIds: segIds,
                            reviewerNotes: item.reviewerNotes ?? "",
                            originalAiExtraction: item.originalAiExtraction,
                          })
                        }
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() =>
                          handleStatusAction(
                            "action",
                            item.id,
                            "rejected",
                            `Rejected action "${item.task.slice(0, 32)}"`,
                          )
                        }
                      >
                        <X className="h-3 w-3" />
                        Reject
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={!canUndo}
                        onClick={() =>
                          handleItemUndo(
                            "action",
                            item.id,
                            item.reviewStatus,
                            item.wasEdited,
                          )
                        }
                        title={
                          canUndo
                            ? "Undo last change or reset status"
                            : "No review change to undo"
                        }
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </Button>
                    </div>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={segIds.length === 0}
                      onClick={() =>
                        onShowEvidence({
                          findingId,
                          findingLabel,
                          segmentIds: segIds,
                        })
                      }
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Show Evidence</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Remaining sections */}
      {showDecisionsOpenSuggestions ? (
        <>
          {/* 3. Explicit Decisions */}
          <CollapsibleSection
            title="Explicit Decisions"
            count={filteredDecisions.length}
            badge={<Badge variant="decision">Grounded in Transcript</Badge>}
          >
            {filteredDecisions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {activeFilter === "all"
                  ? "No explicit decisions were found in the transcript."
                  : "No decisions match the selected filter."}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredDecisions.map((decision: ExplicitDecision) => {
                  const findingId = `finding-${decision.id}`;
                  const findingLabel = `Decision ${decision.id}`;
                  const segIds = decision.evidence.map((e) => e.segmentId);
                  const meta = getSourceMetadata(segIds, segmentMap);
                  const isPulsing = pulsingFindingId === findingId;
                  const canUndo = hasUndoForItem(
                    decision.id,
                    decision.reviewStatus,
                    decision.wasEdited,
                  );

                  return (
                    <div
                      key={decision.id}
                      id={findingId}
                      ref={(el) => {
                        findingRefs.current[findingId] = el;
                      }}
                      className={cn(
                        "scroll-mt-20 rounded-[var(--radius-md)] border p-3.5 transition-all",
                        decision.reviewStatus === "rejected"
                          ? "border-[var(--status-danger-border)] bg-[var(--bg-subtle)] opacity-70"
                          : isPulsing
                            ? "border-2 border-[var(--accent-primary)] bg-[var(--accent-secondary)]/35 shadow-[var(--shadow-sm)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                      )}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="decision">
                            <CheckCircle2 className="h-3 w-3" />
                            Explicit Decision
                          </Badge>
                          <ReviewStatusBadge
                            status={decision.reviewStatus}
                            wasEdited={decision.wasEdited}
                          />
                          <ProvenanceBadges
                            provenance={decision.provenance}
                            wasEdited={decision.wasEdited}
                            currentCategory="decision"
                            originalCategory={
                              decision.originalAiExtraction?.category
                            }
                          />
                        </div>
                        <EvidenceChips
                          segmentIds={segIds}
                          activeEvidence={activeEvidence}
                          findingId={findingId}
                          findingLabel={findingLabel}
                          onShowEvidence={onShowEvidence}
                        />
                      </div>

                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {decision.statement}
                      </p>

                      {decision.madeBy ? (
                        <p className="mt-1 text-xs text-[var(--text-secondary)]">
                          Agreed by:{" "}
                          <span className="font-medium text-[var(--text-primary)]">
                            {decision.madeBy}
                          </span>
                          {renderSuppliedTag(
                            decision.reviewerSuppliedFields,
                            "owner",
                          )}
                        </p>
                      ) : null}

                      <SourceAttributionRow
                        speakers={meta.speakers}
                        timestamps={meta.timestamps}
                      />

                      {meta.quotes[0] ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--text-muted)]">
                          <Quote className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>
                            <span className="font-mono-code text-[11px]">
                              [{meta.quotes[0].segmentId}]
                            </span>{" "}
                            &ldquo;{meta.quotes[0].text}&rdquo;
                          </span>
                        </p>
                      ) : null}

                      <ReviewerNoteCallout notes={decision.reviewerNotes} />

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="soft"
                            size="sm"
                            onClick={() =>
                              handleStatusAction(
                                "decision",
                                decision.id,
                                "confirmed",
                                `Confirmed decision "${decision.statement.slice(0, 32)}"`,
                              )
                            }
                          >
                            <Check className="h-3 w-3" />
                            Confirm
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              openEditDrawer({
                                mode: "edit",
                                sourceCategory: "decision",
                                itemId: decision.id,
                                text: decision.statement,
                                owner: decision.madeBy ?? "",
                                deadline: "",
                                evidenceSegmentIds: segIds,
                                reviewerNotes: decision.reviewerNotes ?? "",
                                originalAiExtraction:
                                  decision.originalAiExtraction,
                              })
                            }
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() =>
                              handleStatusAction(
                                "decision",
                                decision.id,
                                "rejected",
                                `Rejected decision "${decision.statement.slice(0, 32)}"`,
                              )
                            }
                          >
                            <X className="h-3 w-3" />
                            Reject
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!canUndo}
                            onClick={() =>
                              handleItemUndo(
                                "decision",
                                decision.id,
                                decision.reviewStatus,
                                decision.wasEdited,
                              )
                            }
                            title={
                              canUndo
                                ? "Undo last change or reset status"
                                : "No review change to undo"
                            }
                          >
                            <RotateCcw className="h-3 w-3" />
                            Undo
                          </Button>
                        </div>

                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={segIds.length === 0}
                          onClick={() =>
                            onShowEvidence({
                              findingId,
                              findingLabel,
                              segmentIds: segIds,
                            })
                          }
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Show Evidence</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>

          {/* 4. Open Questions */}
          <CollapsibleSection
            title="Open Questions"
            count={filteredUnresolved.length}
          >
            {filteredUnresolved.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {activeFilter === "all"
                  ? "No unresolved questions were identified."
                  : "No open questions match the selected filter."}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredUnresolved.map((item: UnresolvedDiscussion) => {
                  const findingId = `finding-${item.id}`;
                  const findingLabel = `Open Question ${item.id}`;
                  const segIds = item.evidence.map((e) => e.segmentId);
                  const meta = getSourceMetadata(segIds, segmentMap);
                  const isPulsing = pulsingFindingId === findingId;
                  const canUndo = hasUndoForItem(
                    item.id,
                    item.reviewStatus,
                    item.wasEdited,
                  );

                  return (
                    <div
                      key={item.id}
                      id={findingId}
                      ref={(el) => {
                        findingRefs.current[findingId] = el;
                      }}
                      className={cn(
                        "scroll-mt-20 rounded-[var(--radius-md)] border p-3.5 transition-all",
                        item.reviewStatus === "rejected"
                          ? "border-[var(--status-danger-border)] bg-[var(--bg-subtle)] opacity-70"
                          : isPulsing
                            ? "border-2 border-[var(--accent-primary)] bg-[var(--accent-secondary)]/35 shadow-[var(--shadow-sm)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                      )}
                    >
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="warning">
                            <HelpCircle className="h-3 w-3" />
                            Open Question
                          </Badge>
                          <ReviewStatusBadge
                            status={item.reviewStatus}
                            wasEdited={item.wasEdited}
                          />
                          <ProvenanceBadges
                            provenance={item.provenance}
                            wasEdited={item.wasEdited}
                            currentCategory="open_question"
                            originalCategory={
                              item.originalAiExtraction?.category
                            }
                          />
                        </div>
                        <EvidenceChips
                          segmentIds={segIds}
                          activeEvidence={activeEvidence}
                          findingId={findingId}
                          findingLabel={findingLabel}
                          onShowEvidence={onShowEvidence}
                        />
                      </div>

                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {item.topic}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.reason}
                      </p>

                      <SourceAttributionRow
                        speakers={meta.speakers}
                        timestamps={meta.timestamps}
                      />

                      {meta.quotes[0] ? (
                        <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--text-muted)]">
                          <Quote className="mt-0.5 h-3 w-3 shrink-0" />
                          <span>
                            <span className="font-mono-code text-[11px]">
                              [{meta.quotes[0].segmentId}]
                            </span>{" "}
                            &ldquo;{meta.quotes[0].text}&rdquo;
                          </span>
                        </p>
                      ) : null}

                      <ReviewerNoteCallout notes={item.reviewerNotes} />

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="soft"
                            size="sm"
                            onClick={() =>
                              handleStatusAction(
                                "open_question",
                                item.id,
                                "confirmed",
                                `Confirmed open question "${item.topic.slice(0, 32)}"`,
                              )
                            }
                          >
                            <Check className="h-3 w-3" />
                            Confirm
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() =>
                              openEditDrawer({
                                mode: "edit",
                                sourceCategory: "open_question",
                                itemId: item.id,
                                text: item.topic,
                                owner: item.participants[0] ?? "",
                                deadline: "",
                                evidenceSegmentIds: segIds,
                                reviewerNotes: item.reviewerNotes ?? "",
                                originalAiExtraction: item.originalAiExtraction,
                              })
                            }
                          >
                            <Pencil className="h-3 w-3" />
                            Edit
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() =>
                              handleStatusAction(
                                "open_question",
                                item.id,
                                "rejected",
                                `Rejected open question "${item.topic.slice(0, 32)}"`,
                              )
                            }
                          >
                            <X className="h-3 w-3" />
                            Reject
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={!canUndo}
                            onClick={() =>
                              handleItemUndo(
                                "open_question",
                                item.id,
                                item.reviewStatus,
                                item.wasEdited,
                              )
                            }
                            title={
                              canUndo
                                ? "Undo last change or reset status"
                                : "No review change to undo"
                            }
                          >
                            <RotateCcw className="h-3 w-3" />
                            Undo
                          </Button>
                        </div>

                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={segIds.length === 0}
                          onClick={() =>
                            onShowEvidence({
                              findingId,
                              findingLabel,
                              segmentIds: segIds,
                            })
                          }
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Show Evidence</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CollapsibleSection>

          {/* 5. Suggestions & AI Interpretations */}
          <CollapsibleSection
            title="Suggestions & AI Interpretations"
            count={filteredSuggestions.length}
            badge={<Badge variant="neutral">Non-Binding Suggestions</Badge>}
          >
            {filteredSuggestions.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {activeFilter === "all"
                  ? "No tentative suggestions or AI interpretations were identified."
                  : "No suggestions match the selected filter."}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredSuggestions.map(
                  (item: AiInterpretationOrSuggestion) => {
                    const findingId = `finding-${item.id}`;
                    const findingLabel = `Suggestion ${item.id}`;
                    const segIds = item.relatedSegmentIds;
                    const meta = getSourceMetadata(segIds, segmentMap);
                    const isPulsing = pulsingFindingId === findingId;
                    const canUndo = hasUndoForItem(
                      item.id,
                      item.reviewStatus,
                      item.wasEdited,
                    );

                    return (
                      <div
                        key={item.id}
                        id={findingId}
                        ref={(el) => {
                          findingRefs.current[findingId] = el;
                        }}
                        className={cn(
                          "scroll-mt-20 rounded-[var(--radius-md)] border p-3.5 transition-all",
                          item.reviewStatus === "rejected"
                            ? "border-[var(--status-danger-border)] bg-[var(--bg-subtle)] opacity-70"
                            : isPulsing
                              ? "border-2 border-[var(--accent-primary)] bg-[var(--accent-secondary)]/35 shadow-[var(--shadow-sm)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                        )}
                      >
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="neutral">
                              <Sparkles className="h-3 w-3" />
                              {item.kind === "ai_interpretation"
                                ? "AI Interpretation"
                                : "Suggestion"}
                            </Badge>
                            <ReviewStatusBadge
                              status={item.reviewStatus}
                              wasEdited={item.wasEdited}
                            />
                            <ProvenanceBadges
                              provenance={item.provenance}
                              wasEdited={item.wasEdited}
                              currentCategory="suggestion"
                              originalCategory={
                                item.originalAiExtraction?.category
                              }
                            />
                          </div>
                          <EvidenceChips
                            segmentIds={segIds}
                            activeEvidence={activeEvidence}
                            findingId={findingId}
                            findingLabel={findingLabel}
                            onShowEvidence={onShowEvidence}
                          />
                        </div>

                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {item.title}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                          {item.rationale}
                        </p>

                        <SourceAttributionRow
                          speakers={meta.speakers}
                          timestamps={meta.timestamps}
                        />

                        {meta.quotes[0] ? (
                          <p className="mt-2 flex items-start gap-1.5 text-xs text-[var(--text-muted)]">
                            <Quote className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>
                              <span className="font-mono-code text-[11px]">
                                [{meta.quotes[0].segmentId}]
                              </span>{" "}
                              &ldquo;{meta.quotes[0].text}&rdquo;
                            </span>
                          </p>
                        ) : null}

                        <ReviewerNoteCallout notes={item.reviewerNotes} />

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Button
                              variant="soft"
                              size="sm"
                              onClick={() =>
                                handleStatusAction(
                                  "suggestion",
                                  item.id,
                                  "confirmed",
                                  `Confirmed suggestion "${item.title.slice(0, 32)}"`,
                                )
                              }
                            >
                              <Check className="h-3 w-3" />
                              Confirm
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                openEditDrawer({
                                  mode: "edit",
                                  sourceCategory: "suggestion",
                                  itemId: item.id,
                                  text: item.title,
                                  owner: "",
                                  deadline: "",
                                  evidenceSegmentIds: segIds,
                                  reviewerNotes: item.reviewerNotes ?? "",
                                  originalAiExtraction:
                                    item.originalAiExtraction,
                                })
                              }
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() =>
                                handleStatusAction(
                                  "suggestion",
                                  item.id,
                                  "rejected",
                                  `Rejected suggestion "${item.title.slice(0, 32)}"`,
                                )
                              }
                            >
                              <X className="h-3 w-3" />
                              Reject
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={!canUndo}
                              onClick={() =>
                                handleItemUndo(
                                  "suggestion",
                                  item.id,
                                  item.reviewStatus,
                                  item.wasEdited,
                                )
                              }
                              title={
                                canUndo
                                  ? "Undo last change or reset status"
                                  : "No review change to undo"
                              }
                            >
                              <RotateCcw className="h-3 w-3" />
                              Undo
                            </Button>
                          </div>

                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={segIds.length === 0}
                            onClick={() =>
                              onShowEvidence({
                                findingId,
                                findingLabel,
                                segmentIds: segIds,
                              })
                            }
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Show Evidence</span>
                          </Button>
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            )}
          </CollapsibleSection>

          {/* 6. Meeting Overview */}
          {activeFilter === "all" ? (
            <CollapsibleSection
              title="Meeting Overview"
              count={report.summarySections.length}
              defaultOpen={false}
            >
              <div className="space-y-4">
                {report.summarySections.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    No overview items extracted for this meeting.
                  </p>
                ) : (
                  report.summarySections.map((section) => (
                    <div key={section.heading}>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                        {section.heading}
                      </h4>
                      <ul className="space-y-2">
                        {section.bullets.map((bullet, idx) => (
                          <li
                            key={idx}
                            className="flex flex-wrap items-start justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)]"
                          >
                            <span className="flex-1">{bullet.text}</span>
                            <EvidenceChips
                              segmentIds={bullet.segmentIds}
                              activeEvidence={activeEvidence}
                              findingId={`overview-${idx}`}
                              findingLabel="Overview Bullet"
                              onShowEvidence={onShowEvidence}
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))
                )}
              </div>
            </CollapsibleSection>
          ) : null}
        </>
      ) : null}

      {/* Stage 10 Accountability, Smart Follow-Ups, Email Draft & Revision Detection */}
      <FollowUpToolsPanel report={report} onShowEvidence={onShowEvidence} />

      <ReviewItemDrawer
        open={drawerInitial !== null}
        initial={drawerInitial}
        segments={report.segments}
        onClose={() => setDrawerInitial(null)}
        onSubmit={handleDrawerSubmit}
        onRestoreOriginal={
          drawerInitial?.originalAiExtraction
            ? handleRestoreOriginalFromDrawer
            : undefined
        }
      />
    </div>
  );
}
