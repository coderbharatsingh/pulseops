import { describe, expect, it } from "vitest";
import { advanceTodayRecords, nextSimulatedSnapshot } from "../lib/live-simulator.js";

describe("demo live-data simulator", () => {
  const source = [
    { date: "2026-10-30", service: "payments-api", requests: 864_000, errors: 8_640, p95_ms: 120, cost_usd: 864 },
    { date: "2026-10-30", service: "search", requests: 432_000, errors: 4_320, p95_ms: null, cost_usd: 216 },
  ];

  it("creates clearly marked daily rows from observed rates without mutating source data", () => {
    const snapshot = nextSimulatedSnapshot(source, [], "2026-12-02", 30_000, () => 0.5);
    expect(snapshot).toHaveLength(2);
    expect(snapshot.every((row) => row.date === "2026-12-02" && row.region === "demo-live" && row.demo_generated)).toBe(true);
    expect(snapshot.find((row) => row.service === "payments-api")).toMatchObject({ requests: 300, errors: 3, p95_ms: 120, cost_usd: 0.3 });
    expect(snapshot.find((row) => row.service === "search").p95_ms).toBeNull();
    expect(source[0].date).toBe("2026-10-30");
  });

  it("advances cumulative values on later ticks", () => {
    const first = nextSimulatedSnapshot(source, [], "2026-12-02", 30_000, () => 0.5);
    const second = nextSimulatedSnapshot(source, first, "2026-12-02", 30_000, () => 0.5);
    expect(second[0].requests).toBe(first[0].requests * 2);
    expect(second[0].errors).toBe(first[0].errors * 2);
  });

  it("appends missing services and updates existing rows for today", () => {
    const today = "2026-12-02";
    const first = advanceTodayRecords(source, today, 30_000, () => 0.5);
    const firstTodayRows = first.filter((row) => row.date === today);
    expect(firstTodayRows).toHaveLength(2);
    expect(firstTodayRows.every((row) => row.demo_generated)).toBe(true);

    const withExistingRow = [...source, {
      date: today, service: "payments-api", region: "ap-south-1",
      requests: 100, errors: 2, p95_ms: 120, cost_usd: 0.1,
    }];
    const advanced = advanceTodayRecords(withExistingRow, today, 30_000, () => 0.5);
    const todayRows = advanced.filter((row) => row.date === today);
    const payments = todayRows.find((row) => row.service === "payments-api");
    expect(payments.requests).toBeGreaterThan(100);
    expect(payments.demo_updated).toBe(true);
    expect(todayRows.filter((row) => row.service === "payments-api")).toHaveLength(1);
    expect(todayRows.some((row) => row.service === "search" && row.demo_generated)).toBe(true);
  });
});
