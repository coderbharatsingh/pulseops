import sourceRecords from "../service-usage.json";

const numericFields = ["requests", "errors", "cost_usd"];
const optionalNumericFields = ["p95_ms"];

function normalizedRecord(record) {
  return { ...record, service: typeof record.service === "string" ? record.service.trim().toLowerCase() : "" };
}

function recordKey(record) {
  return JSON.stringify(
    Object.keys(record)
      .sort()
      .map((key) => [key, record[key]]),
  );
}

/** Cleans the bundled dataset once per process and keeps auditable quality counts. */
export function cleanUsageData(input = sourceRecords) {
  const seen = new Set();
  const records = [];
  const qualityIssues = [];
  let duplicatesRemoved = 0;
  let invalidRecords = 0;
  let missingValues = 0;

  for (const original of input) {
    const record = normalizedRecord(original);
    for (const value of Object.values(original)) {
      if (value === null || value === undefined || value === "") missingValues += 1;
    }

    const key = recordKey(record);
    if (seen.has(key)) {
      duplicatesRemoved += 1;
      qualityIssues.push({ type: "duplicate", service: record.service, date: record.date });
      continue;
    }
    seen.add(key);

    const hasInvalidNumber = [...numericFields, ...optionalNumericFields].some((field) => {
      const value = record[field];
      if (optionalNumericFields.includes(field) && (value === null || value === undefined)) return false;
      return typeof value !== "number" || !Number.isFinite(value) || value < 0;
    });
    const hasInvalidCounts = record.errors > record.requests;
    const hasInvalidDate = !/^\d{4}-\d{2}-\d{2}$/.test(record.date ?? "") || Number.isNaN(Date.parse(`${record.date}T00:00:00Z`));
    const hasInvalidService = !record.service;

    if (hasInvalidNumber || hasInvalidCounts || hasInvalidDate || hasInvalidService) {
      invalidRecords += 1;
      qualityIssues.push({ type: "invalid", service: record.service || null, date: record.date || null });
      continue;
    }

    records.push(record);
  }

  const services = [...new Set(records.map((record) => record.service))].sort();
  const dates = records.map((record) => record.date).sort();
  return {
    records,
    services,
    dateRange: { min: dates[0] ?? null, max: dates.at(-1) ?? null },
    quality: { duplicatesRemoved, invalidRecords, missingValues },
    qualityIssues,
    sourceRecordCount: input.length,
  };
}

export const cleanedUsage = cleanUsageData();

export function selectService(service = "all", data = cleanedUsage) {
  const selected = service.trim().toLowerCase() || "all";
  if (selected === "all") return { service: "all", records: data.records };
  if (!data.services.includes(selected)) return null;
  return { service: selected, records: data.records.filter((record) => record.service === selected) };
}

export function summarize(records) {
  const totalRequests = records.reduce((sum, record) => sum + record.requests, 0);
  const totalErrors = records.reduce((sum, record) => sum + record.errors, 0);
  const totalCost = records.reduce((sum, record) => sum + record.cost_usd, 0);
  return {
    totalRequests,
    totalErrors,
    errorRate: totalRequests === 0 ? 0 : (totalErrors / totalRequests) * 100,
    totalCost: Math.round((totalCost + Number.EPSILON) * 100) / 100,
  };
}

export function insightsFor(service = "all", data = cleanedUsage) {
  const relevantIssues = service === "all"
    ? data.qualityIssues
    : data.qualityIssues.filter((issue) => issue.service === service);
  const duplicates = relevantIssues.filter((issue) => issue.type === "duplicate").length;
  const invalid = relevantIssues.filter((issue) => issue.type === "invalid").length;
  // Include missing values even when their row is otherwise retained in the cleaned records.
  const sourceMissingByService = data.records.filter((record) =>
    (service === "all" || record.service === service) && record.p95_ms == null,
  ).length;
  const missing = service === "all" ? data.quality.missingValues : sourceMissingByService;
  const dataQualityWarnings = [];
  if (invalid) dataQualityWarnings.push({ severity: "warning", message: `${invalid} invalid record${invalid === 1 ? " was" : "s were"} excluded from calculations.` });
  if (duplicates) dataQualityWarnings.push({ severity: "info", message: `${duplicates} duplicate record${duplicates === 1 ? " was" : "s were"} removed.` });
  if (missing) dataQualityWarnings.push({ severity: "warning", message: `${missing} value${missing === 1 ? " is" : "s are"} missing; missing latency is not treated as zero.` });
  return {
    degradingServices: [],
    errorSpikes: [],
    costAnomalies: [],
    dataQualityWarnings,
  };
}

export function qualityFor(service = "all", data = cleanedUsage) {
  const relevantIssues = service === "all"
    ? data.qualityIssues
    : data.qualityIssues.filter((issue) => issue.service === service);
  const records = service === "all"
    ? data.records
    : data.records.filter((record) => record.service === service);
  return {
    duplicatesRemoved: relevantIssues.filter((issue) => issue.type === "duplicate").length,
    invalidRecords: relevantIssues.filter((issue) => issue.type === "invalid").length,
    missingValues: records.reduce((count, record) => count + (record.p95_ms == null ? 1 : 0), 0),
  };
}
