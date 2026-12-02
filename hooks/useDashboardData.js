import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { fetchDashboardApi } from "../lib/client-api.js";

const endpoints = [
  ["usage", "/api/usage"],
  ["summary", "/api/summary"],
  ["insights", "/api/insights"],
];
const QUERY_CACHE_MS = 5 * 60 * 1000;

/** Empty responses are immediately stale and collected as soon as no component observes them. */
export function queryCacheOptions(response) {
  const hasRecords = (response?.meta?.totalRecords ?? 0) > 0;
  const cacheTime = hasRecords ? QUERY_CACHE_MS : 0;
  return { staleTime: cacheTime, gcTime: cacheTime };
}

function queryKey(type, filters) {
  return [type, filters.service, filters.startDate, filters.endDate];
}

function hasLiveFlag(record) {
  return record.demo_generated || record.demo_updated;
}

/** Merges the server's complete today slice into cached ranges without requesting the APIs again. */
export function applyLiveTodaySnapshot(queryClient, event) {
  if (!event?.todayByService || !event.date) return 0;
  let updated = 0;

  for (const query of queryClient.getQueryCache().getAll()) {
    const [type, service, startDate, endDate] = query.queryKey;
    if (!endpoints.some(([name]) => name === type) || startDate > event.date || endDate < event.date) continue;
    const snapshot = event.todayByService[service];
    const current = queryClient.getQueryData(query.queryKey);
    if (!snapshot || !current) continue;

    const usageSnapshot = snapshot.usage;
    const todayRows = usageSnapshot.data.today;
    const historicalRows = type === "usage"
      ? current.data.historical
      : queryClient.getQueryData(["usage", service, startDate, endDate])?.data.historical ?? [];
    const historicalDemoRows = historicalRows.filter(hasLiveFlag).length;
    const todayDemoRows = todayRows.filter(hasLiveFlag).length;
    const meta = {
      ...current.meta,
      generatedAt: event.updatedAt ?? usageSnapshot.meta.generatedAt,
      totalRecords: historicalRows.length + todayRows.length,
      liveDemoData: historicalDemoRows + todayDemoRows > 0,
      liveDemoRecords: historicalDemoRows + todayDemoRows,
    };

    if (type === "usage") {
      queryClient.setQueryData(query.queryKey, {
        ...current,
        meta,
        dataQuality: {
          ...current.dataQuality,
          missingValues: [...historicalRows, ...todayRows].filter((record) => record.p95_ms == null).length,
        },
        data: { ...current.data, today: todayRows },
      });
    } else {
      queryClient.setQueryData(query.queryKey, {
        ...current,
        meta,
        data: { ...current.data, today: snapshot[type].data.today },
      });
    }
    updated += 1;
  }
  return updated;
}

/** Keeps each combined API response isolated by service and selected date range. */
export function useDashboardData(filters, initialData) {
  const queryClient = useQueryClient();
  const matchesInitialRange = filters.service === initialData.usage.meta.service &&
    filters.startDate === initialData.usage.meta.selectedRange.startDate &&
    filters.endDate === initialData.usage.meta.selectedRange.endDate;
  const cachedResponse = (type, initialResponse) =>
    queryClient.getQueryData(queryKey(type, filters)) ?? initialResponse;
  const usage = useQuery({
    queryKey: queryKey("usage", filters),
    queryFn: () => fetchDashboardApi("/api/usage", filters),
    initialData: matchesInitialRange ? initialData.usage : undefined,
    ...queryCacheOptions(cachedResponse("usage", matchesInitialRange ? initialData.usage : undefined)),
  });
  const summary = useQuery({
    queryKey: queryKey("summary", filters),
    queryFn: () => fetchDashboardApi("/api/summary", filters),
    initialData: matchesInitialRange ? initialData.summary : undefined,
    ...queryCacheOptions(cachedResponse("summary", matchesInitialRange ? initialData.summary : undefined)),
  });
  const insights = useQuery({
    queryKey: queryKey("insights", filters),
    queryFn: () => fetchDashboardApi("/api/insights", filters),
    initialData: matchesInitialRange ? initialData.insights : undefined,
    ...queryCacheOptions(cachedResponse("insights", matchesInitialRange ? initialData.insights : undefined)),
  });

  const invalidateForDate = useCallback((changedDate) => queryClient.invalidateQueries({
    predicate: ({ queryKey: key }) =>
      endpoints.some(([type]) => type === key[0]) &&
      typeof key[2] === "string" && typeof key[3] === "string" &&
      key[2] <= changedDate && changedDate <= key[3],
    refetchType: "none",
  }), [queryClient]);

  const applyLiveSnapshot = useCallback((event) => applyLiveTodaySnapshot(queryClient, event), [queryClient]);

  const refreshAll = useCallback(async (bypassBackendCache = true) => {
    const refreshed = await Promise.all(endpoints.map(([type, endpoint]) => queryClient.fetchQuery({
      queryKey: queryKey(type, filters),
      queryFn: () => fetchDashboardApi(endpoint, filters, bypassBackendCache),
      staleTime: 0,
    })));
    return Object.fromEntries(endpoints.map(([type], index) => [type, refreshed[index]]));
  }, [filters, queryClient]);

  return { usage, summary, insights, refreshAll, invalidateForDate, applyLiveSnapshot };
}
