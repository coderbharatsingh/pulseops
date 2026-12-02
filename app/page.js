import { Dashboard } from "../components/Dashboard.jsx";
import { GET as getUsage } from "./api/usage/route.js";
import { GET as getSummary } from "./api/summary/route.js";
import { GET as getInsights } from "./api/insights/route.js";
import { dashboardFiltersFromParams } from "../lib/dashboard-filters.js";
import { ensureSourceMonitorStarted } from "../lib/source-monitor.js";
import { cleanedUsage } from "../lib/usage.js";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function HomePage({ searchParams = {} }) {
  const params = await searchParams;
  await ensureSourceMonitorStarted();
  const initialFilters = dashboardFiltersFromParams(params, cleanedUsage.dateRange);
  const filters = new URLSearchParams({
    service: initialFilters.service,
    startDate: initialFilters.range.startDate,
    endDate: initialFilters.range.endDate,
  });
  const apiRequest = (endpoint) => new Request(`http://pulseops.local/api/${endpoint}?${filters}`);
  const responses = await Promise.all([
    getUsage(apiRequest("usage")),
    getSummary(apiRequest("summary")),
    getInsights(apiRequest("insights")),
  ]);
  const [usage, summary, insights] = await Promise.all(responses.map((response) => response.json()));
  if (responses.some((response) => !response.ok)) {
    const message = [usage, summary, insights].find((body) => body.error)?.error.message ?? "Please try again.";
    return <main className="page-shell"><div className="content"><section className="error-banner" role="alert"><div><h1>Dashboard unavailable</h1><p>{message}</p><Link href="/">Retry</Link></div></section></div></main>;
  }
  const initialData = {
    usage,
    summary,
    insights,
  };
  return <Dashboard initialData={initialData} initialFilters={initialFilters} />;
}
