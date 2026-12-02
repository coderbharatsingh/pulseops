"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, CircleDollarSign, Gauge, RefreshCw, TriangleAlert } from "lucide-react";
import { useState } from "react";

async function requestJson(endpoint, service) {
  const response = await fetch(`${endpoint}?service=${encodeURIComponent(service)}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "The dashboard data could not be loaded.");
  return payload;
}

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });

function MetricCard({ label, value, helper, icon: Icon, tone }) {
  return (
    <article className="metric-card">
      <div className={`metric-icon ${tone}`}><Icon size={19} aria-hidden="true" /></div>
      <p className="metric-label">{label}</p>
      <p className="metric-value">{value}</p>
      <p className="metric-helper">{helper}</p>
    </article>
  );
}

function DashboardSkeleton() {
  return <div className="skeleton-grid" aria-label="Loading dashboard" role="status">
    {[0, 1, 2].map((item) => <div className="skeleton-card" key={item} />)}
  </div>;
}

export function Dashboard({ initialData }) {
  const [service, setService] = useState("all");
  const usageQuery = useQuery({
    queryKey: ["usage", service],
    queryFn: () => requestJson("/api/usage", service),
    initialData: service === "all" ? initialData.usage : undefined,
  });
  const summaryQuery = useQuery({
    queryKey: ["summary", service],
    queryFn: () => requestJson("/api/summary", service),
    initialData: service === "all" ? initialData.summary : undefined,
  });
  const insightsQuery = useQuery({
    queryKey: ["insights", service],
    queryFn: () => requestJson("/api/insights", service),
    initialData: service === "all" ? initialData.insights : undefined,
  });

  const apiError = [usageQuery, summaryQuery, insightsQuery].find((query) => query.isError)?.error;
  const records = usageQuery.data?.data.records ?? [];
  const rows = Object.values(records.reduce((grouped, record) => {
    const row = grouped[record.service] ??= { service: record.service, requests: 0, errors: 0, cost: 0, dates: new Set() };
    row.requests += record.requests;
    row.errors += record.errors;
    row.cost += record.cost_usd;
    row.dates.add(record.date);
    return grouped;
  }, {})).sort((a, b) => b.requests - a.requests);
  const isLoading = [usageQuery, summaryQuery, insightsQuery].some((query) => query.isLoading);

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
          <div className="dataset-stamp"><span className="snapshot-dot" /> Static dataset <span className="stamp-divider">·</span> Oct 1–30, 2026</div>
        </header>

        <section className="filter-panel" aria-label="Dashboard filters">
          <div className="filter-copy"><span className="filter-kicker">VIEWING</span><strong>Service data</strong></div>
          <label className="service-control">
            <span>Service</span>
            <select value={service} onChange={(event) => setService(event.target.value)} aria-label="Filter by service">
              <option value="all">All services</option>
              {(usageQuery.data?.meta.services ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <div className="filter-note">Full available date range</div>
        </section>

        {apiError && <div className="error-banner" role="alert"><TriangleAlert size={18} />{apiError.message}</div>}
        {isLoading && <DashboardSkeleton />}
        {!apiError && !isLoading && summaryQuery.data && <>
          <section className="metrics-grid" aria-label="Key metrics">
            <MetricCard label="Total requests" value={number.format(summaryQuery.data.data.totalRequests)} helper="Across selected services" icon={Activity} tone="blue" />
            <MetricCard label="Overall error rate" value={`${summaryQuery.data.data.errorRate.toFixed(2)}%`} helper={`${number.format(summaryQuery.data.data.totalErrors)} errors · weighted by requests`} icon={Gauge} tone="amber" />
            <MetricCard label="Total cost" value={currency.format(summaryQuery.data.data.totalCost)} helper="USD · across available dates" icon={CircleDollarSign} tone="green" />
          </section>

          <section className="data-panel" aria-labelledby="usage-heading">
            <div className="section-heading">
              <div><p className="eyebrow">SERVICE BREAKDOWN</p><h2 id="usage-heading">Usage by service</h2></div>
              {usageQuery.isFetching && <span className="updating"><RefreshCw size={14} className="spin" /> Updating</span>}
            </div>
            {rows.length === 0 ? <p className="empty-state">No usage records match this service.</p> : <div className="table-scroll">
              <table>
                <thead><tr><th scope="col">Service</th><th scope="col">Requests</th><th scope="col">Errors</th><th scope="col">Error rate</th><th scope="col">Cost (USD)</th><th scope="col">Days reported</th></tr></thead>
                <tbody>{rows.map((row) => <tr key={row.service}>
                  <th scope="row"><span className="service-dot" />{row.service}</th>
                  <td>{number.format(row.requests)}</td><td>{number.format(row.errors)}</td>
                  <td><span className="rate-pill">{(row.requests ? row.errors / row.requests * 100 : 0).toFixed(2)}%</span></td>
                  <td>{currency.format(row.cost)}</td><td>{row.dates.size}</td>
                </tr>)}</tbody>
              </table>
            </div>}
            <div className="table-footnote">Totals cover the complete dataset window shown above.</div>
          </section>

          <section className="quality-panel" aria-labelledby="quality-heading">
            <div className="quality-heading"><div className="quality-icon"><TriangleAlert size={17} /></div><div><h2 id="quality-heading">Data quality</h2><p>Source issues handled in these totals</p></div></div>
            <div className="quality-stats">
              <div><strong>{usageQuery.data.dataQuality.invalidRecords}</strong><span>Invalid excluded</span></div>
              <div><strong>{usageQuery.data.dataQuality.duplicatesRemoved}</strong><span>Duplicates removed</span></div>
              <div><strong>{usageQuery.data.dataQuality.missingValues}</strong><span>Values missing</span></div>
            </div>
            <ul className="quality-notes">{(insightsQuery.data?.data.dataQualityWarnings ?? []).map((warning, index) => <li key={`${warning.message}-${index}`}>{warning.message}</li>)}</ul>
          </section>
        </>}

        <footer className="footer"><span>PulseOps · Service usage snapshot</span><span>{usageQuery.data?.meta.totalRecords ?? "—"} cleaned records · Coverage: Oct 1–30, 2026</span></footer>
      </div>
    </main>
  );
}
