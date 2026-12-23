import { MeetingReportSchema } from "@/lib/validation/meeting";
import type { MeetingReport } from "@/types/meeting";

const STORAGE_KEY = "meettrace_reports_v1";
const ACTIVE_REPORT_ID_KEY = "meettrace_active_report_id_v1";
const ACTIVE_SESSION_REPORT_KEY = "meettrace_active_session_report_v1";
const HISTORY_ENABLED_KEY = "meettrace_history_enabled_v1";

export interface DashboardMetrics {
  totalMeetings: number;
  extractedActions: number;
  missingOwners: number;
  pendingReviews: number;
}

export function isLocalHistoryEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(HISTORY_ENABLED_KEY);
    if (val === null) return true;
    return val === "true";
  } catch {
    return true;
  }
}

export function setLocalHistoryEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HISTORY_ENABLED_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage errors safely
  }
}

export function loadStoredReports(): MeetingReport[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsedJson: unknown = JSON.parse(raw);
    if (!Array.isArray(parsedJson)) return [];

    const validReports: MeetingReport[] = [];
    for (const entry of parsedJson) {
      const check = MeetingReportSchema.safeParse(entry);
      if (check.success) {
        validReports.push(check.data);
      }
    }
    return validReports;
  } catch {
    return [];
  }
}

export function saveActiveSessionReport(report: MeetingReport): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      ACTIVE_SESSION_REPORT_KEY,
      JSON.stringify(report),
    );
  } catch {
    // Ignore session storage errors safely
  }
}

export function saveAnalyzedReport(
  report: MeetingReport,
  options?: { forceHistory?: boolean },
): void {
  if (typeof window === "undefined") return;
  saveActiveSessionReport(report);

  const shouldSaveToHistory =
    options?.forceHistory === true || isLocalHistoryEnabled();
  if (!shouldSaveToHistory) return;

  try {
    const existing = loadStoredReports().filter((r) => r.id !== report.id);
    const updated = [report, ...existing];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.localStorage.setItem(ACTIVE_REPORT_ID_KEY, report.id);
  } catch {
    // Ignore storage quota errors safely
  }
}

export function deleteStoredReport(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const updated = loadStoredReports().filter((r) => r.id !== id);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));

    const activeId = window.localStorage.getItem(ACTIVE_REPORT_ID_KEY);
    if (activeId === id) {
      if (updated[0]) {
        window.localStorage.setItem(ACTIVE_REPORT_ID_KEY, updated[0].id);
      } else {
        window.localStorage.removeItem(ACTIVE_REPORT_ID_KEY);
      }
    }

    const sessionRaw = window.sessionStorage.getItem(ACTIVE_SESSION_REPORT_KEY);
    if (sessionRaw) {
      const parsed = MeetingReportSchema.safeParse(JSON.parse(sessionRaw));
      if (parsed.success && parsed.data.id === id) {
        window.sessionStorage.removeItem(ACTIVE_SESSION_REPORT_KEY);
      }
    }
  } catch {
    // Ignore storage errors safely
  }
}

export function getActiveStoredReport(
  requestedId?: string | null,
): MeetingReport | null {
  if (typeof window === "undefined") return null;
  const reports = loadStoredReports();

  if (requestedId) {
    const found = reports.find((r) => r.id === requestedId);
    if (found) return found;
  }

  // Check current tab sessionStorage (supports non-history temporary sessions)
  try {
    const sessionRaw = window.sessionStorage.getItem(ACTIVE_SESSION_REPORT_KEY);
    if (sessionRaw) {
      const parsed = MeetingReportSchema.safeParse(JSON.parse(sessionRaw));
      if (
        parsed.success &&
        (!requestedId || parsed.data.id === requestedId)
      ) {
        return parsed.data;
      }
    }
  } catch {
    // Ignore sessionStorage errors safely
  }

  if (reports.length === 0) return null;

  try {
    const activeId = window.localStorage.getItem(ACTIVE_REPORT_ID_KEY);
    if (activeId) {
      const found = reports.find((r) => r.id === activeId);
      if (found) return found;
    }
  } catch {
    // Ignore storage read errors safely
  }

  return reports[0] ?? null;
}

export function setActiveStoredReportId(id: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_REPORT_ID_KEY, id);
  } catch {
    // Ignore storage errors safely
  }
}

export function clearStoredReports(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    window.localStorage.removeItem(ACTIVE_REPORT_ID_KEY);
    window.sessionStorage.removeItem(ACTIVE_SESSION_REPORT_KEY);
  } catch {
    // Ignore storage errors safely
  }
}

export function computeDashboardMetrics(reports: MeetingReport[]): DashboardMetrics {
  let extractedActions = 0;
  let missingOwners = 0;
  let pendingReviews = 0;

  for (const report of reports) {
    extractedActions += report.actionItems.length;
    for (const item of report.actionItems) {
      if (item.missingOwner) missingOwners += 1;
      if (item.reviewStatus === "pending") pendingReviews += 1;
    }
    for (const d of report.decisions) {
      if (d.reviewStatus === "pending") pendingReviews += 1;
    }
    for (const u of report.unresolvedDiscussions) {
      if (u.reviewStatus === "pending") pendingReviews += 1;
    }
    for (const s of report.interpretationsAndSuggestions) {
      if (s.reviewStatus === "pending") pendingReviews += 1;
    }
  }

  return {
    totalMeetings: reports.length,
    extractedActions,
    missingOwners,
    pendingReviews,
  };
}
