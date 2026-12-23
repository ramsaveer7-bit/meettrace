"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, RotateCcw, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { ReviewCategory } from "@/lib/report/reviewMutations";
import { cn } from "@/lib/utils/cn";
import type {
  OriginalAiItemSnapshot,
  TranscriptSegment,
} from "@/types/meeting";

export interface ReviewDrawerInitialData {
  mode: "edit" | "create";
  sourceCategory: ReviewCategory;
  itemId?: string;
  text: string;
  owner: string;
  deadline: string;
  evidenceSegmentIds: string[];
  reviewerNotes: string;
  originalAiExtraction?: OriginalAiItemSnapshot;
}

interface ReviewItemDrawerProps {
  open: boolean;
  initial: ReviewDrawerInitialData | null;
  segments: TranscriptSegment[];
  onClose: () => void;
  onSubmit: (data: {
    mode: "edit" | "create";
    sourceCategory: ReviewCategory;
    itemId?: string;
    targetCategory: ReviewCategory;
    text: string;
    owner: string | null;
    deadline: string | null;
    evidenceSegmentIds: string[];
    reviewerNotes: string | null;
  }) => void;
  onRestoreOriginal?: () => void;
}

const CATEGORY_OPTIONS: { value: ReviewCategory; label: string }[] = [
  { value: "decision", label: "Explicit Decision" },
  { value: "action", label: "Action Item" },
  { value: "open_question", label: "Open Question" },
  { value: "suggestion", label: "Suggestion" },
];

export function ReviewItemDrawer({
  open,
  initial,
  segments,
  onClose,
  onSubmit,
  onRestoreOriginal,
}: ReviewItemDrawerProps) {
  const [category, setCategory] = useState<ReviewCategory>("action");
  const [text, setText] = useState("");
  const [owner, setOwner] = useState("");
  const [deadline, setDeadline] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [reviewerNotes, setReviewerNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!open || !initial) return;
    const timer = window.setTimeout(() => {
      setCategory(initial.sourceCategory);
      setText(initial.text);
      setOwner(initial.owner);
      setDeadline(initial.deadline);
      setSelectedIds(initial.evidenceSegmentIds);
      setReviewerNotes(initial.reviewerNotes);
      setFormError(null);
      setConfirmDiscard(false);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, initial]);

  const isDirty = Boolean(
    initial &&
      (category !== initial.sourceCategory ||
        text !== initial.text ||
        owner !== initial.owner ||
        deadline !== initial.deadline ||
        reviewerNotes !== initial.reviewerNotes ||
        selectedIds.join(",") !== initial.evidenceSegmentIds.join(",")),
  );

  function requestClose() {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        if (isDirty && !confirmDiscard) {
          setConfirmDiscard(true);
        } else {
          onClose();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, isDirty, confirmDiscard, onClose]);

  function toggleSegmentId(id: string) {
    setFormError(null);
    setConfirmDiscard(false);
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function handleSave() {
    if (!initial) return;
    const trimmed = text.trim();
    if (!trimmed) {
      setFormError("Item description cannot be empty.");
      return;
    }

    const requiresEvidence =
      category === "decision" ||
      category === "action" ||
      category === "open_question";

    if (requiresEvidence && selectedIds.length === 0) {
      setFormError(
        "Select at least one supporting transcript line for decisions, action items, or open questions.",
      );
      return;
    }

    onSubmit({
      mode: initial.mode,
      sourceCategory: initial.sourceCategory,
      itemId: initial.itemId,
      targetCategory: category,
      text: trimmed,
      owner: owner.trim() || null,
      deadline: deadline.trim() || null,
      evidenceSegmentIds: selectedIds,
      reviewerNotes: reviewerNotes.trim() || null,
    });
  }

  return (
    <AnimatePresence>
      {open && initial ? (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={requestClose}
            className="fixed inset-0 bg-[#142822]/45"
          />

          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="relative z-10 box-border flex h-full w-full max-w-lg flex-col overflow-x-hidden border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-md)]"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-4">
              <div>
                <h2
                  id="review-drawer-title"
                  className="text-base font-semibold text-[var(--text-primary)]"
                >
                  {initial.mode === "create"
                    ? "Add Missed Finding (Human Provenance)"
                    : "Edit Extracted Finding"}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {initial.mode === "create"
                    ? "Manually added findings are clearly tagged with human provenance."
                    : "Saving edits resets review status to Pending so you can confirm the updated item."}
                </p>
              </div>
              <button
                type="button"
                onClick={requestClose}
                aria-label="Close edit panel"
                className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="min-w-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-5 py-4 text-xs">
              {initial.originalAiExtraction ? (
                <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text-secondary)]">
                      Original AI Extraction (Preserved)
                    </span>
                    <Badge variant="neutral">
                      {initial.originalAiExtraction.category.replace("_", " ")}
                    </Badge>
                  </div>
                  <p className="text-[var(--text-primary)]">
                    {initial.originalAiExtraction.text}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    AI Owner: {initial.originalAiExtraction.owner ?? "None"} · AI
                    Deadline: {initial.originalAiExtraction.deadline ?? "None"} ·
                    Lines: [
                    {initial.originalAiExtraction.evidenceSegmentIds.join(", ")}]
                  </p>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="drawer-category"
                  className="mb-1.5 block font-medium text-[var(--text-secondary)]"
                >
                  Item Category
                </label>
                <select
                  id="drawer-category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value as ReviewCategory);
                    setConfirmDiscard(false);
                  }}
                  className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="drawer-description"
                  className="mb-1.5 block font-medium text-[var(--text-secondary)]"
                >
                  Item Description
                </label>
                <textarea
                  id="drawer-description"
                  rows={3}
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setFormError(null);
                    setConfirmDiscard(false);
                  }}
                  placeholder="Enter clear statement or action description…"
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-2.5 text-sm text-[var(--text-primary)]"
                />
              </div>

              {(category === "action" || category === "decision") ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="drawer-owner"
                      className="mb-1.5 block font-medium text-[var(--text-secondary)]"
                    >
                      {category === "decision"
                        ? "Agreed By (optional)"
                        : "Responsible Owner"}
                    </label>
                    <input
                      id="drawer-owner"
                      type="text"
                      value={owner}
                      onChange={(e) => {
                        setOwner(e.target.value);
                        setConfirmDiscard(false);
                      }}
                      placeholder="Leave blank if Needs owner"
                      className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                    />
                  </div>

                  {category === "action" ? (
                    <div>
                      <label
                        htmlFor="drawer-deadline"
                        className="mb-1.5 block font-medium text-[var(--text-secondary)]"
                      >
                        Deadline (Reviewer-Supplied if Added)
                      </label>
                      <input
                        id="drawer-deadline"
                        type="text"
                        value={deadline}
                        onChange={(e) => {
                          setDeadline(e.target.value);
                          setConfirmDiscard(false);
                        }}
                        placeholder="Leave blank if Needs deadline"
                        className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)]"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Evidence Reference Selection */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Supporting Evidence References ({selectedIds.length} selected)
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {category === "suggestion"
                      ? "Optional for suggestions"
                      : "Required (select ≥ 1 line)"}
                  </span>
                </div>
                <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2">
                  {segments.map((seg) => {
                    const checked = selectedIds.includes(seg.id);
                    return (
                      <label
                        key={seg.id}
                        className={cn(
                          "flex items-start gap-2 rounded-[var(--radius-sm)] border p-2 cursor-pointer transition-colors",
                          checked
                            ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/45"
                            : "border-transparent hover:bg-[var(--bg-subtle)]",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSegmentId(seg.id)}
                          className="mt-0.5 accent-[var(--accent-primary)]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono-code font-semibold text-[var(--accent-primary)]">
                              [{seg.id}]
                            </span>
                            {seg.speaker ? (
                              <span className="font-semibold text-[var(--text-primary)]">
                                {seg.speaker}
                              </span>
                            ) : null}
                            {seg.timestamp ? (
                              <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                                {seg.timestamp}
                              </span>
                            ) : null}
                          </div>
                          <p className="line-clamp-2 text-[var(--text-secondary)]">
                            {seg.text}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="drawer-notes"
                  className="mb-1.5 block font-medium text-[var(--text-secondary)]"
                >
                  Reviewer Notes (optional)
                </label>
                <textarea
                  id="drawer-notes"
                  rows={2}
                  value={reviewerNotes}
                  onChange={(e) => {
                    setReviewerNotes(e.target.value);
                    setConfirmDiscard(false);
                  }}
                  placeholder="Context, rationale for reassignment or reclassification…"
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)]"
                />
              </div>

              {formError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2.5 text-xs text-[var(--status-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              ) : null}

              {confirmDiscard ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2.5 text-xs text-[var(--status-warning)]"
                >
                  <span>You have unsaved edits. Discard changes?</span>
                  <div className="flex gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmDiscard(false)}
                    >
                      Keep Editing
                    </Button>
                    <Button variant="danger" size="sm" onClick={onClose}>
                      Discard
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-5 py-3.5">
              <div>
                {initial.mode === "edit" &&
                initial.originalAiExtraction &&
                onRestoreOriginal ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onRestoreOriginal}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Restore Original AI</span>
                  </Button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <Button variant="ghost" size="sm" onClick={requestClose}>
                  Cancel
                </Button>
                <Button variant="primary" size="sm" onClick={handleSave}>
                  {initial.mode === "create"
                    ? "Add Finding"
                    : "Save Review Changes"}
                </Button>
              </div>
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
