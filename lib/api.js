import { cleanedUsage, insightsFor, qualityFor, selectService, summarize } from "./usage.js";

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
  return {
    meta: {
      service,
      services: cleanedUsage.services,
      dateRange: cleanedUsage.dateRange,
      totalRecords: records.length,
      sourceRecordCount: cleanedUsage.sourceRecordCount,
    },
    dataQuality: qualityFor(service),
    data: { records },
  };
}

export function summaryResponse(selection) {
  return {
    meta: { service: selection.service, dateRange: cleanedUsage.dateRange },
    data: summarize(selection.records),
  };
}

export function insightsResponse(selection) {
  return {
    meta: { service: selection.service, dateRange: cleanedUsage.dateRange },
    data: insightsFor(selection.service),
  };
}
