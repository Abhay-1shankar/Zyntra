"use client";

import * as React from "react";
import { API_BASE_URL } from "@/lib/api";

export interface BackendHealthState {
  apiStatus: "checking" | "online" | "degraded" | "offline";
  dbStatus: "checking" | "connected" | "mock" | "degraded" | "offline";
  dbDetail: string;
}

const POLL_INTERVAL_MS = 15_000;

export function useBackendHealth(): BackendHealthState {
  const [health, setHealth] = React.useState<BackendHealthState>({
    apiStatus: "checking",
    dbStatus: "checking",
    dbDetail: "Checking database...",
  });

  React.useEffect(() => {
    let mounted = true;

    async function checkHealth() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/v1/health`, {
          cache: "no-store",
        });
        if (!res.ok) {
          if (mounted) {
            setHealth({
              apiStatus: "degraded",
              dbStatus: "offline",
              dbDetail: `HTTP ${res.status}`,
            });
          }
          return;
        }

        const data = await res.json();
        const rawApiStatus = data?.status === "online" ? "online" : "degraded";
        const rawDbStatus = data?.database?.status;
        const dbStatus: BackendHealthState["dbStatus"] =
          rawDbStatus === "connected" || rawDbStatus === "mock" || rawDbStatus === "degraded"
            ? rawDbStatus
            : "offline";

        if (mounted) {
          setHealth({
            apiStatus: rawApiStatus,
            dbStatus,
            dbDetail: String(data?.database?.detail ?? ""),
          });
        }
      } catch {
        if (mounted) {
          setHealth({
            apiStatus: "offline",
            dbStatus: "offline",
            dbDetail: "API unreachable",
          });
        }
      }
    }

    void checkHealth();
    const timer = setInterval(() => {
      void checkHealth();
    }, POLL_INTERVAL_MS);

    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  return health;
}
