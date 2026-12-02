import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { fetchDashboardApi } from "../lib/client-api.js";

const endpoints = [
  ["usage", "/api/usage"],
  ["summary", "/api/summary"],
  ["insights", "/api/insights"],
];

function queryKey(type, filters) {
  return [type, filters.service, filters.startDate, filters.endDate];
}

/** Keeps each API response isolated by service and selected date range. */
export function useDashboardData(filters, initialData) {
  const queryClient = useQueryClient();
  const matchesInitialRange = filters.service === "all" &&
    filters.startDate === initialData.usage.meta.selectedRange.startDate &&
    filters.endDate === initialData.usage.meta.selectedRange.endDate;
  const usage = useQuery({
    queryKey: queryKey("usage", filters),
    queryFn: () => fetchDashboardApi("/api/usage", filters),
    initialData: matchesInitialRange ? initialData.usage : undefined,
  });
  const summary = useQuery({
    queryKey: queryKey("summary", filters),
    queryFn: () => fetchDashboardApi("/api/summary", filters),
    initialData: matchesInitialRange ? initialData.summary : undefined,
  });
  const insights = useQuery({
    queryKey: queryKey("insights", filters),
    queryFn: () => fetchDashboardApi("/api/insights", filters),
    initialData: matchesInitialRange ? initialData.insights : undefined,
  });

  const refreshAll = useCallback(async (bypassBackendCache = true) => {
    const refreshed = await Promise.all(endpoints.map(([type, endpoint]) => queryClient.fetchQuery({
      queryKey: queryKey(type, filters),
      queryFn: () => fetchDashboardApi(endpoint, filters, bypassBackendCache),
      staleTime: 0,
    })));
    return Object.fromEntries(endpoints.map(([type], index) => [type, refreshed[index]]));
  }, [filters, queryClient]);

  return { usage, summary, insights, refreshAll };
}
