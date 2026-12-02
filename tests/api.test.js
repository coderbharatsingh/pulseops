import { describe, expect, it } from "vitest";
import { GET as getUsage } from "../app/api/usage/route.js";
import { GET as getSummary } from "../app/api/summary/route.js";
import { GET as getInsights } from "../app/api/insights/route.js";

const request = (endpoint, query = "") => new Request(`http://localhost/api/${endpoint}${query}`);

describe("usage API", () => {
  it("returns cleaned records and global service metadata", async () => {
    const response = await getUsage(request("usage"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.meta.services).toHaveLength(8);
    expect(body.meta.totalRecords).toBe(239);
    expect(body.dataQuality).toEqual({ duplicatesRemoved: 1, invalidRecords: 1, missingValues: 2 });
    expect(body.data.today).toHaveLength(0);
    expect(body.data.historical).toHaveLength(239);
    expect(body.dataQuality).toHaveProperty("missingValues", 2);
  });

  it("applies the same service filter to all endpoints", async () => {
    const [usageResponse, summaryResponse, insightsResponse] = await Promise.all([
      getUsage(request("usage", "?service=payments-api")),
      getSummary(request("summary", "?service=payments-api")),
      getInsights(request("insights", "?service=payments-api")),
    ]);
    const usage = await usageResponse.json();
    const summary = await summaryResponse.json();
    const insights = await insightsResponse.json();
    expect(usage.data.historical).toHaveLength(31);
    expect(usage.data.historical.every((record) => record.service === "payments-api")).toBe(true);
    expect(summary.data.today.totalRequests).toBe(0);
    expect(summary.data.historical.totalRequests).toBe(3038973);
    expect(summary.meta.service).toBe("payments-api");
    expect(insights.data.historical).toHaveProperty("dataQualityWarnings");
    expect(insights.data.today.dataQualityWarnings).toHaveLength(0);
    expect(insights.data.historical.dataQualityWarnings).toHaveLength(1);
    expect(insights.data.historical.dataQualityWarnings[0].message).toContain("duplicate record");
  });

  it("uses one consistent client error shape for unknown services", async () => {
    for (const [get, endpoint] of [[getUsage, "usage"], [getSummary, "summary"], [getInsights, "insights"]]) {
      const response = await get(request(endpoint, "?service=not-a-service"));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ error: { code: "INVALID_REQUEST" } });
    }
  });
});
