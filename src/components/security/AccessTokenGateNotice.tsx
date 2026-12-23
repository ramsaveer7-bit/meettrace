"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useHealthStatus } from "@/hooks/useHealthStatus";
import {
  authenticatePresenterSession,
  logoutPresenterSession,
} from "@/lib/security/clientAccessToken";

interface AccessTokenGateNoticeProps {
  compact?: boolean;
  lastAuthErrorCode?: string | null;
}

export function AccessTokenGateNotice({
  compact = false,
  lastAuthErrorCode = null,
}: AccessTokenGateNoticeProps) {
  const { loading, data } = useHealthStatus();
  const [draftCode, setDraftCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  if (loading || !data) {
    return null;
  }

  const {
    geminiApiKeyConfigured,
    accessProtectionActive,
    accessTokenConfigured,
    hostedDeployment,
    publicAiDemoAllowed,
    presenterSessionAuthenticated,
  } = data.checks;

  if (hostedDeployment && !geminiApiKeyConfigured) {
    return (
      <div
        role="status"
        className="rounded-[var(--radius-md)] border border-[#E7C682] bg-[#FEF8EC] p-3.5 text-xs text-[#6B4A0E]"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1.5">
            <p className="font-semibold">
              AI service temporarily unavailable
            </p>
            <p className="leading-relaxed">
              Live meeting analysis and recording transcription are currently
              unavailable on this server because the server AI credential is
              not configured. Transcript upload, editing, and the{" "}
              <Link
                href="/meetings"
                className="font-semibold underline underline-offset-2"
              >
                pre-analyzed Demo Backup
              </Link>{" "}
              remain available.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Local development without MEETTRACE_ACCESS_TOKEN needs no presenter gate
  if (!accessProtectionActive && !accessTokenConfigured) {
    return null;
  }

  if (hostedDeployment && !accessTokenConfigured && !publicAiDemoAllowed) {
    return (
      <div
        role="status"
        className="rounded-[var(--radius-md)] border border-[#E7C682] bg-[#FEF8EC] p-3.5 text-xs text-[#6B4A0E]"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1.5">
            <p className="font-semibold">
              AI service temporarily unavailable (Presenter access unconfigured)
            </p>
            <p className="leading-relaxed">
              Hosted AI endpoints require server configuration before live
              analysis can run. Site administrators should configure{" "}
              <span className="font-mono-code font-medium">
                MEETTRACE_ACCESS_TOKEN
              </span>{" "}
              in deployment settings (see <span className="font-mono-code">DEPLOYMENT.md</span>). Meanwhile, you can open the
              pre-analyzed Demo Backup in{" "}
              <Link
                href="/meetings"
                className="font-semibold underline underline-offset-2"
              >
                Meeting History
              </Link>
              .
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!accessTokenConfigured) {
    return null;
  }

  const hasAuthFailure =
    Boolean(authError) ||
    lastAuthErrorCode === "ACCESS_TOKEN_REQUIRED" ||
    lastAuthErrorCode === "INVALID_ACCESS_TOKEN";
  const isAuthenticated = Boolean(presenterSessionAuthenticated);

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftCode.trim() || submitting) return;
    setSubmitting(true);
    setAuthError(null);

    const res = await authenticatePresenterSession(draftCode.trim());
    setSubmitting(false);

    if (!res.ok) {
      setAuthError(res.error);
      return;
    }

    setDraftCode("");
  }

  async function handleSignOut() {
    setSubmitting(true);
    setAuthError(null);
    await logoutPresenterSession();
    setSubmitting(false);
  }

  return (
    <div
      className={
        hasAuthFailure
          ? "rounded-[var(--radius-md)] border border-[#E8C1BE] bg-[#FBF2F2] p-3.5 text-xs text-[var(--text-primary)]"
          : "rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs text-[var(--text-primary)]"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isAuthenticated ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[var(--accent-primary)]"
              aria-hidden="true"
            />
          ) : (
            <Lock
              className="h-4 w-4 shrink-0 text-[var(--status-warning)]"
              aria-hidden="true"
            />
          )}
          <span className="font-semibold">
            {isAuthenticated ? "AI service available" : "Presenter access required"}
          </span>
          <Badge variant={isAuthenticated ? "decision" : "warning"}>
            {isAuthenticated ? "Authenticated Session" : "Locked"}
          </Badge>
        </div>

        {isAuthenticated ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() => void handleSignOut()}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lock Session</span>
          </Button>
        ) : null}
      </div>

      {!compact ? (
        <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
          {isAuthenticated
            ? "Your browser has an active server-verified HttpOnly presenter session for Audio Transcription, Meeting Analysis, and Evaluation."
            : "Enter the presenter access code provided by the deployment administrator to unlock Audio Transcription and Meeting Analysis without configuring server files."}
        </p>
      ) : null}

      {authError ? (
        <p role="alert" className="mt-2 font-medium text-[var(--status-danger)]">
          {authError}
        </p>
      ) : null}

      {!isAuthenticated ? (
        <form
          onSubmit={(e) => void handleUnlock(e)}
          className="mt-2.5 flex flex-wrap items-center gap-2"
        >
          <div className="relative min-w-[210px] flex-1">
            <KeyRound
              className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="password"
              autoComplete="off"
              disabled={submitting}
              value={draftCode}
              onChange={(e) => {
                setDraftCode(e.target.value);
                if (authError) setAuthError(null);
              }}
              placeholder="Enter presenter access code…"
              aria-label="Presenter access code"
              className="h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:opacity-60"
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={!draftCode.trim() || submitting}
          >
            {submitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Verifying…</span>
              </>
            ) : (
              <span>Unlock Presenter Access</span>
            )}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
