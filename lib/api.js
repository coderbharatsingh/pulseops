import { cleanedUsage, currentDateInIST, insightsFor, qualityFor, selectService, splitByToday, summarize } from "./usage.js";

export function jsonError(message, status = 400) {
  return Response.json({ error: { code: status === 400 ? "INVALID_REQUEST" : "INTERNAL_ERROR", message } }, { status });
}

export function getServiceSelection(request) {
  const url = new URL(request.url);
  const requested = url.searchParams.get("service") ?? "all";
  const selection = selectService(requested);
  if (!selection) return { error: jsonError(`Unknown service. Choose one of: ${cleanedUsage.services.join(", ")}.`) };
  return { selection };
}

export function usageResponse(selection) {
  const { service, records } = selection;
  const periods = splitByToday(records);
  return {
    meta: {
      service,
      services: cleanedUsage.services,
      dateRange: cleanedUsage.dateRange,
      totalRecords: records.length,
      sourceRecordCount: cleanedUsage.sourceRecordCount,
    },
    dataQuality: qualityFor(service),
    data: periods,
  };
}

export function summaryResponse(selection) {
  const periods = splitByToday(selection.records);
  return {
    meta: { service: selection.service, dateRange: cleanedUsage.dateRange },
    data: {
      today: summarize(periods.today),
      historical: summarize(periods.historical),
    },
  };
}

export function insightsResponse(selection) {
  const periods = splitByToday(selection.records);
  const today = currentDateInIST();
  const todayIssues = cleanedUsage.qualityIssues.filter((issue) =>
    issue.date === today && (selection.service === "all" || issue.service === selection.service),
  );
  const historicalIssues = cleanedUsage.qualityIssues.filter((issue) =>
    issue.date !== today && (selection.service === "all" || issue.service === selection.service),
  );
  const todayData = {
    records: periods.today,
    qualityIssues: todayIssues,
    quality: { missingValues: periods.today.filter((record) => record.p95_ms == null).length },
  };
  const historicalData = {
    records: periods.historical,
    qualityIssues: historicalIssues,
    quality: { missingValues: periods.historical.filter((record) => record.p95_ms == null).length },
  };
  return {
    meta: { service: selection.service, dateRange: cleanedUsage.dateRange },
    data: {
      today: insightsFor(selection.service, todayData),
      historical: insightsFor(selection.service, historicalData),
    },
  };
}
