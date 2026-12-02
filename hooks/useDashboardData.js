import { useQuery } from "@tanstack/react-query";
import { fetchDashboardApi } from "../lib/client-api.js";

/** Keeps the three API resources isolated by the selected service. */
export function useDashboardData(service, initialData) {
  const usage = useQuery({
    queryKey: ["usage", service],
    queryFn: () => fetchDashboardApi("/api/usage", service),
    initialData: service === "all" ? initialData.usage : undefined,
  });
  const summary = useQuery({
    queryKey: ["summary", service],
    queryFn: () => fetchDashboardApi("/api/summary", service),
    initialData: service === "all" ? initialData.summary : undefined,
  });
  const insights = useQuery({
    queryKey: ["insights", service],
    queryFn: () => fetchDashboardApi("/api/insights", service),
    initialData: service === "all" ? initialData.insights : undefined,
  });
  return { usage, summary, insights };
}
