// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Dashboard } from "../components/Dashboard.jsx";
import { DashboardSkeleton } from "../components/DashboardSkeleton.jsx";
import { DateRangeFilter } from "../components/DateRangeFilter.jsx";
import { AnalyticsCharts } from "../components/AnalyticsCharts.jsx";
import { OperationalInsights } from "../components/OperationalInsights.jsx";
import { getServiceSelection, insightsResponse, liveTodayResponses, summaryResponse, usageResponse } from "../lib/api.js";
import { currentDateInIST, cleanedUsage, replaceCleanedUsage } from "../lib/usage.js";
import { nextSimulatedSnapshot } from "../lib/live-simulator.js";
import { quickRange } from "../lib/date-range.js";
import sourceRows from "../service-usage.json";

let initialData;
let activeRange;

async function responsesFor(service = "all", range = activeRange) {
  const params = new URLSearchParams({ service, startDate: range.startDate, endDate: range.endDate });
  const { selection, error } = getServiceSelection(new Request(`http://localhost/api/usage?${params}`));
  if (error) throw new Error("test selection failed");
  const [usage, summary, insights] = await Promise.all([
    usageResponse(selection), summaryResponse(selection), insightsResponse(selection),
  ]);
  return { usage, summary, insights };
}

beforeAll(async () => {
  const simulatedRows = nextSimulatedSnapshot(cleanedUsage.records, [], currentDateInIST(), 30_000, () => 0.5);
  replaceCleanedUsage([...sourceRows, ...simulatedRows]);
  activeRange = quickRange("today", cleanedUsage.dateRange);
  initialData = await responsesFor();
});

function renderDashboard(filters = { service: "all", preset: "today", range: activeRange }, data = initialData) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 300_000 } } });
  return render(<QueryClientProvider client={client}><Dashboard initialData={data} initialFilters={filters} /></QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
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
    const requests = new Intl.NumberFormat("en-US").format(initialData.summary.data.today.totalRequests);
    const errorRate = `${initialData.summary.data.today.errorRate.toFixed(2)}%`;
    expect(screen.getByText(requests)).toBeTruthy();
    expect(screen.getByText(errorRate)).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Today" }).getAttribute("aria-checked")).toBe("true");
    expect(window.location.search).toBe("");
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
    const requestTotal = new Intl.NumberFormat("en-US").format(payments.summary.data.today.totalRequests);
    await waitFor(() => expect(screen.getAllByText(requestTotal).length).toBeGreaterThanOrEqual(2));
    expect(fetch).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("service")).toBe("payments-api"));
    expect(new URLSearchParams(window.location.search).has("range")).toBe(false);
    expect(new URLSearchParams(window.location.search).has("startDate")).toBe(false);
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
    expect(fetch.mock.calls.every(([url]) => new URL(url, "http://localhost").searchParams.get("startDate") === activeRange.startDate && new URL(url, "http://localhost").searchParams.get("endDate") === activeRange.endDate)).toBe(true);
  });

  it("does not restore the previous range URL when an SSE update arrives after switching to Today", async () => {
    let worker;
    class MockWorker extends EventTarget {
      postMessage() {}
      terminate() {}
    }
    vi.stubGlobal("Worker", class extends MockWorker { constructor() { super(); worker = this; } });
    const last7Range = quickRange("7", cleanedUsage.dateRange);
    const last7Data = await responsesFor("all", last7Range);
    const todayResponses = {
      "/api/usage": initialData.usage,
      "/api/summary": initialData.summary,
      "/api/insights": initialData.insights,
    };
    vi.stubGlobal("fetch", vi.fn(async (url) => ({
      ok: true,
      json: async () => todayResponses[new URL(url, "http://localhost").pathname],
    })));
    const replaceState = vi.spyOn(window.history, "replaceState");
    renderDashboard({ service: "all", preset: "7", range: last7Range }, last7Data);
    await waitFor(() => expect(worker).toBeTruthy());

    fireEvent.click(screen.getByRole("radio", { name: "Today" }));
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(replaceState).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    const originalTodayRequests = new Intl.NumberFormat("en-US").format(initialData.summary.data.today.totalRequests);
    await waitFor(() => expect(screen.getAllByText(originalTodayRequests).length).toBeGreaterThan(0));
    const today = currentDateInIST();
    const todayByService = await liveTodayResponses(today);
    const addedRequests = 1_000;
    todayByService.all.usage.data.today[0] = {
      ...todayByService.all.usage.data.today[0],
      requests: todayByService.all.usage.data.today[0].requests + addedRequests,
    };
    todayByService.all.summary.data.today.totalRequests += addedRequests;
    todayByService.all.summary.data.today.errorRate =
      todayByService.all.summary.data.today.totalErrors / todayByService.all.summary.data.today.totalRequests * 100;
    worker.dispatchEvent(new MessageEvent("message", { data: {
      type: "DATA_UPDATED",
      payload: { date: today, updatedAt: "2030-01-02T12:00:00.000Z", todayByService },
    } }));
    await waitFor(() => expect(screen.getByText("Last updated").parentElement.querySelector("time").getAttribute("datetime")).toBe("2030-01-02T12:00:00.000Z"));
    const expectedRequests = new Intl.NumberFormat("en-US").format(todayByService.all.summary.data.today.totalRequests);
    expect(screen.getAllByText(expectedRequests).length).toBeGreaterThan(0);
    expect(window.location.search).toBe("");
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(3);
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
    worker.dispatchEvent(new MessageEvent("message", { data: { type: "DAY_ROLLED_OVER", payload: { date: currentDateInIST() } } }));
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByText("Last updated").parentElement.querySelector("time").getAttribute("datetime")).toBe("2030-01-02T12:00:00.000Z"));
  });

  it("applies a quick range relative to the current IST date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T10:30:00.000Z"));
    const onChange = vi.fn();
    render(<DateRangeFilter range={{ startDate: "2026-10-01", endDate: "2026-10-30" }} preset="30" onChange={onChange} onPresetChange={vi.fn()} hasResults />);
    fireEvent.click(screen.getByRole("radio", { name: "Last 7 days" }));
    expect(onChange).toHaveBeenCalledWith({ startDate: "2026-11-26", endDate: "2026-12-02" });
  });

  it("opens the custom picker only when Custom range is selected", () => {
    const onChange = vi.fn();
    render(<DateRangeFilter range={{ startDate: "2026-10-01", endDate: "2026-10-30" }} preset="30" onChange={onChange} onPresetChange={vi.fn()} hasResults />);
    expect(document.querySelector(".calendar-popover")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Custom range" }));
    expect(document.querySelector(".calendar-popover")).toBeTruthy();
    expect(document.querySelectorAll(".calendar-popover .rdrMonth")).toHaveLength(2);
    const monthValues = () => [...document.querySelectorAll(".calendar-popover .rdrMonthPicker select")].map((select) => select.value);
    const before = monthValues();
    fireEvent.click(document.querySelector(".calendar-popover .rdrNextButton"));
    expect(monthValues()).not.toEqual(before);
  });

  it("shows the same no-results warning for any empty date preset", () => {
    render(<DateRangeFilter
      range={{ startDate: "2026-11-26", endDate: "2026-12-02" }}
      preset="7"
      onChange={vi.fn()}
      onPresetChange={vi.fn()}
      hasResults={false}
      isLoading={false}
    />);
    expect(screen.getByRole("status").textContent).toContain("No usage records were returned");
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
    expect(screen.getByText("No findings for this range")).toBeTruthy();
  });
});
