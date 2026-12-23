"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  AlertCircle,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { EvaluationMetricsChart } from "@/components/charts/EvaluationMetricsChart";
import { PageHeader } from "@/components/layout/PageHeader";
import { AccessTokenGateNotice } from "@/components/security/AccessTokenGateNotice";
import { apiUrl } from "@/lib/config/apiBase";
import { buildAiRequestHeaders } from "@/lib/security/clientAccessToken";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  aggregateEvaluationResults,
  applyHumanMatchVerdicts,
  exportHumanAnnotationsCsv,
  formatScorePercent,
  parseHumanAnnotationsCsv,
  STAGE8_EVAL_MEETINGS,
  type BenchmarkTranscript,
  type EvaluationCategory,
  type EvaluationSuiteResponse,
  type GroundTruthItem,
} from "@/lib/evaluation";
import { processTranscriptInput } from "@/lib/parsers/transcript";
import { cn } from "@/lib/utils/cn";
import type { ExtractedItemKind } from "@/lib/validation/analysis";

const EVAL_ANNOTATIONS_STORAGE_KEY = "meettrace_eval_human_annotations_v1";

const CATEGORY_DISPLAY: Record<EvaluationCategory, string> = {
  overall: "Overall",
  decision: "Decisions",
  action: "Action Items",
  owner: "Owners",
  deadline: "Deadlines",
  suggestion: "Suggestions",
  open_question: "Open Questions",
};

type EvalScope = "all" | "dev" | "held_out" | string;

export default function EvaluationPage() {
  const csvInputRef = useRef<HTMLInputElement>(null);
  const [dataset, setDataset] = useState<BenchmarkTranscript[]>(
    STAGE8_EVAL_MEETINGS,
  );
  const [activeAnnotateId, setActiveAnnotateId] = useState<string>(
    STAGE8_EVAL_MEETINGS[0]?.id ?? "meeting-01",
  );
  const [showAnnotationPanel, setShowAnnotationPanel] = useState(true);

  // Annotation form fields
  const [newCategory, setNewCategory] = useState<ExtractedItemKind>("action");
  const [newDescription, setNewDescription] = useState("");
  const [newOwner, setNewOwner] = useState("");
  const [newDeadline, setNewDeadline] = useState("");
  const [newLineIds, setNewLineIds] = useState<string[]>([]);
  const [csvNotice, setCsvNotice] = useState<string | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);

  // Evaluation runner state
  const [scope, setScope] = useState<EvalScope>("all");
  const [running, setRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [rawSuiteResult, setRawSuiteResult] =
    useState<EvaluationSuiteResponse | null>(null);
  const [matchVerdicts, setMatchVerdicts] = useState<
    Record<string, "candidate" | "accepted" | "rejected">
  >({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Hydrate human annotations from disk CSV (if present on server) or dedicated browser storage
  useEffect(() => {
    let cancelled = false;
    async function hydrate() {
      let diskMap: Map<string, BenchmarkTranscript> | null = null;
      try {
        const res = await fetch(apiUrl("/api/evaluate"));
        if (res.ok) {
          const json = (await res.json()) as {
            ok: boolean;
            dataset?: BenchmarkTranscript[];
          };
          if (json.ok && json.dataset) {
            diskMap = new Map(json.dataset.map((m) => [m.id, m]));
          }
        }
      } catch {
        // Ignore network errors on hydration
      }

      if (cancelled) return;

      try {
        const savedRaw = window.localStorage.getItem(
          EVAL_ANNOTATIONS_STORAGE_KEY,
        );
        if (savedRaw) {
          const savedMap = new Map(
            (
              JSON.parse(savedRaw) as {
                id: string;
                annotatedByHuman: boolean;
                groundTruth: GroundTruthItem[];
              }[]
            ).map((x) => [x.id, x]),
          );
          setDataset(
            STAGE8_EVAL_MEETINGS.map((base) => {
              const saved = savedMap.get(base.id);
              const fromDisk = diskMap?.get(base.id);
              if (saved) {
                return {
                  ...base,
                  annotatedByHuman: saved.annotatedByHuman,
                  groundTruth: saved.groundTruth,
                };
              }
              if (fromDisk?.annotatedByHuman) {
                return fromDisk;
              }
              return base;
            }),
          );
          return;
        }
      } catch {
        // Ignore localStorage parse errors
      }

      if (diskMap) {
        setDataset(
          STAGE8_EVAL_MEETINGS.map((base) => diskMap?.get(base.id) ?? base),
        );
      }
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  function persistDataset(next: BenchmarkTranscript[]) {
    setDataset(next);
    try {
      const compact = next.map((m) => ({
        id: m.id,
        annotatedByHuman: Boolean(m.annotatedByHuman),
        groundTruth: m.groundTruth,
      }));
      window.localStorage.setItem(
        EVAL_ANNOTATIONS_STORAGE_KEY,
        JSON.stringify(compact),
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  const annotatedMeetings = useMemo(
    () => dataset.filter((m) => m.annotatedByHuman),
    [dataset],
  );

  const activeMeeting = useMemo(
    () => dataset.find((m) => m.id === activeAnnotateId) ?? dataset[0],
    [dataset, activeAnnotateId],
  );

  const activeSegments = useMemo(() => {
    if (!activeMeeting) return [];
    const parsed = processTranscriptInput(activeMeeting.transcript);
    return parsed.ok ? parsed.segments : [];
  }, [activeMeeting]);

  // Apply live human match verdicts onto raw suite output
  const effectiveSuite = useMemo(() => {
    if (!rawSuiteResult) return null;
    const adjustedResults = rawSuiteResult.results.map((r) =>
      applyHumanMatchVerdicts(r, matchVerdicts),
    );
    const agg = aggregateEvaluationResults(adjustedResults);
    return {
      ...rawSuiteResult,
      aggregateOverall: agg.aggregateOverall,
      aggregateByCategory: agg.aggregateByCategory,
      aggregateFieldAccuracy: agg.aggregateFieldAccuracy,
      results: adjustedResults,
    };
  }, [rawSuiteResult, matchVerdicts]);

  function toggleLineId(lineId: string) {
    setNewLineIds((prev) =>
      prev.includes(lineId)
        ? prev.filter((id) => id !== lineId)
        : [...prev, lineId],
    );
  }

  function handleAddAnnotationRow() {
    if (!activeMeeting) return;
    setCsvError(null);
    setCsvNotice(null);

    const desc = newDescription.trim();
    if (!desc) {
      setCsvError("Expected description is required for an annotation.");
      return;
    }
    if (newLineIds.length === 0) {
      setCsvError("Select at least one supporting transcript line ID (L001+).");
      return;
    }

    const item: GroundTruthItem = {
      id: `GT-${activeMeeting.id}-${activeMeeting.groundTruth.length + 1}`,
      kind: newCategory,
      text: desc,
      owner: newOwner.trim() || null,
      deadlineText: newDeadline.trim() || null,
      expectedEvidenceLineIds: newLineIds,
    };

    const next = dataset.map((m) =>
      m.id === activeMeeting.id
        ? {
            ...m,
            annotatedByHuman: true,
            groundTruth: [...m.groundTruth, item],
          }
        : m,
    );
    persistDataset(next);
    setNewDescription("");
    setNewOwner("");
    setNewDeadline("");
    setNewLineIds([]);
    setCsvNotice(`Added human annotation to ${activeMeeting.id}.`);
  }

  function handleDeleteAnnotationRow(meetingId: string, gtId: string) {
    setCsvNotice(null);
    setCsvError(null);
    const next = dataset.map((m) => {
      if (m.id !== meetingId) return m;
      const filtered = m.groundTruth.filter((g) => g.id !== gtId);
      return {
        ...m,
        groundTruth: filtered,
        annotatedByHuman: filtered.length > 0 ? true : Boolean(m.annotatedByHuman),
      };
    });
    persistDataset(next);
  }

  function handleToggleAnnotatedStatus(meetingId: string, checked: boolean) {
    setCsvNotice(null);
    setCsvError(null);
    const next = dataset.map((m) =>
      m.id === meetingId ? { ...m, annotatedByHuman: checked } : m,
    );
    persistDataset(next);
  }

  async function handleUploadAnnotationsCsv(e: ChangeEvent<HTMLInputElement>) {
    setCsvError(null);
    setCsvNotice(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseHumanAnnotationsCsv(text);
      if (!parsed.ok) {
        setCsvError(parsed.error);
        return;
      }

      const annotatedSet = new Set(parsed.annotatedMeetingIds);
      const next = dataset.map((m) => {
        if (!annotatedSet.has(m.id)) return m;
        return {
          ...m,
          annotatedByHuman: true,
          groundTruth: parsed.byMeetingId[m.id] ?? [],
        };
      });
      persistDataset(next);
      setCsvNotice(
        `Loaded human annotations for ${parsed.annotatedMeetingIds.length} meeting(s) from CSV.`,
      );
    } catch {
      setCsvError("Unable to read CSV annotation file.");
    } finally {
      e.target.value = "";
    }
  }

  function handleDownloadCsvTemplateOrAnnotations() {
    const csv = exportHumanAnnotationsCsv(dataset);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "human-annotations.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleRunEvaluation() {
    if (running) return;
    setRunning(true);
    setErrorMessage(null);

    try {
      const targetMeetings = dataset.filter((m) => {
        if (!m.annotatedByHuman) return false;
        if (scope === "all") return true;
        if (scope === "dev") return m.split === "dev";
        if (scope === "held_out") return m.split === "held_out";
        return m.id === scope;
      });

      if (targetMeetings.length === 0) {
        setErrorMessage(
          "No human-annotated meetings match the selected scope. Complete human ground-truth annotations below before evaluating.",
        );
        return;
      }

      const res = await fetch(apiUrl("/api/evaluate"), {
        method: "POST",
        credentials: "include",
        headers: buildAiRequestHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          benchmarkIds: targetMeetings.map((m) => m.id),
          annotations: targetMeetings.map((m) => ({
            id: m.id,
            annotatedByHuman: Boolean(m.annotatedByHuman),
            groundTruth: m.groundTruth,
          })),
        }),
      });

      const json = (await res.json()) as Partial<EvaluationSuiteResponse> & {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !json.ok || !json.results) {
        setErrorMessage(
          json.error ?? `Evaluation failed with HTTP ${res.status}.`,
        );
        return;
      }

      setRawSuiteResult(json as EvaluationSuiteResponse);
      setMatchVerdicts({});
      setExpandedId(json.results[0]?.benchmarkId ?? null);
    } catch {
      setErrorMessage(
        "Network error while contacting /api/evaluate. Verify server is running.",
      );
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Precision & Recall Evaluation"
        description="Measure genuine extraction accuracy against human-annotated development and held-out transcripts. Evaluation results remain separate from workspace analytics."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select evaluation split or meeting"
              disabled={running}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="h-8 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
            >
              <option value="all">
                All Human-Annotated ({annotatedMeetings.length}/
                {dataset.length})
              </option>
              <option value="dev">Dev Split (Meetings 1–2)</option>
              <option value="held_out">Held-Out Split (Meetings 3–6)</option>
              {dataset.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
            <Button
              variant="primary"
              size="sm"
              disabled={running || annotatedMeetings.length === 0}
              onClick={() => void handleRunEvaluation()}
              title={
                annotatedMeetings.length === 0
                  ? "Complete human ground-truth annotations before running evaluation"
                  : "Run live extraction pipeline on annotated meetings"
              }
            >
              {running ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Evaluating…</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Run Evaluation</span>
                </>
              )}
            </Button>
          </div>
        }
      />

      <AccessTokenGateNotice compact />

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-xs text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Evaluation run failed</p>
            <p>{errorMessage}</p>
          </div>
        </div>
      ) : null}

      {/* Top Run & Metric Cards (N/A or Pending when unavailable) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Annotated / Evaluated Meetings
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {annotatedMeetings.length} /{" "}
            {effectiveSuite ? effectiveSuite.evaluatedMeetingCount : 0}
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {dataset.length} dataset meetings (2 Dev, 4 Held-Out)
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Overall Precision
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {effectiveSuite
              ? formatScorePercent(effectiveSuite.aggregateOverall.precision)
              : "Pending"}
          </p>
          <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
            {effectiveSuite
              ? `TP ${effectiveSuite.aggregateOverall.tp} · FP ${effectiveSuite.aggregateOverall.fp}`
              : "Requires human annotations & run"}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Overall Recall
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {effectiveSuite
              ? formatScorePercent(effectiveSuite.aggregateOverall.recall)
              : "Pending"}
          </p>
          <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
            {effectiveSuite
              ? `TP ${effectiveSuite.aggregateOverall.tp} · FN ${effectiveSuite.aggregateOverall.fn}`
              : "Requires human annotations & run"}
          </p>
        </Card>

        <Card className="p-4">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Overall F1 Score
          </p>
          <p className="font-mono-code mt-2 text-2xl font-semibold text-[var(--text-primary)]">
            {effectiveSuite
              ? formatScorePercent(effectiveSuite.aggregateOverall.f1)
              : "Pending"}
          </p>
          <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
            {effectiveSuite
              ? `${effectiveSuite.model} · ${effectiveSuite.promptVersion}`
              : "Prompt version tracked per run"}
          </p>
        </Card>
      </div>

      {/* Human Ground-Truth Annotation Workspace */}
      <Card padded={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <button
            type="button"
            onClick={() => setShowAnnotationPanel((prev) => !prev)}
            className="flex items-center gap-2 text-left cursor-pointer"
          >
            <FileSpreadsheet
              className="h-4 w-4 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Human Ground-Truth Annotations ({annotatedMeetings.length}/
                {dataset.length} Completed)
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                Human reviewers must manually annotate transcripts or upload{" "}
                <span className="font-mono-code">human-annotations.csv</span>.
                AI outputs are never auto-marked as ground truth.
              </p>
            </div>
            <ChevronDown
              className={cn(
                "ml-2 h-4 w-4 text-[var(--text-muted)] transition-transform",
                showAnnotationPanel ? "rotate-180" : "rotate-0",
              )}
            />
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => void handleUploadAnnotationsCsv(e)}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => csvInputRef.current?.click()}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload CSV</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleDownloadCsvTemplateOrAnnotations}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download CSV</span>
            </Button>
          </div>
        </div>

        {showAnnotationPanel && activeMeeting ? (
          <div className="space-y-4 border-t border-[var(--border-subtle)] p-4 text-xs">
            {csvNotice ? (
              <p className="font-medium text-[var(--accent-primary)]">
                {csvNotice}
              </p>
            ) : null}
            {csvError ? (
              <p className="font-medium text-[var(--status-danger)]">
                {csvError}
              </p>
            ) : null}

            {/* Meeting Tabs (Dev vs Held-Out) */}
            <div className="flex flex-wrap gap-1.5">
              {dataset.map((m) => {
                const selected = m.id === activeMeeting.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setActiveAnnotateId(m.id);
                      setNewLineIds([]);
                      setCsvError(null);
                    }}
                    className={cn(
                      "flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 py-1.5 font-medium transition-colors cursor-pointer",
                      selected
                        ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)] text-[var(--accent-secondary-text)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]",
                    )}
                  >
                    <span>{m.id}</span>
                    <Badge
                      variant={m.split === "dev" ? "pending" : "neutral"}
                    >
                      {m.split === "dev" ? "Dev" : "Held-Out"}
                    </Badge>
                    {m.annotatedByHuman ? (
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-[var(--accent-primary)]"
                        aria-label="Human annotated"
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left: Transcript Lines */}
              <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[var(--text-primary)]">
                    {activeMeeting.title}
                  </p>
                  <label className="flex cursor-pointer items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <input
                      type="checkbox"
                      checked={Boolean(activeMeeting.annotatedByHuman)}
                      onChange={(e) =>
                        handleToggleAnnotatedStatus(
                          activeMeeting.id,
                          e.target.checked,
                        )
                      }
                      className="h-3.5 w-3.5 accent-[var(--accent-primary)]"
                    />
                    <span>Human Annotated</span>
                  </label>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {activeMeeting.description}
                </p>

                <div className="space-y-1.5 pt-1">
                  {activeSegments.map((seg) => {
                    const checked = newLineIds.includes(seg.id);
                    return (
                      <label
                        key={seg.id}
                        className={cn(
                          "flex cursor-pointer items-start gap-2 rounded-[var(--radius-sm)] border p-2",
                          checked
                            ? "border-[var(--accent-primary)] bg-[var(--accent-secondary)]/55"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)]",
                        )}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleLineId(seg.id)}
                          className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent-primary)]"
                        />
                        <div>
                          <span className="font-mono-code font-semibold text-[var(--accent-primary)]">
                            [{seg.id}]
                          </span>{" "}
                          {seg.speaker ? (
                            <span className="font-semibold text-[var(--text-primary)]">
                              {seg.speaker}:{" "}
                            </span>
                          ) : null}
                          <span className="text-[var(--text-secondary)]">
                            {seg.text}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Right: Add Expected Finding & Existing Ground Truth */}
              <div className="space-y-3 lg:col-span-7">
                <div className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Add Expected Ground-Truth Finding ({activeMeeting.id})
                  </p>
                  <div className="grid items-end gap-2 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="eval-cat-select"
                        className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        Category
                      </label>
                      <select
                        id="eval-cat-select"
                        value={newCategory}
                        onChange={(e) =>
                          setNewCategory(e.target.value as ExtractedItemKind)
                        }
                        className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                      >
                        <option value="decision">Decision</option>
                        <option value="action">Action Item</option>
                        <option value="open_question">Open Question</option>
                        <option value="suggestion">Suggestion</option>
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="eval-owner-input"
                        className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        Expected Owner (optional)
                      </label>
                      <input
                        id="eval-owner-input"
                        type="text"
                        value={newOwner}
                        onChange={(e) => setNewOwner(e.target.value)}
                        placeholder="e.g. Neha"
                        className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="eval-deadline-input"
                        className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        Expected Deadline (optional)
                      </label>
                      <input
                        id="eval-deadline-input"
                        type="text"
                        value={newDeadline}
                        onChange={(e) => setNewDeadline(e.target.value)}
                        placeholder="e.g. Friday"
                        className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 text-xs text-[var(--text-primary)]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[200px]">
                      <label
                        htmlFor="eval-desc-input"
                        className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]"
                      >
                        Expected Description (select supporting line ID on left)
                      </label>
                      <input
                        id="eval-desc-input"
                        type="text"
                        value={newDescription}
                        onChange={(e) => setNewDescription(e.target.value)}
                        placeholder="Concise expected finding"
                        className="h-8 w-full rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-xs text-[var(--text-primary)]"
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleAddAnnotationRow}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Add Expected Finding</span>
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="font-semibold text-[var(--text-primary)]">
                    Annotated Ground Truth ({activeMeeting.groundTruth.length}{" "}
                    items)
                  </p>
                  {activeMeeting.groundTruth.length === 0 ? (
                    <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-3 text-[var(--text-muted)]">
                      No ground-truth items entered for {activeMeeting.id}. If
                      this transcript intentionally has zero findings (e.g.,
                      Meeting 4 greetings), check &ldquo;Human Annotated&rdquo;
                      above to mark it reviewed.
                    </p>
                  ) : (
                    activeMeeting.groundTruth.map((gt) => (
                      <div
                        key={gt.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant="neutral">{gt.kind}</Badge>
                            <span className="font-medium text-[var(--text-primary)]">
                              {gt.text}
                            </span>
                            <span className="font-mono-code text-[11px] text-[var(--accent-primary)]">
                              [{gt.expectedEvidenceLineIds.join(", ")}]
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                            Owner: {gt.owner ?? "null (Missing)"} · Deadline:{" "}
                            {gt.deadlineText ?? "null (Missing)"}
                          </p>
                        </div>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            handleDeleteAnnotationRow(activeMeeting.id, gt.id)
                          }
                          title="Delete annotation row"
                        >
                          <Trash2
                            className="h-3.5 w-3.5 text-[var(--status-danger)]"
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </Card>

      {/* Failed Runs Panel */}
      {effectiveSuite && effectiveSuite.failedRuns.length > 0 ? (
        <Card>
          <h2 className="mb-2 text-sm font-semibold text-[var(--status-danger)]">
            Failed Evaluation Runs ({effectiveSuite.failedRuns.length})
          </h2>
          <div className="space-y-2 text-xs">
            {effectiveSuite.failedRuns.map((f) => (
              <div
                key={f.meetingId}
                className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[var(--status-danger)]"
              >
                <strong>{f.title}:</strong> {f.error}
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      {/* Evaluation Pending Empty State vs Real Results */}
      {!effectiveSuite ? (
        <Card>
          <div className="flex flex-col items-center justify-center rounded-[var(--radius-md)] border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-6 py-10 text-center">
            <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-secondary)] text-[var(--accent-primary)]">
              <BarChart3 className="h-5 w-5" aria-hidden="true" />
            </span>
            <Badge variant="warning">Evaluation Pending</Badge>
            <h2 className="mt-3 text-base font-semibold text-[var(--text-primary)]">
              {annotatedMeetings.length === 0
                ? "Human annotations required before running evaluation"
                : "Ready to run genuine extraction benchmark"}
            </h2>
            <p className="mt-1.5 max-w-xl text-sm text-[var(--text-secondary)]">
              {annotatedMeetings.length === 0
                ? "Complete manual ground-truth annotations above (or upload human-annotations.csv) to unlock Precision, Recall, F1, and Owner/Deadline scoring."
                : `${annotatedMeetings.length} human-annotated meeting(s) ready. Click Run Evaluation to extract predictions, save unmodified AI outputs, and verify candidate matches.`}
            </p>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Category-Wise Comparison (Decisions, Actions, Owners, Deadlines,
                  Suggestions, Open Questions)
                </h2>
                <Badge variant="decision">Live Measured Scores</Badge>
              </div>
              <EvaluationMetricsChart
                scores={[
                  effectiveSuite.aggregateOverall,
                  ...effectiveSuite.aggregateByCategory,
                ]}
              />
            </Card>

            <Card className="lg:col-span-5">
              <div className="mb-3 border-b border-[var(--border-subtle)] pb-3">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  6-Category Breakdown &amp; Counts (TP / FP / FN)
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-strong)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="py-2 pr-2">Category</th>
                      <th className="py-2 pr-2">TP/FP/FN</th>
                      <th className="py-2 pr-2">Prec</th>
                      <th className="py-2 pr-2">Rec</th>
                      <th className="py-2">F1</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {effectiveSuite.aggregateByCategory.map((cat) => (
                      <tr key={cat.category}>
                        <td className="py-2 pr-2 font-medium text-[var(--text-primary)]">
                          {CATEGORY_DISPLAY[cat.category]}
                        </td>
                        <td className="font-mono-code py-2 pr-2 text-[var(--text-secondary)]">
                          {cat.tp}/{cat.fp}/{cat.fn}
                        </td>
                        <td className="font-mono-code py-2 pr-2 text-[var(--text-primary)]">
                          {formatScorePercent(cat.precision)}
                        </td>
                        <td className="font-mono-code py-2 pr-2 text-[var(--text-primary)]">
                          {formatScorePercent(cat.recall)}
                        </td>
                        <td className="font-mono-code py-2 text-[var(--text-primary)]">
                          {formatScorePercent(cat.f1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                Model: <span className="font-mono-code">{effectiveSuite.model}</span>{" "}
                · Prompt:{" "}
                <span className="font-mono-code">
                  {effectiveSuite.promptVersion}
                </span>
              </p>
            </Card>
          </div>

          {/* Per-Meeting Inspection + Human Candidate Match Verification */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Per-Meeting Candidate Match Verification &amp; Error Examples
            </h2>
            {effectiveSuite.results.map((bench) => {
              const open = expandedId === bench.benchmarkId;
              return (
                <Card key={bench.benchmarkId} padded={false}>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId(open ? null : bench.benchmarkId)
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--bg-canvas)] cursor-pointer"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        {bench.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {bench.segmentCount} segments · TP {bench.overall.tp} · FP{" "}
                        {bench.overall.fp} · FN {bench.overall.fn}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="decision">
                        P {formatScorePercent(bench.overall.precision)}
                      </Badge>
                      <Badge variant="pending">
                        R {formatScorePercent(bench.overall.recall)}
                      </Badge>
                      <Badge variant="neutral">
                        F1 {formatScorePercent(bench.overall.f1)}
                      </Badge>
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 text-[var(--text-muted)] transition-transform",
                          open ? "rotate-180" : "rotate-0",
                        )}
                      />
                    </div>
                  </button>

                  {open ? (
                    <div className="space-y-4 border-t border-[var(--border-subtle)] p-4 text-xs">
                      {/* Candidate Matches with Human Semantic Verification */}
                      <div>
                        <p className="mb-2 font-semibold text-[var(--accent-primary)]">
                          Matched Items — Verify Semantic Meaning ({bench.matched.length})
                        </p>
                        {bench.matched.length === 0 ? (
                          <p className="text-[var(--text-muted)]">
                            No matched items.
                          </p>
                        ) : (
                          <div className="space-y-2">
                            {bench.matched.map((m) => (
                              <div
                                key={m.matchId}
                                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant="neutral">{m.kind}</Badge>
                                    <Badge
                                      variant={
                                        m.verdict === "accepted"
                                          ? "decision"
                                          : "pending"
                                      }
                                    >
                                      {m.verdict === "accepted"
                                        ? "Human Verified"
                                        : "Candidate Match"}
                                    </Badge>
                                    <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                                      Similarity {Math.round(m.similarity * 100)}% ·
                                      Lines GT[{m.groundTruthEvidenceLineIds.join(",")}] ↔ Pred[
                                      {m.predictedEvidenceLineIds.join(",")}]
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <Button
                                      variant="soft"
                                      size="sm"
                                      onClick={() =>
                                        setMatchVerdicts((prev) => ({
                                          ...prev,
                                          [m.matchId]: "accepted",
                                        }))
                                      }
                                    >
                                      <Check className="h-3 w-3" />
                                      Accept Match
                                    </Button>
                                    <Button
                                      variant="danger"
                                      size="sm"
                                      onClick={() =>
                                        setMatchVerdicts((prev) => ({
                                          ...prev,
                                          [m.matchId]: "rejected",
                                        }))
                                      }
                                    >
                                      <X className="h-3 w-3" />
                                      Reject (FP+FN)
                                    </Button>
                                  </div>
                                </div>
                                <p className="mt-1 text-[var(--text-primary)]">
                                  <strong>GT:</strong> {m.groundTruthText}
                                </p>
                                <p className="text-[var(--text-secondary)]">
                                  <strong>Pred:</strong> {m.predictedText}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* False Positives */}
                      {bench.falsePositives.length > 0 ? (
                        <div>
                          <p className="mb-2 font-semibold text-[var(--status-warning)]">
                            Incorrect Prediction Examples (FP:{" "}
                            {bench.falsePositives.length})
                          </p>
                          <div className="space-y-1.5">
                            {bench.falsePositives.map((fp) => (
                              <div
                                key={fp.id}
                                className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/45 p-2.5"
                              >
                                <span className="font-mono-code font-semibold">
                                  [{fp.kind}]
                                </span>{" "}
                                {fp.text}{" "}
                                <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                                  [{fp.evidenceLineIds.join(", ")}]
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {/* False Negatives */}
                      {bench.falseNegatives.length > 0 ? (
                        <div>
                          <p className="mb-2 font-semibold text-[var(--status-danger)]">
                            Missed Finding Examples (FN:{" "}
                            {bench.falseNegatives.length})
                          </p>
                          <div className="space-y-1.5">
                            {bench.falseNegatives.map((fnItem) => (
                              <div
                                key={fnItem.id}
                                className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/45 p-2.5"
                              >
                                <span className="font-mono-code font-semibold">
                                  [{fnItem.kind}]
                                </span>{" "}
                                {fnItem.text}{" "}
                                <span className="font-mono-code text-[11px] text-[var(--text-muted)]">
                                  [{fnItem.expectedEvidenceLineIds.join(", ")}]
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
