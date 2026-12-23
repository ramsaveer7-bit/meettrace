"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clearStoredReports,
  computeDashboardMetrics,
  deleteStoredReport,
  isLocalHistoryEnabled,
  loadStoredReports,
  setLocalHistoryEnabled,
  type DashboardMetrics,
} from "@/lib/storage/sessionState";
import type { MeetingReport } from "@/types/meeting";

export interface MeetingsState {
  loaded: boolean;
  reports: MeetingReport[];
  metrics: DashboardMetrics;
  historyEnabled: boolean;
  setHistoryEnabled: (enabled: boolean) => void;
  deleteReport: (id: string) => void;
  clearAll: () => void;
  refresh: () => void;
}

export function useMeetingsState(): MeetingsState {
  const [reports, setReports] = useState<MeetingReport[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [historyEnabled, setHistoryEnabledState] = useState(true);

  const refresh = useCallback(() => {
    setReports(loadStoredReports());
    setHistoryEnabledState(isLocalHistoryEnabled());
    setLoaded(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      refresh();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const setHistoryEnabled = useCallback((enabled: boolean) => {
    setLocalHistoryEnabled(enabled);
    setHistoryEnabledState(enabled);
  }, []);

  const deleteReport = useCallback((id: string) => {
    deleteStoredReport(id);
    setReports(loadStoredReports());
  }, []);

  const clearAll = useCallback(() => {
    clearStoredReports();
    setReports([]);
  }, []);

  const metrics = useMemo(() => computeDashboardMetrics(reports), [reports]);

  return {
    loaded,
    reports,
    metrics,
    historyEnabled,
    setHistoryEnabled,
    deleteReport,
    clearAll,
    refresh,
  };
}
