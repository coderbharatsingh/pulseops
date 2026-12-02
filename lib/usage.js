import sourceRecords from "../service-usage.json";
import { aggregateByServiceAnalytics, detectInsights } from "./analytics.js";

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
  const sourceDates = records.filter((record) => !record.demo_generated).map((record) => record.date).sort();
  const dates = sourceDates.length ? sourceDates : records.map((record) => record.date).sort();
  return {
    records,
    services,
    dateRange: { min: dates[0] ?? null, max: dates.at(-1) ?? null },
    quality: { duplicatesRemoved, invalidRecords, missingValues },
    qualityIssues,
    sourceRecordCount: input.filter((record) => !record.demo_generated).length,
    liveDemoRecords: input.filter((record) => record.demo_generated || record.demo_updated).length,
  };
}

export let cleanedUsage = cleanUsageData();

export function replaceCleanedUsage(input) {
  cleanedUsage = cleanUsageData(input);
  return cleanedUsage;
}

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

/** Returns the calendar date in the dataset's documented operating timezone. */
export function currentDateInIST(now = new Date()) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now).map(({ type, value }) => [type, value]),
  );
  return `${values.year}-${values.month}-${values.day}`;
}

/** Separates today's records from the historical snapshot using IST calendar boundaries. */
export function splitByToday(records, today = currentDateInIST()) {
  return {
    today: records.filter((record) => record.date === today),
    historical: records.filter((record) => record.date !== today),
  };
}

export function filterByDateRange(records, startDate, endDate) {
  return records.filter((record) => record.date >= startDate && record.date <= endDate);
}

/** Aggregates region-level rows into one decision row per service. */
export function aggregateByService(records) {
  return aggregateByServiceAnalytics(records).sort((left, right) => right.requests - left.requests);
}

export function insightsFor(service = "all", data = cleanedUsage) {
  const records = Array.isArray(data) ? data : data.records;
  const relevantIssues = service === "all"
    ? (data.qualityIssues ?? [])
    : (data.qualityIssues ?? []).filter((issue) => issue.service === service);
  const duplicates = relevantIssues.filter((issue) => issue.type === "duplicate").length;
  const invalid = relevantIssues.filter((issue) => issue.type === "invalid").length;
  const missing = records.filter((record) =>
    (service === "all" || record.service === service) && record.p95_ms == null,
  ).length;
  const dataQualityWarnings = [];
  if (invalid) dataQualityWarnings.push({ severity: "warning", message: `${invalid} invalid record${invalid === 1 ? " was" : "s were"} excluded from calculations.` });
  if (duplicates) dataQualityWarnings.push({ severity: "info", message: `${duplicates} duplicate record${duplicates === 1 ? " was" : "s were"} removed.` });
  if (missing) dataQualityWarnings.push({ severity: "warning", message: `${missing} value${missing === 1 ? " is" : "s are"} missing; missing latency is not treated as zero.` });
  return {
    ...detectInsights(records.filter((record) => service === "all" || record.service === service)),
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

export function qualityForSelection(selection, data = cleanedUsage) {
  const issues = data.qualityIssues.filter((issue) =>
    (selection.service === "all" || issue.service === selection.service) &&
    issue.date >= selection.startDate && issue.date <= selection.endDate,
  );
  return {
    duplicatesRemoved: issues.filter((issue) => issue.type === "duplicate").length,
    invalidRecords: issues.filter((issue) => issue.type === "invalid").length,
    missingValues: selection.records.filter((record) => record.p95_ms == null).length,
  };
}
