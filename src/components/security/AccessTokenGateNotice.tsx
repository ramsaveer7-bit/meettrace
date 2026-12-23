"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, KeyRound, Lock, ShieldAlert, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useHealthStatus } from "@/hooks/useHealthStatus";
import {
  ACCESS_TOKEN_CHANGED_EVENT,
  clearRuntimeAccessToken,
  getRuntimeAccessToken,
  setRuntimeAccessToken,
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
  const [savedToken, setSavedToken] = useState("");
  const [draftToken, setDraftToken] = useState("");

  useEffect(() => {
    function syncFromStorage() {
      setSavedToken(getRuntimeAccessToken());
    }
    syncFromStorage();
    window.addEventListener(ACCESS_TOKEN_CHANGED_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener(ACCESS_TOKEN_CHANGED_EVENT, syncFromStorage);
    };
  }, []);

  if (loading || !data) {
    return null;
  }

  const {
    accessProtectionActive,
    accessTokenConfigured,
    hostedDeployment,
    publicAiDemoAllowed,
  } = data.checks;

  // Local development without MEETTRACE_ACCESS_TOKEN needs no token bar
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
              Hosted AI endpoints require server configuration
            </p>
            <p className="leading-relaxed">
              This hosted deployment protects Gemini API quota because{" "}
              <span className="font-mono-code font-medium">
                MEETTRACE_ACCESS_TOKEN
              </span>{" "}
              is not yet configured on the server. Set{" "}
              <span className="font-mono-code font-medium">
                MEETTRACE_ACCESS_TOKEN
              </span>{" "}
              in Vercel or Render Environment Variables and redeploy, or open the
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
    lastAuthErrorCode === "ACCESS_TOKEN_REQUIRED" ||
    lastAuthErrorCode === "INVALID_ACCESS_TOKEN";
  const isUnlocked = savedToken.length > 0 && lastAuthErrorCode !== "INVALID_ACCESS_TOKEN";

  function handleSaveToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftToken.trim()) return;
    setRuntimeAccessToken(draftToken);
    setDraftToken("");
  }

  function handleClearToken() {
    clearRuntimeAccessToken();
    setDraftToken("");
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
          {isUnlocked ? (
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
          <span className="font-semibold">Hosted AI Access Token</span>
          <Badge variant={isUnlocked ? "decision" : "warning"}>
            {isUnlocked ? "Unlocked for Browser Session" : "Token Required"}
          </Badge>
        </div>

        {savedToken.length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleClearToken}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear Token</span>
          </Button>
        ) : null}
      </div>

      {!compact ? (
        <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
          Enter the server{" "}
          <span className="font-mono-code">MEETTRACE_ACCESS_TOKEN</span> to
          authorize Audio Transcription and Meeting Analysis for this browser
          tab only. Kept in browser{" "}
          <span className="font-mono-code">sessionStorage</span> and never
          bundled into frontend code.
        </p>
      ) : null}

      <form
        onSubmit={handleSaveToken}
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
            value={draftToken}
            onChange={(e) => setDraftToken(e.target.value)}
            placeholder={
              savedToken.length > 0
                ? "Enter new token to replace active session token…"
                : "Paste server MEETTRACE_ACCESS_TOKEN…"
            }
            aria-label="Server access token"
            className="h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--bg-surface)] pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={!draftToken.trim()}
        >
          {savedToken.length > 0 ? "Update Token" : "Unlock AI Session"}
        </Button>
      </form>
    </div>
  );
}
