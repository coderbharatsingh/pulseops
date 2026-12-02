import { describe, expect, it } from "vitest";
import { nextSimulatedSnapshot } from "../lib/live-simulator.js";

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
});
