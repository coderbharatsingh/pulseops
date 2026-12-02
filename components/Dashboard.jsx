"use client";

import { Activity, CircleDollarSign, Gauge, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useDashboardData } from "../hooks/useDashboardData.js";
import { MetricCard } from "./MetricCard.jsx";
import { ServiceUsageTable } from "./ServiceUsageTable.jsx";
import { DataQualityPanel } from "./DataQualityPanel.jsx";
import { DashboardSkeleton } from "./DashboardSkeleton.jsx";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

function formatDate(date) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

function combineSummary(periods) {
  const current = periods.today;
  const historical = periods.historical;
  const totalRequests = current.totalRequests + historical.totalRequests;
  const totalErrors = current.totalErrors + historical.totalErrors;
  return {
    totalRequests,
    totalErrors,
    errorRate: totalRequests === 0 ? 0 : totalErrors / totalRequests * 100,
    totalCost: current.totalCost + historical.totalCost,
  };
}

export function Dashboard({ initialData }) {
  const [service, setService] = useState("all");
  const { usage, summary, insights } = useDashboardData(service, initialData);
  const apiError = [usage, summary, insights].find((query) => query.isError)?.error;
  const isLoading = [usage, summary, insights].some((query) => query.isLoading);
  const records = usage.data ? [...usage.data.data.historical, ...usage.data.data.today] : [];
  const totals = summary.data ? combineSummary(summary.data.data) : null;
  const warnings = insights.data
    ? [...insights.data.data.historical.dataQualityWarnings, ...insights.data.data.today.dataQualityWarnings]
    : [];
  const { min, max } = usage.data?.meta.dateRange ?? {};
  const dateCoverage = min && max ? `${formatDate(min)} – ${formatDate(max)}` : "No available dates";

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
          <div className="dataset-stamp"><span className="snapshot-dot" /> Static dataset <span className="stamp-divider">·</span> {dateCoverage}</div>
        </header>

        <section className="filter-panel" aria-label="Dashboard filters">
          <div className="filter-copy"><span className="filter-kicker">VIEWING</span><strong>Service data</strong></div>
          <label className="service-control">
            <span>Service</span>
            <select value={service} onChange={(event) => setService(event.target.value)} aria-label="Filter by service">
              <option value="all">All services</option>
              {(usage.data?.meta.services ?? initialData.usage.meta.services).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <div className="filter-note">Complete available dataset</div>
        </section>

        {apiError && <div className="error-banner" role="alert"><TriangleAlert size={18} />{apiError.message}</div>}
        {isLoading && <DashboardSkeleton />}
        {!apiError && !isLoading && totals && usage.data && <>
          <section className="metrics-grid" aria-label="Key metrics">
            <MetricCard label="Total requests" value={number.format(totals.totalRequests)} helper="Across selected services" icon={Activity} tone="blue" />
            <MetricCard label="Overall error rate" value={`${totals.errorRate.toFixed(2)}%`} helper={`${number.format(totals.totalErrors)} errors · weighted by requests`} icon={Gauge} tone="amber" />
            <MetricCard label="Total cost" value={currency.format(totals.totalCost)} helper="USD · across available dates" icon={CircleDollarSign} tone="green" />
          </section>

          <ServiceUsageTable records={records} isFetching={usage.isFetching} />
          <DataQualityPanel quality={usage.data.dataQuality} warnings={warnings} />
        </>}

        <footer className="footer"><span>PulseOps · Service usage snapshot</span><span>{usage.data?.meta.totalRecords ?? "—"} cleaned records · Coverage: {dateCoverage}</span></footer>
      </div>
    </main>
  );
}
