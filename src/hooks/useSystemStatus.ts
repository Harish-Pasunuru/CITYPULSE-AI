"use client";

import { useCallback, useEffect, useState } from "react";

export interface SystemStatus {
  generatedAt: string;
  geographic: { provider: string; serviceConfigured: boolean };
  ai: { state: string; configured: boolean; model: string; message: string };
  database: { configured: boolean; status: string; error?: string };
  roadGuard: { storageConfigured: boolean; submissionConfigured: boolean; moderationConfigured: boolean };
}

export function useSystemStatus() {
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const response = await fetch("/api/status", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      setStatus((await response.json()) as SystemStatus);
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Status unavailable");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refresh);
  }, [refresh]);

  return { status, loading, error, refresh };
}
