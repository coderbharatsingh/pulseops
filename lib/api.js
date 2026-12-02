import { cachedPeriods } from "./response-cache.js";
import { cleanedUsage, currentDateInIST, filterByDateRange, insightsFor, qualityForSelection, selectService, summarize } from "./usage.js";

export function jsonError(message, status = 400) {
  return Response.json({ error: { code: status === 400 ? "INVALID_REQUEST" : "INTERNAL_ERROR", message } }, { status });
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? "")) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function getServiceSelection(request) {
  const url = new URL(request.url);
  const requestedService = url.searchParams.get("service") ?? "all";
  const serviceSelection = selectService(requestedService);
  if (!serviceSelection) return { error: jsonError(`Unknown service. Choose one of: ${cleanedUsage.services.join(", ")}.`) };

  const startDate = url.searchParams.get("startDate") ?? cleanedUsage.dateRange.min;
  const endDate = url.searchParams.get("endDate") ?? cleanedUsage.dateRange.max;
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
    return { error: jsonError("startDate and endDate must be valid dates in YYYY-MM-DD format.") };
  }
  if (startDate > endDate) return { error: jsonError("startDate must be on or before endDate.") };

  const refreshValue = url.searchParams.get("refresh");
  if (refreshValue && refreshValue !== "true" && refreshValue !== "false") {
    return { error: jsonError("refresh must be true or false.") };
  }

  const selection = {
    service: serviceSelection.service,
    startDate,
    endDate,
    records: filterByDateRange(serviceSelection.records, startDate, endDate),
    refresh: refreshValue === "true",
  };
  return { selection };
}

function responseMeta(selection) {
  const selectedDemoRecords = selection.records.filter((record) => record.demo_generated || record.demo_updated).length;
  return {
    service: selection.service,
    services: cleanedUsage.services,
    dateRange: cleanedUsage.dateRange,
    selectedRange: { startDate: selection.startDate, endDate: selection.endDate },
    totalRecords: selection.records.length,
    sourceRecordCount: cleanedUsage.sourceRecordCount,
    liveDemoData: selectedDemoRecords > 0,
    liveDemoRecords: selectedDemoRecords,
    generatedAt: new Date().toISOString(),
  };
}

export async function usageResponse(selection) {
  const data = await cachedPeriods("usage", selection, selection.refresh, (records) => records);
  return {
    meta: responseMeta(selection),
    dataQuality: qualityForSelection(selection),
    data,
  };
}

export async function summaryResponse(selection) {
  const data = await cachedPeriods("summary", selection, selection.refresh, summarize);
  return { meta: responseMeta(selection), data };
}

export async function insightsResponse(selection) {
  const today = currentDateInIST();
  const allIssues = cleanedUsage.qualityIssues.filter((issue) =>
    (selection.service === "all" || issue.service === selection.service) &&
    issue.date >= selection.startDate && issue.date <= selection.endDate,
  );
  const data = await cachedPeriods("insights", selection, selection.refresh, (records, period) => {
    const periodDates = new Set(records.map((record) => record.date));
    const issues = allIssues.filter((issue) => period === "today"
      ? issue.date === today
      : issue.date !== today && (periodDates.size === 0 || periodDates.has(issue.date)));
    return insightsFor(selection.service, { records, qualityIssues: issues });
  });
  return { meta: responseMeta(selection), data };
}

/** Builds the complete live-day slices for SSE so connected dashboards need no follow-up API requests. */
export async function liveTodayResponses(date = currentDateInIST()) {
  const services = ["all", ...cleanedUsage.services];
  const snapshots = {};
  await Promise.all(services.map(async (service) => {
    const records = cleanedUsage.records.filter((record) =>
      record.date === date && (service === "all" || record.service === service),
    );
    const selection = { service, startDate: date, endDate: date, records, refresh: false };
    const [usage, summary, insights] = await Promise.all([
      usageResponse(selection), summaryResponse(selection), insightsResponse(selection),
    ]);
    snapshots[service] = { usage, summary, insights };
  }));
  return snapshots;
}
