"use client";

import {
  Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import Skeleton from "react-loading-skeleton";

const palette = ["#526fd4", "#13a68b", "#dc8a31", "#995ed0", "#d45f77", "#4383a9", "#8c9e3a", "#6873a5"];
const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const shortDate = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function ChartPanel({ title, description, children }) {
  return <section className="chart-panel">
    <div className="chart-heading"><div><h2>{title}</h2><p>{description}</p></div></div>
    <div className="chart-body">{children}</div>
  </section>;
}

function EmptyChart() {
  return <div className="chart-empty">No records in this date range.</div>;
}

export function AnalyticsCharts({ analytics, selectedService, isLoading }) {
  const charts = analytics?.charts;
  const daily = charts?.daily ?? [];
  const errorRates = charts?.errorRateByService ?? [];
  const latency = charts?.latencyTrends ?? [];
  const costs = charts?.costByService ?? [];
  const services = charts?.services ?? [];

  return <section aria-label="Usage analytics" className="charts-grid">
    <ChartPanel title="Daily requests & errors" description="Requests and failed requests per day">
      {isLoading ? <Skeleton className="chart-skeleton" /> : daily.length === 0 ? <EmptyChart /> : <ResponsiveContainer width="100%" height="100%">
        <LineChart data={daily} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#edf0f5" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: "#8792a5", fontSize: 10 }} minTickGap={25} />
          <YAxis yAxisId="requests" tickFormatter={integer.format} tick={{ fill: "#8792a5", fontSize: 10 }} width={62} />
          <YAxis yAxisId="errors" orientation="right" tickFormatter={integer.format} tick={{ fill: "#8792a5", fontSize: 10 }} width={48} />
          <Tooltip labelFormatter={shortDate} formatter={(value, name) => [integer.format(value), name]} />
          <Legend />
          <Line yAxisId="requests" type="monotone" dataKey="requests" name="Requests" stroke="#526fd4" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
          <Line yAxisId="errors" type="monotone" dataKey="errors" name="Errors" stroke="#df7b68" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
        </LineChart>
      </ResponsiveContainer>}
    </ChartPanel>

    <ChartPanel title="Error rate by service" description="Weighted error percentage across selected dates">
      {isLoading ? <Skeleton className="chart-skeleton" /> : errorRates.length === 0 ? <EmptyChart /> : <ResponsiveContainer width="100%" height="100%">
        <BarChart data={errorRates} layout="vertical" margin={{ top: 4, right: 18, bottom: 4, left: 8 }}>
          <CartesianGrid stroke="#edf0f5" horizontal={false} />
          <XAxis type="number" tickFormatter={(value) => `${value}%`} tick={{ fill: "#8792a5", fontSize: 10 }} />
          <YAxis type="category" dataKey="service" width={108} tick={{ fill: "#68758b", fontSize: 10 }} />
          <Tooltip formatter={(value) => [`${Number(value).toFixed(2)}%`, "Error rate"]} />
          <Bar dataKey="errorRate" name="Error rate" fill="#d68a59" radius={[0, 5, 5, 0]} barSize={17} />
        </BarChart>
      </ResponsiveContainer>}
    </ChartPanel>

    <ChartPanel title="P95 latency trends" description="Request-weighted mean of reported regional P95 values (ms)">
      {isLoading ? <Skeleton className="chart-skeleton" /> : latency.length === 0 || services.length === 0 ? <EmptyChart /> : <ResponsiveContainer width="100%" height="100%">
        <LineChart data={latency} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#edf0f5" vertical={false} />
          <XAxis dataKey="date" tickFormatter={shortDate} tick={{ fill: "#8792a5", fontSize: 10 }} minTickGap={25} />
          <YAxis unit=" ms" tick={{ fill: "#8792a5", fontSize: 10 }} width={58} />
          <Tooltip labelFormatter={shortDate} formatter={(value) => value == null ? ["No data", "P95"] : [`${Number(value).toFixed(1)} ms`, "P95 proxy"]} />
          <Legend />
          {services.map((service, index) => <Line
            key={service}
            type="monotone"
            dataKey={service}
            name={service}
            stroke={palette[index % palette.length]}
            strokeWidth={selectedService === service ? 3 : 1.6}
            strokeOpacity={selectedService === "all" ? 0.82 : service === selectedService ? 1 : 0.25}
            dot={false}
            connectNulls={false}
          />)}
        </LineChart>
      </ResponsiveContainer>}
      <p className="chart-footnote">Percentiles cannot be combined exactly without raw latency samples; null source values remain gaps.</p>
    </ChartPanel>

    <ChartPanel title="Cost by service" description="Total service spend in USD">
      {isLoading ? <Skeleton className="chart-skeleton" /> : costs.length === 0 ? <EmptyChart /> : <ResponsiveContainer width="100%" height="100%">
        <BarChart data={costs} margin={{ top: 12, right: 10, bottom: 36, left: 4 }}>
          <CartesianGrid stroke="#edf0f5" vertical={false} />
          <XAxis dataKey="service" interval={0} angle={-18} textAnchor="end" height={52} tick={{ fill: "#8792a5", fontSize: 9 }} />
          <YAxis tickFormatter={(value) => `$${integer.format(value)}`} tick={{ fill: "#8792a5", fontSize: 10 }} width={56} />
          <Tooltip formatter={(value) => [`$${Number(value).toFixed(2)}`, "Cost"]} />
          <Bar dataKey="cost" name="Cost (USD)" fill="#5c9e83" radius={[5, 5, 0, 0]} barSize={29} />
          {costs.length > 1 && <ReferenceLine y={0} stroke="#aab2bf" />}
        </BarChart>
      </ResponsiveContainer>}
    </ChartPanel>
  </section>;
}
