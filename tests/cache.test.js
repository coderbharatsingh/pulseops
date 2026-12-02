import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryCache, millisecondsUntilNextISTMidnight } from "../lib/cache.js";
import { cachedPeriods } from "../lib/response-cache.js";
import { currentDateInIST } from "../lib/usage.js";
import { randomSourceCheckDelay } from "../lib/source-monitor.js";

afterEach(() => {
  memoryCache.clear();
  vi.useRealTimers();
});

describe("in-memory cache", () => {
  it("caches calculations and bypasses the cached value when refreshed", async () => {
    const calculate = vi.fn().mockResolvedValueOnce({ value: 1 }).mockResolvedValueOnce({ value: 2 });
    expect(await memoryCache.getOrSet("cold:summary:all:a:b", 1000, calculate)).toEqual({ value: 1 });
    expect(await memoryCache.getOrSet("cold:summary:all:a:b", 1000, calculate)).toEqual({ value: 1 });
    expect(calculate).toHaveBeenCalledTimes(1);
    expect(await memoryCache.getOrSet("cold:summary:all:a:b", 1000, calculate, { refresh: true })).toEqual({ value: 2 });
    expect(memoryCache.get("cold:summary:all:a:b")).toEqual({ value: 2 });
  });

  it("expires an entry and calls its expiry callback exactly once", async () => {
    vi.useFakeTimers();
    const onExpire = vi.fn();
    memoryCache.set("cold:usage:all:a:b", "value", 50, onExpire);
    await vi.advanceTimersByTimeAsync(50);
    expect(memoryCache.get("cold:usage:all:a:b")).toBeUndefined();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("uses the next IST midnight for historical TTLs", () => {
    expect(millisecondsUntilNextISTMidnight(new Date("2026-10-31T18:29:00.000Z"))).toBe(60_000);
  });

  it("chooses a single-source check interval between 15 seconds and 5 minutes", () => {
    expect(randomSourceCheckDelay(() => 0)).toBe(15_000);
    expect(randomSourceCheckDelay(() => 1)).toBe(300_000);
  });

  it("keeps historical cache entries when today's hot entries are invalidated", async () => {
    const today = currentDateInIST();
    const selection = {
      service: "all", startDate: "2026-10-01", endDate: today,
      records: [
        { date: "2026-10-01", requests: 1 },
        { date: today, requests: 2 },
      ],
    };
    await cachedPeriods("summary", selection, false, (records) => records.length);
    expect(memoryCache.get("cold:summary:all:2026-10-01:" + today)).toBe(1);
    expect(memoryCache.get("hot:summary:all:2026-10-01:" + today)).toBe(1);
    memoryCache.deleteByPrefix("hot:");
    expect(memoryCache.get("cold:summary:all:2026-10-01:" + today)).toBe(1);
    expect(memoryCache.get("hot:summary:all:2026-10-01:" + today)).toBeUndefined();
  });
});
