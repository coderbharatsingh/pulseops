"use client";

import { Activity, CircleDollarSign, Gauge, RefreshCw, TriangleAlert, Wifi, WifiOff } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useDashboardData } from "../hooks/useDashboardData.js";
import { useLiveUpdates } from "../hooks/useLiveUpdates.js";
import { DateRangeFilter } from "./DateRangeFilter.jsx";
import { MetricCard } from "./MetricCard.jsx";
import { ServiceUsageTable } from "./ServiceUsageTable.jsx";
import { DataQualityPanel } from "./DataQualityPanel.jsx";
import { DashboardSkeleton } from "./DashboardSkeleton.jsx";
import { AnalyticsCharts } from "./AnalyticsCharts.jsx";
import { OperationalInsights } from "./OperationalInsights.jsx";
import { dashboardFilterUrl } from "../lib/dashboard-filters.js";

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

function latestGeneratedAt(responses) {
  return responses.map((response) => response.meta.generatedAt).sort().at(-1);
}

function LiveStatus({ status, enabled, onToggle, onReconnect }) {
  const labels = { connected: "Connected", connecting: "Connecting", reconnecting: "Reconnecting", disconnected: "Disconnected", unsupported: "Live updates unavailable", disabled: "Live updates off" };
  const Icon = status === "connected" ? Wifi : WifiOff;
  return <div className="live-controls">
    <span className={`live-status ${status}`}><Icon size={14} />{labels[status] ?? "Disconnected"}</span>
    <label className="live-toggle"><input type="checkbox" checked={enabled} onChange={onToggle} /><span>Live updates</span></label>
    {enabled && status === "disconnected" && <button className="reconnect-button" type="button" onClick={onReconnect}>Reconnect</button>}
  </div>;
}

export function Dashboard({ initialData, initialFilters }) {
  const coverage = initialData.usage.meta.dateRange;
  const [service, setService] = useState(initialFilters.service);
  const [range, setRange] = useState(initialFilters.range);
  const [rangePreset, setRangePreset] = useState(initialFilters.preset);
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastSuccessfulUpdate, setLastSuccessfulUpdate] = useState(initialData.usage.meta.generatedAt);
  const filters = useMemo(() => ({ service, startDate: range.startDate, endDate: range.endDate }), [service, range.startDate, range.endDate]);
  const filterStateRef = useRef({ service, preset: rangePreset, range });
  const updateFilterState = useCallback((changes) => {
    const next = { ...filterStateRef.current, ...changes };
    filterStateRef.current = next;
    setService(next.service);
    setRange(next.range);
    setRangePreset(next.preset);
    const nextUrl = dashboardFilterUrl(window.location.href, next);
    window.history.replaceState(window.history.state, "", nextUrl);
  }, []);
  const { usage, summary, insights, refreshAll, invalidateForDate, applyLiveSnapshot } = useDashboardData(filters, initialData);
  const records = useMemo(() => usage.data ? [...usage.data.data.today, ...usage.data.data.historical] : [], [usage.data]);
  const { status, workerAvailable, analytics, analyticsError, reconnect } = useLiveUpdates({
    enabled: liveEnabled,
    records,
    filters,
    onDataUpdated: async (event) => {
      applyLiveSnapshot(event);
      setLastSuccessfulUpdate(event.updatedAt ?? new Date().toISOString());
    },
    onDayRolledOver: async (event) => {
      await invalidateForDate(event.date);
      if (event.date < filters.startDate || event.date > filters.endDate) return;
      try {
        const result = await refreshAll(false);
        setLastSuccessfulUpdate(latestGeneratedAt([result.usage, result.summary, result.insights]));
        return result;
      } catch { /* The query error state remains visible when the rollover request fails. */ }
    },
  });

  const queries = [usage, summary, insights];
  const queriesReady = queries.every((query) => query.isSuccess && !query.isFetching && query.data?.meta?.generatedAt);
  const lastUpdated = queriesReady
    ? latestGeneratedAt(queries.map((query) => query.data))
    : lastSuccessfulUpdate;
  const visibleLiveStatus = !liveEnabled ? "disabled" : workerAvailable ? status : "unsupported";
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
      setLastSuccessfulUpdate(latestGeneratedAt([result.usage, result.summary, result.insights]));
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
            <div className="updated-at"><span>Last updated</span><time dateTime={lastUpdated}>{timestamp.format(new Date(lastUpdated))} IST</time></div>
            <LiveStatus
              status={visibleLiveStatus}
              enabled={liveEnabled}
              onToggle={(event) => setLiveEnabled(event.target.checked)}
              onReconnect={reconnect}
            />
            <button className="refresh-button" type="button" onClick={refresh} disabled={isRefreshing}>
              <RefreshCw size={15} className={isRefreshing ? "spin" : ""} />{isRefreshing ? "Refreshing" : "Refresh"}
            </button>
          </div>
        </header>

        <section className="filter-panel" aria-label="Dashboard filters">
          <label className="service-control">
            <span>Service</span>
            <select value={service} onChange={(event) => updateFilterState({ service: event.target.value })} aria-label="Filter by service">
              <option value="all">All services</option>
              {(usage.data?.meta.services ?? initialData.usage.meta.services).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <DateRangeFilter
            range={range}
            preset={rangePreset}
            onSelectionChange={updateFilterState}
            hasResults={records.length > 0}
            isLoading={isLoading || Boolean(apiError)}
          />
          <div className="filter-note">
            Snapshot coverage: {sourceRangeLabel}
          </div>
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

        <footer className="footer">
          <span>PulseOps · Source snapshot{usage.data?.meta.liveDemoData && " · Simulated live rows included"}</span>
          <span>{usage.data?.meta.totalRecords ?? "—"} cleaned records · Selected: {dateRangeLabel} · IST</span>
        </footer>
      </div>
    </main>
  );
}
