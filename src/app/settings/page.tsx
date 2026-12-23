"use client";

import { useState } from "react";
import { ShieldCheck, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { AccessTokenGateNotice } from "@/components/security/AccessTokenGateNotice";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { useHealthStatus } from "@/hooks/useHealthStatus";
import { useMeetingsState } from "@/hooks/useMeetingsState";

export default function SettingsPage() {
  const { loading, data, error } = useHealthStatus();
  const { reports, historyEnabled, setHistoryEnabled, clearAll } =
    useMeetingsState();
  const [clearedNotice, setClearedNotice] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  function handleConfirmClearStorage() {
    clearAll();
    setConfirmClearOpen(false);
    setClearedNotice(true);
    window.setTimeout(() => setClearedNotice(false), 3000);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings & Runtime Status"
        description="Inspect server-side environment readiness, local session storage preferences, and accessibility behavior."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <div className="mb-4 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--accent-primary)]" />
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Server Environment (/api/health)
              </h2>
            </div>
            <Badge variant="neutral">Secrets Never Exposed</Badge>
          </div>

          {loading ? (
            <p className="text-xs text-[var(--text-muted)]">
              Checking runtime configuration…
            </p>
          ) : error || !data ? (
            <Badge variant="danger">
              {error ?? "Unable to reach /api/health"}
            </Badge>
          ) : (
            <dl className="space-y-3 text-xs">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--text-secondary)]">Runtime Environment</dt>
                <dd className="font-mono-code font-medium text-[var(--text-primary)]">
                  {data.checks.hostedDeployment ? "Hosted (Node.js)" : `Local (${data.runtime})`}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--text-secondary)]">AI Service Status</dt>
                <dd>
                  <Badge
                    variant={
                      data.checks.aiServiceAvailable ? "decision" : "warning"
                    }
                  >
                    {data.checks.aiServiceAvailable
                      ? "AI service available"
                      : data.checks.statusSummary === "presenter_required"
                        ? "Presenter access required"
                        : "AI service temporarily unavailable"}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--text-secondary)]">
                  Recording Transcription
                </dt>
                <dd>
                  <Badge
                    variant={
                      data.checks.audioProcessingAvailable ? "decision" : "warning"
                    }
                  >
                    {data.checks.audioProcessingAvailable
                      ? "Audio processing ready"
                      : "Recording processing unavailable"}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--text-secondary)]">
                  Server Gemini Credential
                </dt>
                <dd>
                  <Badge
                    variant={
                      data.checks.geminiApiKeyConfigured ? "decision" : "warning"
                    }
                  >
                    {data.checks.geminiApiKeyConfigured
                      ? "Configured on server"
                      : data.checks.hostedDeployment
                        ? "Unavailable on server"
                        : "Not configured locally"}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--text-secondary)]">Gemini Model</dt>
                <dd>
                  <Badge
                    variant={
                      data.checks.geminiModelConfigured ? "decision" : "neutral"
                    }
                  >
                    {data.checks.geminiModelConfigured
                      ? "Custom Model Set"
                      : "Default (gemini-3.5-flash-lite)"}
                  </Badge>
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--text-secondary)]">
                  Presenter Protection
                </dt>
                <dd>
                  <Badge
                    variant={
                      data.checks.presenterSessionAuthenticated
                        ? "decision"
                        : data.checks.accessTokenConfigured
                          ? "warning"
                          : data.checks.accessProtectionActive
                            ? "warning"
                            : "neutral"
                    }
                  >
                    {data.checks.presenterSessionAuthenticated
                      ? "Presenter Session Active"
                      : data.checks.accessTokenConfigured
                        ? "Presenter Access Required"
                        : data.checks.accessProtectionActive
                          ? "Quota Protected (Server Token Unset)"
                          : "Local Open Mode"}
                  </Badge>
                </dd>
              </div>
              {data.limits ? (
                <div className="flex items-center justify-between pt-1">
                  <dt className="text-[var(--text-secondary)]">
                    Active Safeguard Limits
                  </dt>
                  <dd className="text-right font-mono-code text-[11px] text-[var(--text-secondary)]">
                    {data.limits.maxTranscriptChars.toLocaleString()} chars ·{" "}
                    {data.limits.maxTranscriptLines} lines ·{" "}
                    {Math.round(data.limits.maxAudioFileBytes / (1024 * 1024))} MB audio
                  </dd>
                </div>
              ) : null}
            </dl>
          )}
          <div className="mt-4">
            <AccessTokenGateNotice compact />
          </div>
        </Card>

        <Card>
          <div className="mb-4 border-b border-[var(--border-subtle)] pb-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Local Workspace Storage &amp; Motion
            </h2>
          </div>

          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div className="max-w-sm">
                <p className="font-medium text-[var(--text-primary)]">
                  Save Meeting History in Browser
                </p>
                <p className="mt-0.5 text-[var(--text-muted)]">
                  Stored only in your browser&apos;s local storage. Meeting
                  history is never automatically uploaded to external databases.
                </p>
              </div>
              <label className="flex cursor-pointer items-center gap-2 font-medium text-[var(--text-primary)]">
                <input
                  type="checkbox"
                  checked={historyEnabled}
                  onChange={(e) => setHistoryEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent-primary)]"
                />
                <span>{historyEnabled ? "Enabled" : "Disabled"}</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <div>
                <p className="font-medium text-[var(--text-primary)]">
                  Stored Reports in Browser
                </p>
                <p className="mt-0.5 text-[var(--text-muted)]">
                  {reports.length} report{reports.length === 1 ? "" : "s"}{" "}
                  currently saved locally
                </p>
              </div>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmClearOpen(true)}
                disabled={reports.length === 0}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear Local Data</span>
              </Button>
            </div>

            {clearedNotice ? (
              <p className="font-medium text-[var(--accent-primary)]">
                Local workspace reports cleared.
              </p>
            ) : null}

            <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
              <p className="font-medium text-[var(--text-primary)]">
                Reduced Motion Support
              </p>
              <p className="mt-0.5 text-[var(--text-secondary)]">
                Framer Motion is configured with{" "}
                <span className="font-mono-code">
                  reducedMotion=&quot;user&quot;
                </span>{" "}
                to honor your operating system&apos;s{" "}
                <span className="font-mono-code">prefers-reduced-motion</span>{" "}
                preference automatically.
              </p>
            </div>
          </div>
        </Card>
      </div>

      <Modal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear Local Workspace Data"
        description="Permanently removes saved sessions from browser storage."
      >
        <div className="space-y-4 text-xs">
          <p className="text-[var(--text-secondary)]">
            This will remove all {reports.length} locally saved meeting report
            {reports.length === 1 ? "" : "s"}. Export JSON backups first if
            needed.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmClearOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={handleConfirmClearStorage}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Local Data</span>
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
