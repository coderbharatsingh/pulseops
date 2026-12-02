import { describe, expect, it } from "vitest";
import { queryCacheOptions } from "../hooks/useDashboardData.js";

describe("TanStack Query cache policy", () => {
  it("does not retain empty API responses after they become inactive", () => {
    expect(queryCacheOptions({ meta: { totalRecords: 0 } })).toEqual({ staleTime: 0, gcTime: 0 });
  });

  it("keeps non-empty API responses cached for five minutes", () => {
    expect(queryCacheOptions({ meta: { totalRecords: 8 } })).toEqual({ staleTime: 300_000, gcTime: 300_000 });
  });
});
