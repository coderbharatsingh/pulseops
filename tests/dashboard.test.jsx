// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Dashboard } from "../components/Dashboard.jsx";
import { DashboardSkeleton } from "../components/DashboardSkeleton.jsx";
import { DateRangeFilter } from "../components/DateRangeFilter.jsx";
import { AnalyticsCharts } from "../components/AnalyticsCharts.jsx";
import { OperationalInsights } from "../components/OperationalInsights.jsx";
import { getServiceSelection, insightsResponse, summaryResponse, usageResponse } from "../lib/api.js";

let initialData;

async function responsesFor(service = "all", range = "") {
  const { selection, error } = getServiceSelection(new Request(`http://localhost/api/usage?service=${service}${range}`));
  if (error) throw new Error("test selection failed");
  const [usage, summary, insights] = await Promise.all([
    usageResponse(selection), summaryResponse(selection), insightsResponse(selection),
  ]);
  return { usage, summary, insights };
}

beforeAll(async () => { initialData = await responsesFor(); });

function renderDashboard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 300_000 } } });
  return render(<QueryClientProvider client={client}><Dashboard initialData={initialData} /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("dashboard", () => {
  it("renders the loading skeleton using the dashboard layout", () => {
    render(<DashboardSkeleton />);
    expect(screen.getByRole("status", { name: "Loading dashboard" })).toBeTruthy();
    expect(document.querySelectorAll(".skeleton-card")).toHaveLength(3);
    expect(document.querySelectorAll(".skeleton-chart")).toHaveLength(4);
  });

  it("renders server-provided KPIs and dynamic service options", () => {
    renderDashboard();
    expect(screen.getByText("44,543,545")).toBeTruthy();
    expect(screen.getByText("0.37%")).toBeTruthy();
    expect(screen.getByLabelText("Filter by service").querySelectorAll("option")).toHaveLength(9);
  });

  it("refetches all three APIs when the service filter changes", async () => {
    const payments = await responsesFor("payments-api");
    const responses = { "/api/usage": payments.usage, "/api/summary": payments.summary, "/api/insights": payments.insights };
    vi.stubGlobal("fetch", vi.fn(async (url) => ({
      ok: true,
      json: async () => responses[new URL(url, "http://localhost").pathname],
    })));
    renderDashboard();
    fireEvent.change(screen.getByLabelText("Filter by service"), { target: { value: "payments-api" } });
    await waitFor(() => expect(screen.getAllByText("3,038,973").length).toBeGreaterThanOrEqual(2));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(screen.getAllByText("payments-api").length).toBeGreaterThan(0);
  });

  it("bypasses server caches for manual refresh and preserves selected filters", async () => {
    const responses = { "/api/usage": initialData.usage, "/api/summary": initialData.summary, "/api/insights": initialData.insights };
    vi.stubGlobal("fetch", vi.fn(async (url) => ({ ok: true, json: async () => responses[new URL(url, "http://localhost").pathname] })));
    renderDashboard();
    fireEvent.change(screen.getByLabelText("Filter by service"), { target: { value: "payments-api" } });
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    fetch.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    expect(fetch.mock.calls.every(([url]) => new URL(url, "http://localhost").searchParams.get("refresh") === "true")).toBe(true);
    expect(fetch.mock.calls.every(([url]) => new URL(url, "http://localhost").searchParams.get("service") === "payments-api")).toBe(true);
    expect(fetch.mock.calls.every(([url]) => new URL(url, "http://localhost").searchParams.get("startDate") === "2026-10-01" && new URL(url, "http://localhost").searchParams.get("endDate") === "2026-10-30")).toBe(true);
  });

  it("turns SSE off independently from dashboard data", async () => {
    let worker;
    class MockWorker extends EventTarget {
      messages = [];
      postMessage(message) { this.messages.push(message); }
      terminate() {}
    }
    vi.stubGlobal("Worker", class extends MockWorker { constructor() { super(); worker = this; } });
    renderDashboard();
    await waitFor(() => expect(worker.messages.some((message) => message.type === "START")).toBe(true));
    fireEvent.click(screen.getByLabelText("Live updates"));
    await waitFor(() => expect(worker.messages.at(-1).type).toBe("STOP"));
    expect(screen.getByText("Live updates off")).toBeTruthy();
  });

  it("shows the reconnect action when a worker reports a disconnected stream", async () => {
    let worker;
    class MockWorker extends EventTarget {
      messages = [];
      postMessage(message) { this.messages.push(message); }
      terminate() {}
    }
    vi.stubGlobal("Worker", class extends MockWorker { constructor() { super(); worker = this; } });
    renderDashboard();
    await waitFor(() => expect(worker.messages.some((message) => message.type === "START")).toBe(true));
    worker.dispatchEvent(new MessageEvent("message", { data: { type: "CONNECTION_STATUS", status: "disconnected" } }));
    const reconnect = await screen.findByRole("button", { name: "Reconnect" });
    fireEvent.click(reconnect);
    expect(worker.messages.at(-1).type).toBe("RECONNECT");
  });

  it("refreshes the three APIs and timestamp after a day-rollover event", async () => {
    let worker;
    class MockWorker extends EventTarget {
      postMessage() {}
      terminate() {}
    }
    vi.stubGlobal("Worker", class extends MockWorker { constructor() { super(); worker = this; } });
    const changed = Object.fromEntries(Object.entries(initialData).map(([key, value]) => [key, {
      ...value, meta: { ...value.meta, generatedAt: "2030-01-02T12:00:00.000Z" },
    }]));
    vi.stubGlobal("fetch", vi.fn(async (url) => ({
      ok: true,
      json: async () => changed[new URL(url, "http://localhost").pathname.split("/").at(-1)],
    })));
    renderDashboard();
    await waitFor(() => expect(worker).toBeTruthy());
    worker.dispatchEvent(new MessageEvent("message", { data: { type: "DAY_ROLLED_OVER", payload: { date: "2030-01-02" } } }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByText("Last updated").parentElement.querySelector("time").getAttribute("datetime")).toBe("2030-01-02T12:00:00.000Z"));
  });

  it("applies a quick range relative to the snapshot coverage", () => {
    const onChange = vi.fn();
    render(<DateRangeFilter coverage={{ min: "2026-10-01", max: "2026-10-30" }} range={{ startDate: "2026-10-01", endDate: "2026-10-30" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Last 7 days" }));
    expect(onChange).toHaveBeenCalledWith({ startDate: "2026-10-24", endDate: "2026-10-30" });
  });

  it("opens the custom picker only when Custom range is selected", () => {
    const onChange = vi.fn();
    render(<DateRangeFilter coverage={{ min: "2026-10-01", max: "2026-10-30" }} range={{ startDate: "2026-10-01", endDate: "2026-10-30" }} onChange={onChange} />);
    expect(document.querySelector(".calendar-popover")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Custom range" }));
    expect(document.querySelector(".calendar-popover")).toBeTruthy();
  });

  it("renders all four chart sections and an honest operational empty state", () => {
    render(<>
      <AnalyticsCharts analytics={{ charts: { daily: [], errorRateByService: [], latencyTrends: [], costByService: [], services: [] } }} selectedService="all" />
      <OperationalInsights findings={{ degradingServices: [], errorSpikes: [], costAnomalies: [] }} warnings={[]} />
    </>);
    expect(screen.getByText("Daily requests & errors")).toBeTruthy();
    expect(screen.getByText("Error rate by service")).toBeTruthy();
    expect(screen.getByText("P95 latency trends")).toBeTruthy();
    expect(screen.getByText("Cost by service")).toBeTruthy();
    expect(screen.getByText("All services operating normally")).toBeTruthy();
  });
});
