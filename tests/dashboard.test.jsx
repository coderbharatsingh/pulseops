// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "../components/Dashboard.jsx";
import { DashboardSkeleton } from "../components/DashboardSkeleton.jsx";
import { insightsResponse, summaryResponse, usageResponse } from "../lib/api.js";
import { selectService } from "../lib/usage.js";

const all = selectService("all");
const initialData = {
  usage: usageResponse(all),
  summary: summaryResponse(all),
  insights: insightsResponse(all),
};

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
  });

  it("renders server-provided KPIs and service options", () => {
    renderDashboard();
    expect(screen.getByText("44,543,545")).toBeTruthy();
    expect(screen.getByText("0.37%")).toBeTruthy();
    expect(screen.getByLabelText("Filter by service").querySelectorAll("option")).toHaveLength(9);
  });

  it("refetches all three APIs when the service filter changes", async () => {
    const selected = selectService("payments-api");
    const responses = {
      "/api/usage": usageResponse(selected),
      "/api/summary": summaryResponse(selected),
      "/api/insights": insightsResponse(selected),
    };
    vi.stubGlobal("fetch", vi.fn(async (url) => ({
      ok: true,
      json: async () => responses[new URL(url, "http://localhost").pathname],
    })));
    renderDashboard();
    fireEvent.change(screen.getByLabelText("Filter by service"), { target: { value: "payments-api" } });
    await waitFor(() => expect(screen.getAllByText("3,038,973").length).toBe(2));
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(screen.getAllByText("payments-api").length).toBeGreaterThan(0);
  });
});
