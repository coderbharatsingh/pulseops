import { describe, expect, it } from "vitest";
import { cleanUsageData, cleanedUsage, selectService, summarize } from "../lib/usage.js";

describe("bundled usage data", () => {
  it("normalizes services and removes duplicate and invalid records", () => {
    expect(cleanedUsage.records).toHaveLength(239);
    expect(cleanedUsage.services).toHaveLength(8);
    expect(cleanedUsage.services).toContain("payments-api");
    expect(cleanedUsage.services).not.toContain("Payments-API");
    expect(cleanedUsage.quality).toEqual({ duplicatesRemoved: 1, invalidRecords: 1, missingValues: 2 });
    expect(cleanedUsage.dateRange).toEqual({ min: "2026-10-01", max: "2026-10-30" });
  });

  it("keeps missing P95 values without turning them into zero", () => {
    expect(cleanedUsage.records.filter((record) => record.p95_ms == null)).toHaveLength(2);
    expect(cleanedUsage.records.some((record) => record.cost_usd < 0)).toBe(false);
  });

  it("reports malformed source rows as invalid instead of crashing", () => {
    const result = cleanUsageData([{ service: null, date: "nope", requests: "3", errors: 0, p95_ms: null, cost_usd: 2 }]);
    expect(result.records).toHaveLength(0);
    expect(result.quality.invalidRecords).toBe(1);
    expect(result.quality.missingValues).toBe(2);
  });

  it("filters case-insensitively and rejects unknown services", () => {
    expect(selectService("PAYMENTS-API").records).toHaveLength(31);
    expect(selectService("unknown-service")).toBeNull();
    expect(selectService("all").records).toHaveLength(239);
  });

  it("calculates weighted overall error rate and totals", () => {
    expect(summarize(cleanedUsage.records)).toEqual({
      totalRequests: 44543545,
      totalErrors: 166560,
      errorRate: (166560 / 44543545) * 100,
      totalCost: 16860.28,
    });
  });
});
