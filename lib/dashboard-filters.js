import { quickRange } from "./date-range.js";

const rangeKeys = new Set(["today", "7", "15", "30", "custom"]);

/** Resolves URL filters before SSR so the rendered data and controls match after refresh. */
export function dashboardFiltersFromParams(params = {}, coverage, now = new Date()) {
  const service = typeof params.service === "string" ? params.service : "all";
  const requestedPreset = typeof params.range === "string" && rangeKeys.has(params.range) ? params.range : null;
  const hasDateParam = params.startDate !== undefined || params.endDate !== undefined;
  const preset = requestedPreset ?? (hasDateParam ? "custom" : "today");

  if (preset === "today") return { service, preset, range: quickRange("today", coverage, now) };

  if (preset !== "custom" && requestedPreset) {
    const defaultRange = quickRange(preset, coverage, now);
    return {
      service,
      preset,
      range: typeof params.startDate === "string" && typeof params.endDate === "string"
        ? { startDate: params.startDate, endDate: params.endDate }
        : defaultRange,
    };
  }

  if (preset === "custom" || hasDateParam) {
    const today = quickRange("today", coverage, now);
    return {
      service,
      preset: "custom",
      range: {
        startDate: typeof params.startDate === "string" ? params.startDate : today.startDate,
        endDate: typeof params.endDate === "string" ? params.endDate : today.endDate,
      },
    };
  }

  return { service, preset, range: quickRange(preset, coverage, now) };
}

/** Keeps only non-default dashboard selections in the browser URL. */
export function dashboardFilterUrl(currentUrl, { service, preset, range }, now = new Date()) {
  const url = new URL(currentUrl);
  for (const key of ["service", "range", "startDate", "endDate"]) url.searchParams.delete(key);

  const defaultToday = quickRange("today", null, now);
  const isDefault = service === "all" && preset === "today" &&
    range.startDate === defaultToday.startDate && range.endDate === defaultToday.endDate;
  if (!isDefault) {
    if (service !== "all") url.searchParams.set("service", service);
    if (preset !== "today") url.searchParams.set("range", preset);
    if (preset !== "today") {
      url.searchParams.set("startDate", range.startDate);
      url.searchParams.set("endDate", range.endDate);
    }
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
