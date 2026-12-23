"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  GitCommitHorizontal,
  Mail,
  MessageCircleQuestion,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  buildFollowUpEmailDraft,
  computeAccountabilityMetrics,
  detectRevisedCommitments,
  generateFollowUpQuestions,
} from "@/lib/report/accountability";
import { cn } from "@/lib/utils/cn";
import type { MeetingReport } from "@/types/meeting";

interface FollowUpToolsPanelProps {
  report: MeetingReport;
  onShowEvidence?: (params: {
    findingId: string;
    findingLabel: string;
    segmentIds: string[];
    focusedSegmentId?: string;
  }) => void;
}

type ToolTab = "followups" | "email" | "revisions";

export function FollowUpToolsPanel({
  report,
  onShowEvidence,
}: FollowUpToolsPanelProps) {
  const [activeTab, setActiveTab] = useState<ToolTab>("followups");
  const [questionEdits, setQuestionEdits] = useState<Record<string, string>>(
    {},
  );
  const [copiedQuestions, setCopiedQuestions] = useState(false);

  const [emailOverride, setEmailOverride] = useState<{
    baseKey: string;
    subject: string;
    body: string;
  } | null>(null);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const [reviewedRevisions, setReviewedRevisions] = useState<
    Record<string, boolean>
  >({});

  const accountability = useMemo(
    () => computeAccountabilityMetrics(report),
    [report],
  );
  const followUps = useMemo(
    () => generateFollowUpQuestions(report),
    [report],
  );
  const emailDraft = useMemo(() => buildFollowUpEmailDraft(report), [report]);
  const revisedCommitments = useMemo(
    () => detectRevisedCommitments(report.segments),
    [report.segments],
  );

  const baseEmailKey = `${emailDraft.subject}::${emailDraft.body}`;
  const currentSubject =
    emailOverride && emailOverride.baseKey === baseEmailKey
      ? emailOverride.subject
      : emailDraft.subject;
  const currentBody =
    emailOverride && emailOverride.baseKey === baseEmailKey
      ? emailOverride.body
      : emailDraft.body;

  const missingOwnerQuestions = followUps.filter(
    (q) => q.missingField === "owner",
  );
  const missingDeadlineQuestions = followUps.filter(
    (q) => q.missingField === "deadline",
  );

  function getQuestionText(id: string, fallback: string): string {
    return questionEdits[id] ?? fallback;
  }

  async function handleCopyQuestions() {
    if (followUps.length === 0) return;
    setClipboardError(null);

    const sections: string[] = [];
    if (missingOwnerQuestions.length > 0) {
      sections.push(
        "Missing Owners:\n" +
          missingOwnerQuestions
            .map(
              (q) =>
                `- ${getQuestionText(q.id, q.question)} [${q.evidenceSegmentIds.join(", ")}]`,
            )
            .join("\n"),
      );
    }
    if (missingDeadlineQuestions.length > 0) {
      sections.push(
        "Missing Deadlines:\n" +
          missingDeadlineQuestions
            .map(
              (q) =>
                `- ${getQuestionText(q.id, q.question)} [${q.evidenceSegmentIds.join(", ")}]`,
            )
            .join("\n"),
      );
    }

    try {
      await navigator.clipboard.writeText(sections.join("\n\n"));
      setCopiedQuestions(true);
      window.setTimeout(() => setCopiedQuestions(false), 2500);
    } catch {
      setClipboardError(
        "Clipboard access blocked by browser. You can copy the text directly from the fields.",
      );
    }
  }

  async function handleCopyEmail() {
    setClipboardError(null);
    const fullEmail = `Subject: ${currentSubject}\n\n${currentBody}`;
    try {
      await navigator.clipboard.writeText(fullEmail);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      setClipboardError(
        "Clipboard access blocked by browser. Select and copy the email text directly.",
      );
    }
  }

  return (
    <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-xs)]">
      {/* Feature 2: Accountability Score Banner */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck
              className="h-4 w-4 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Accountability Coverage &amp; Follow-Up Tools
            </h2>
            <Badge variant="neutral">Confirmed Tasks Only</Badge>
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            Measures confirmed tasks with both owner and deadline assigned —
            this reflects task ownership coverage, not AI extraction accuracy.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Accountability Score
            </p>
            <p className="font-mono-code text-xl font-semibold text-[var(--accent-primary)]">
              {accountability.formattedScore}
            </p>
          </div>
          <div className="h-8 w-px bg-[var(--border-subtle)]" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] text-[var(--text-secondary)]">
            <span>
              Complete:{" "}
              <strong className="font-mono-code text-[var(--text-primary)]">
                {accountability.completeAssignments}
              </strong>
            </span>
            <span>
              Total Confirmed:{" "}
              <strong className="font-mono-code text-[var(--text-primary)]">
                {accountability.totalConfirmedActions}
              </strong>
            </span>
            <span>
              Missing Owner:{" "}
              <strong className="font-mono-code text-[var(--status-warning)]">
                {accountability.missingOwners}
              </strong>
            </span>
            <span>
              Missing Deadline:{" "}
              <strong className="font-mono-code text-[var(--status-warning)]">
                {accountability.missingDeadlines}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Tab Selector */}
      <div
        role="tablist"
        aria-label="Follow-up workspace tools"
        className="flex flex-wrap gap-1.5"
      >
        {(
          [
            {
              id: "followups",
              label: `Follow-Up Questions (${followUps.length})`,
              icon: MessageCircleQuestion,
            },
            {
              id: "email",
              label: "Follow-Up Email Draft",
              icon: Mail,
            },
            {
              id: "revisions",
              label: `Revised Commitments (${revisedCommitments.length})`,
              icon: GitCommitHorizontal,
            },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {clipboardError ? (
        <p className="text-xs font-medium text-[var(--status-danger)]">
          {clipboardError}
        </p>
      ) : null}

      {/* Feature 1: Smart Follow-Up Questions */}
      {activeTab === "followups" ? (
        <div className="space-y-4 text-xs">
          {followUps.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-6 text-center text-[var(--text-secondary)]">
              {accountability.totalConfirmedActions === 0
                ? "Confirm action items above to automatically generate follow-up questions for any missing owners or deadlines."
                : "All confirmed action items already have both a responsible owner and a deadline."}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--text-muted)]">
                  Edit questions inline and copy for manual follow-up — MeetTrace
                  AI never sends messages or emails automatically.
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopyQuestions()}
                >
                  {copiedQuestions ? (
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {copiedQuestions ? "Copied Questions" : "Copy Follow-Ups"}
                  </span>
                </Button>
              </div>

              {missingOwnerQuestions.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--status-warning)]">
                    Missing Owners ({missingOwnerQuestions.length})
                  </h3>
                  {missingOwnerQuestions.map((q) => (
                    <div
                      key={q.id}
                      className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/35 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-secondary)]">
                          Task: {q.task}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {q.evidenceSegmentIds.map((segId) => (
                            <button
                              key={segId}
                              type="button"
                              onClick={() =>
                                onShowEvidence?.({
                                  findingId: `finding-${q.actionId}`,
                                  findingLabel: `Follow-up for ${q.actionId}`,
                                  segmentIds: q.evidenceSegmentIds,
                                  focusedSegmentId: segId,
                                })
                              }
                              className="font-mono-code rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] cursor-pointer"
                            >
                              [{segId}]
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="text"
                        aria-label={`Follow-up question for missing owner on ${q.task}`}
                        value={getQuestionText(q.id, q.question)}
                        onChange={(e) =>
                          setQuestionEdits((prev) => ({
                            ...prev,
                            [q.id]: e.target.value,
                          }))
                        }
                        className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  ))}
                </div>
              ) : null}

              {missingDeadlineQuestions.length > 0 ? (
                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--status-warning)]">
                    Missing Deadlines ({missingDeadlineQuestions.length})
                  </h3>
                  {missingDeadlineQuestions.map((q) => (
                    <div
                      key={q.id}
                      className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/35 p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--text-secondary)]">
                          Task: {q.task}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {q.evidenceSegmentIds.map((segId) => (
                            <button
                              key={segId}
                              type="button"
                              onClick={() =>
                                onShowEvidence?.({
                                  findingId: `finding-${q.actionId}`,
                                  findingLabel: `Follow-up for ${q.actionId}`,
                                  segmentIds: q.evidenceSegmentIds,
                                  focusedSegmentId: segId,
                                })
                              }
                              className="font-mono-code rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[11px] text-[var(--accent-primary)] hover:bg-[var(--accent-secondary)] cursor-pointer"
                            >
                              [{segId}]
                            </button>
                          ))}
                        </div>
                      </div>
                      <input
                        type="text"
                        aria-label={`Follow-up question for missing deadline on ${q.task}`}
                        value={getQuestionText(q.id, q.question)}
                        onChange={(e) =>
                          setQuestionEdits((prev) => ({
                            ...prev,
                            [q.id]: e.target.value,
                          }))
                        }
                        className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  ))}
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {/* Feature 3: Editable Follow-Up Email Draft */}
      {activeTab === "email" ? (
        <div className="space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-[var(--text-muted)]">
              Drafted from confirmed decisions, tasks, open questions, and
              missing items. Review and copy manually — never sent automatically.
            </p>
            <div className="flex items-center gap-2">
              {emailOverride && emailOverride.baseKey === baseEmailKey ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setEmailOverride(null)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset Draft</span>
                </Button>
              ) : null}
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleCopyEmail()}
              >
                {copiedEmail ? (
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{copiedEmail ? "Copied Email" : "Copy Email"}</span>
              </Button>
            </div>
          </div>

          <div>
            <label
              htmlFor="followup-email-subject"
              className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Subject
            </label>
            <input
              id="followup-email-subject"
              type="text"
              value={currentSubject}
              onChange={(e) =>
                setEmailOverride({
                  baseKey: baseEmailKey,
                  subject: e.target.value,
                  body: currentBody,
                })
              }
              className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="followup-email-body"
              className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
            >
              Email Body (Editable)
            </label>
            <textarea
              id="followup-email-body"
              rows={10}
              value={currentBody}
              onChange={(e) =>
                setEmailOverride({
                  baseKey: baseEmailKey,
                  subject: currentSubject,
                  body: e.target.value,
                })
              }
              className="font-mono-code w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-2.5 text-[11px] leading-relaxed text-[var(--text-primary)]"
            />
          </div>
        </div>
      ) : null}

      {/* Feature 4: Revised Commitment Detection */}
      {activeTab === "revisions" ? (
        <div className="space-y-3 text-xs">
          {revisedCommitments.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-6 text-center text-[var(--text-secondary)]">
              No explicit deadline or commitment corrections were detected in this
              transcript.
            </div>
          ) : (
            <div className="space-y-2.5">
              {revisedCommitments.map((rev) => {
                const reviewed = Boolean(reviewedRevisions[rev.id]);
                return (
                  <div
                    key={rev.id}
                    className={cn(
                      "rounded-[var(--radius-md)] border p-3",
                      rev.uncertainConflict && !reviewed
                        ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/45"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)]",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant={
                            reviewed
                              ? "decision"
                              : rev.uncertainConflict
                                ? "warning"
                                : "accent"
                          }
                        >
                          {reviewed
                            ? "Human Reviewed"
                            : rev.uncertainConflict
                              ? "Uncertain Conflict — Needs Review"
                              : "Detected Commitment Revision"}
                        </Badge>
                        {rev.speaker ? (
                          <span className="font-semibold text-[var(--text-primary)]">
                            {rev.speaker}
                          </span>
                        ) : null}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          setReviewedRevisions((prev) => ({
                            ...prev,
                            [rev.id]: !prev[rev.id],
                          }))
                        }
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                        <span>
                          {reviewed ? "Reviewed" : "Mark Reviewed"}
                        </span>
                      </Button>
                    </div>

                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="font-semibold text-[var(--text-muted)]">
                            Original deadline: {rev.originalDeadline}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onShowEvidence?.({
                                findingId: rev.id,
                                findingLabel: `Original commitment [${rev.originalSegmentId}]`,
                                segmentIds: [
                                  rev.originalSegmentId,
                                  rev.revisedSegmentId,
                                ],
                                focusedSegmentId: rev.originalSegmentId,
                              })
                            }
                            className="font-mono-code text-[11px] text-[var(--accent-primary)] hover:underline cursor-pointer"
                          >
                            [{rev.originalSegmentId}]
                          </button>
                        </div>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          &ldquo;{rev.originalText}&rdquo;
                        </p>
                      </div>

                      <div className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2">
                        <div className="mb-1 flex items-center justify-between">
                          <span className="font-semibold text-[var(--accent-primary)]">
                            Revised deadline: {rev.revisedDeadline}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onShowEvidence?.({
                                findingId: rev.id,
                                findingLabel: `Revised commitment [${rev.revisedSegmentId}]`,
                                segmentIds: [
                                  rev.originalSegmentId,
                                  rev.revisedSegmentId,
                                ],
                                focusedSegmentId: rev.revisedSegmentId,
                              })
                            }
                            className="font-mono-code text-[11px] text-[var(--accent-primary)] hover:underline cursor-pointer"
                          >
                            [{rev.revisedSegmentId}]
                          </button>
                        </div>
                        <p className="text-[11px] text-[var(--text-primary)]">
                          &ldquo;{rev.revisedText}&rdquo;
                        </p>
                      </div>
                    </div>

                    <p className="mt-2 flex items-start gap-1.5 text-[11px] text-[var(--text-muted)]">
                      <AlertTriangle
                        className="mt-0.5 h-3 w-3 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{rev.reason}</span>
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
