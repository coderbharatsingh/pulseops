"use client";

import { Activity, CircleDollarSign, Gauge, RefreshCw, TriangleAlert, Wifi, WifiOff } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { useDashboardData } from "../hooks/useDashboardData.js";
import { useLiveUpdates } from "../hooks/useLiveUpdates.js";
import { DateRangeFilter } from "./DateRangeFilter.jsx";
import { MetricCard } from "./MetricCard.jsx";
import { ServiceUsageTable } from "./ServiceUsageTable.jsx";
import { DataQualityPanel } from "./DataQualityPanel.jsx";
import { DashboardSkeleton } from "./DashboardSkeleton.jsx";
import { AnalyticsCharts } from "./AnalyticsCharts.jsx";
import { OperationalInsights } from "./OperationalInsights.jsx";
import { quickRange } from "../lib/date-range.js";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const timestamp = new Intl.DateTimeFormat("en-IN", {
  year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Kolkata",
});

function combinePeriods(periods, fields) {
  return Object.fromEntries(fields.map((field) => [field, [...(periods.today?.[field] ?? []), ...(periods.historical?.[field] ?? [])]]));
}

function combineSummary(periods) {
  const today = periods.today;
  const historical = periods.historical;
  const totalRequests = today.totalRequests + historical.totalRequests;
  const totalErrors = today.totalErrors + historical.totalErrors;
  return {
    totalRequests,
    totalErrors,
    errorRate: totalRequests ? totalErrors / totalRequests * 100 : 0,
    totalCost: today.totalCost + historical.totalCost,
  };
}

function LiveStatus({ status, enabled, onToggle, onReconnect }) {
  const labels = { connected: "Connected", connecting: "Connecting", reconnecting: "Reconnecting", disconnected: "Disconnected", disabled: "Live updates off" };
  const Icon = status === "connected" ? Wifi : WifiOff;
  return <div className="live-controls">
    <span className={`live-status ${status}`}><Icon size={14} />{labels[status] ?? "Disconnected"}</span>
    <label className="live-toggle"><input type="checkbox" checked={enabled} onChange={onToggle} /><span>Live updates</span></label>
    {enabled && status === "disconnected" && <button className="reconnect-button" type="button" onClick={onReconnect}>Reconnect</button>}
  </div>;
}

export function Dashboard({ initialData }) {
  const coverage = initialData.usage.meta.dateRange;
  const [service, setService] = useState("all");
  const [range, setRange] = useState(() => quickRange("30", coverage));
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const filters = useMemo(() => ({ service, startDate: range.startDate, endDate: range.endDate }), [service, range.startDate, range.endDate]);
  const { usage, summary, insights, refreshAll } = useDashboardData(filters, initialData);
  const records = useMemo(() => usage.data ? [...usage.data.data.today, ...usage.data.data.historical] : [], [usage.data]);
  const { status, analytics, analyticsError, reconnect } = useLiveUpdates({
    enabled: liveEnabled,
    records,
    filters,
    onDataUpdated: async (event) => {
      if (event.date < filters.startDate || event.date > filters.endDate) return;
      try {
        const result = await refreshAll(true);
        return result;
      } catch { /* The query error state remains visible when the refreshed request fails. */ }
    },
    onDayRolledOver: async () => {
      try {
        const result = await refreshAll(false);
        return result;
      } catch { /* The query error state remains visible when the rollover request fails. */ }
    },
  });

  const queries = [usage, summary, insights];
  const apiError = queries.find((query) => query.isError)?.error;
  const isLoading = queries.some((query) => query.isLoading);
  const totals = summary.data ? combineSummary(summary.data.data) : null;
  const qualityWarnings = insights.data
    ? [...insights.data.data.today.dataQualityWarnings, ...insights.data.data.historical.dataQualityWarnings]
    : [];
  const findings = useMemo(() => insights.data
    ? combinePeriods(insights.data.data, ["degradingServices", "errorSpikes", "costAnomalies"])
    : { degradingServices: [], errorSpikes: [], costAnomalies: [] }, [insights.data]);
  const combinedFindings = analytics?.insights ?? findings;

  const refresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const result = await refreshAll(true);
      return result;
    } catch {
      // The query error state reports any failed request.
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, refreshAll]);

  const dateRangeLabel = `${range.startDate} – ${range.endDate}`;
  const sourceRangeLabel = `${coverage.min} – ${coverage.max}`;

  return (
    <main className="page-shell">
      <nav className="navbar" aria-label="Main navigation">
        <a href="#dashboard" className="brand"><span className="brand-mark"><Activity size={17} /></span>PulseOps</a>
        <a href="#dashboard" className="nav-link">Dashboard</a>
      </nav>

      <div className="content" id="dashboard">
        <header className="dashboard-header">
          <div>
            <p className="eyebrow">OVERVIEW <span className="eyebrow-dot" /></p>
            <h1>Service Operations</h1>
            <p className="subtitle">Usage, reliability, and spend across your services.</p>
          </div>
          <div className="header-actions">
            <div className="updated-at"><span>Last updated</span><time dateTime={usage.data?.meta.generatedAt}>{timestamp.format(new Date(usage.data?.meta.generatedAt ?? initialData.usage.meta.generatedAt))} IST</time></div>
            <button className="refresh-button" type="button" onClick={refresh} disabled={isRefreshing}>
              <RefreshCw size={15} className={isRefreshing ? "spin" : ""} />{isRefreshing ? "Refreshing" : "Refresh"}
            </button>
          </div>
        </header>

        <section className="filter-panel" aria-label="Dashboard filters">
          <label className="service-control">
            <span>Service</span>
            <select value={service} onChange={(event) => setService(event.target.value)} aria-label="Filter by service">
              <option value="all">All services</option>
              {(usage.data?.meta.services ?? initialData.usage.meta.services).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <DateRangeFilter coverage={coverage} range={range} onChange={setRange} />
          <div className="filter-note">
            Snapshot coverage: {sourceRangeLabel}
            {usage.data?.meta.liveDemoData && <span className="demo-data-note"> · Today includes simulated live activity</span>}
          </div>
          <LiveStatus
            status={status}
            enabled={liveEnabled}
            onToggle={(event) => setLiveEnabled(event.target.checked)}
            onReconnect={reconnect}
          />
        </section>

        {apiError && <div className="error-banner" role="alert"><TriangleAlert size={18} />{apiError.message}</div>}
        {analyticsError && <div className="error-banner" role="alert"><TriangleAlert size={18} />Analytics could not be calculated: {analyticsError}</div>}
        {isLoading && <DashboardSkeleton />}
        {!apiError && !isLoading && totals && usage.data && <>
          <section className="metrics-grid" aria-label="Key metrics">
            <MetricCard label="Total requests" value={number.format(totals.totalRequests)} helper="Across selected services and dates" icon={Activity} tone="blue" />
            <MetricCard label="Overall error rate" value={`${totals.errorRate.toFixed(2)}%`} helper={`${number.format(totals.totalErrors)} errors · weighted by requests`} icon={Gauge} tone="amber" />
            <MetricCard label="Total cost" value={currency.format(totals.totalCost)} helper="USD · selected date range" icon={CircleDollarSign} tone="green" />
          </section>

          <OperationalInsights findings={combinedFindings} warnings={qualityWarnings} />
          <AnalyticsCharts analytics={analytics} selectedService={service} isLoading={!analytics && records.length > 0} />
          <ServiceUsageTable records={records} isFetching={queries.some((query) => query.isFetching)} />
          <DataQualityPanel quality={usage.data.dataQuality} warnings={qualityWarnings} />
        </>}

        {!apiError && !isLoading && records.length === 0 && <div className="empty-dashboard" role="status">
          <TriangleAlert size={20} /><strong>No source records in this range</strong><span>Try a date range within the available snapshot: {sourceRangeLabel}.</span>
        </div>}

        <footer className="footer"><span>PulseOps · Static service usage snapshot</span><span>{usage.data?.meta.totalRecords ?? "—"} cleaned records · Selected: {dateRangeLabel} · IST</span></footer>
      </div>
    </main>
  );
}
