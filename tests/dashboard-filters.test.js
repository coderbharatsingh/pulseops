import { describe, expect, it } from "vitest";
import { dashboardFilterUrl, dashboardFiltersFromParams } from "../lib/dashboard-filters.js";

const coverage = { min: "2026-11-01", max: "2026-11-30" };
const now = new Date("2026-12-02T10:30:00.000Z");

describe("dashboard URL filters", () => {
  it("defaults to Today in IST when the URL has no dashboard filters", () => {
    expect(dashboardFiltersFromParams({}, coverage, now)).toEqual({
      service: "all", preset: "today", range: { startDate: "2026-12-02", endDate: "2026-12-02" },
    });
  });

  it("restores a selected service and exact date range from the URL", () => {
    expect(dashboardFiltersFromParams({
      service: "payments-api", range: "7", startDate: "2026-11-26", endDate: "2026-12-02",
    }, coverage, now)).toEqual({
      service: "payments-api", preset: "7", range: { startDate: "2026-11-26", endDate: "2026-12-02" },
    });
  });

  it("removes default filters while preserving unrelated query values and the hash", () => {
    expect(dashboardFilterUrl("https://pulseops.local/?service=all&range=today&tab=usage#dashboard", {
      service: "all", preset: "today", range: { startDate: "2026-12-02", endDate: "2026-12-02" },
    }, now)).toBe("/?tab=usage#dashboard");
  });

  it("serializes non-default filters for refresh persistence", () => {
    expect(dashboardFilterUrl("https://pulseops.local/", {
      service: "payments-api", preset: "custom", range: { startDate: "2026-11-20", endDate: "2026-12-02" },
    }, now)).toBe("/?service=payments-api&range=custom&startDate=2026-11-20&endDate=2026-12-02");
  });
});
