import { describe, expect, it } from "vitest";
import { aggregateByService, cleanUsageData, cleanedUsage, currentDateInIST, selectService, splitByToday, summarize } from "../lib/usage.js";
import { aggregateDaily, buildChartData, detectInsights, detectInsightsByPeriod, filterUsageRecords } from "../lib/analytics.js";
import sourceRows from "../service-usage.json";

describe("bundled usage data", () => {
  it("normalizes services and removes duplicate and invalid records", () => {
    expect(cleanedUsage.records).toHaveLength(239);
    expect(cleanedUsage.services).toHaveLength(8);
    expect(cleanedUsage.services).toContain("payments-api");
    expect(cleanedUsage.services).not.toContain("Payments-API");
    expect(cleanedUsage.quality).toEqual({ duplicatesRemoved: 1, invalidRecords: 1, missingValues: 2 });
    const sourceDates = sourceRows.map((record) => record.date).sort();
    expect(cleanedUsage.dateRange).toEqual({ min: sourceDates[0], max: sourceDates.at(-1) });
  });

  it("keeps missing P95 values without turning them into zero", () => {
    expect(cleanedUsage.records.filter((record) => record.p95_ms == null)).toHaveLength(2);
    expect(cleanedUsage.records.some((record) => record.cost_usd < 0)).toBe(false);
  });

  it("keeps source coverage anchored to bundled rows when demo-live rows are added", () => {
    const result = cleanUsageData([...cleanedUsage.records, {
      date: "2026-12-02", service: "payments-api", region: "demo-live",
      requests: 25, errors: 1, p95_ms: 120, cost_usd: 0.02, demo_generated: true,
    }]);
    expect(result.dateRange).toEqual(cleanedUsage.dateRange);
    expect(result.liveDemoRecords).toBe(1);
    expect(result.records.at(-1).date).toBe("2026-12-02");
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

  it("uses the IST date boundary when splitting today from historical data", () => {
    const istDate = currentDateInIST(new Date("2026-10-31T18:31:00.000Z"));
    expect(istDate).toBe("2026-11-01");
    const periods = splitByToday([
      { date: "2026-11-01", requests: 7 },
      { date: "2026-10-31", requests: 5 },
    ], istDate);
    expect(periods.today).toHaveLength(1);
    expect(periods.historical).toHaveLength(1);
  });

  it("aggregates region-level records into distinct service days", () => {
    const rows = aggregateByService(cleanedUsage.records);
    const payments = rows.find((row) => row.service === "payments-api");
    expect(payments.requests).toBe(3038973);
    expect(payments.daysReported).toBe(30);
    expect(rows).toHaveLength(8);
  });

  it("filters, aggregates daily trends, and preserves null latency gaps", () => {
    const records = [
      { date: "2026-10-01", service: "alpha", requests: 10, errors: 1, p95_ms: 100, cost_usd: 2 },
      { date: "2026-10-01", service: "alpha", requests: 30, errors: 3, p95_ms: null, cost_usd: 4 },
      { date: "2026-10-02", service: "beta", requests: 5, errors: 0, p95_ms: 20, cost_usd: 1 },
    ];
    const selected = filterUsageRecords(records, { service: "alpha", startDate: "2026-10-01", endDate: "2026-10-01" });
    expect(selected).toHaveLength(2);
    expect(aggregateDaily(selected)).toEqual([{ date: "2026-10-01", requests: 40, errors: 4 }]);
    const charts = buildChartData(records);
    expect(charts.latencyTrends[0].alpha).toBe(100);
    expect(charts.latencyTrends[1].alpha).toBeNull();
    expect(charts.errorRateByService[0].service).toBe("alpha");
    expect(charts.costByService[0].service).toBe("alpha");
  });

  it("reports conservative evidence-backed deterioration and spikes", () => {
    const records = Array.from({ length: 15 }, (_, day) => {
      const date = new Date(Date.UTC(2026, 9, 1 + day)).toISOString().slice(0, 10);
      const recent = day >= 7;
      return {
        date,
        service: "alpha",
        requests: 1000,
        errors: recent ? (day === 14 ? 80 : 20) : 10,
        p95_ms: recent ? 140 : 100,
        cost_usd: day === 14 ? 500 : 100,
      };
    });
    const findings = detectInsights(records);
    expect(findings.degradingServices.some((item) => item.service === "alpha")).toBe(true);
    expect(findings.errorSpikes.some((item) => item.date === "2026-10-15")).toBe(true);
    expect(findings.costAnomalies.some((item) => item.date === "2026-10-15")).toBe(true);
    expect(detectInsights(records.slice(0, 10))).toEqual({ degradingServices: [], errorSpikes: [], costAnomalies: [] });
    const withLiveRow = [...records, { ...records.at(-1), date: "2026-12-02", errors: 2, cost_usd: 1 }];
    expect(detectInsightsByPeriod(withLiveRow, "2026-12-02").errorSpikes.some((item) => item.date === "2026-10-15")).toBe(true);
  });
});
