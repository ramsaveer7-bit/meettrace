"use client";

import { useCallback, useEffect, useState } from "react";
import { apiUrl } from "@/lib/config/apiBase";
import {
  ACCESS_TOKEN_CHANGED_EVENT,
  buildAiRequestHeaders,
} from "@/lib/security/clientAccessToken";
import type { HealthResponse } from "@/types/meeting";

interface HealthState {
  loading: boolean;
  data: HealthResponse | null;
  error: string | null;
  refresh: () => void;
}

export function useHealthStatus(): HealthState {
  const [refreshTick, setRefreshTick] = useState(0);
  const [state, setState] = useState<{
    loading: boolean;
    data: HealthResponse | null;
    error: string | null;
  }>({
    loading: true,
    data: null,
    error: null,
  });

  const refresh = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    function onAuthChanged() {
      setRefreshTick((t) => t + 1);
    }
    window.addEventListener(ACCESS_TOKEN_CHANGED_EVENT, onAuthChanged);
    return () => {
      window.removeEventListener(ACCESS_TOKEN_CHANGED_EVENT, onAuthChanged);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const res = await fetch(apiUrl("/api/health"), {
          cache: "no-store",
          credentials: "include",
          headers: buildAiRequestHeaders(),
        });
        if (!res.ok) {
          throw new Error(`Health check returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as HealthResponse;
        if (active) {
          setState({ loading: false, data: json, error: null });
        }
      } catch (err) {
        if (active) {
          setState({
            loading: false,
            data: null,
            error:
              err instanceof Error ? err.message : "Failed to reach /api/health",
          });
        }
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [refreshTick]);

  return { ...state, refresh };
}
