import { memoryCache, millisecondsUntilNextISTMidnight } from "./cache.js";
import { emitDayRolledOver } from "./events.js";
import { currentDateInIST, splitByToday } from "./usage.js";

const TODAY_TTL_MS = 300_000;

function makeKey(period, apiType, selection) {
  return `${period}:${apiType}:${selection.service}:${selection.startDate}:${selection.endDate}`;
}

/** Caches hot and cold period calculations separately so today's changes do not evict history. */
export async function cachedPeriods(apiType, selection, refresh, calculate) {
  const periods = splitByToday(selection.records, currentDateInIST());
  const coldDate = currentDateInIST();
  const cold = await memoryCache.getOrSet(
    makeKey("cold", apiType, selection),
    millisecondsUntilNextISTMidnight(),
    () => calculate(periods.historical, "historical"),
    {
      refresh,
      onExpire: () => emitDayRolledOver(currentDateInIST(), coldDate),
    },
  );
  const today = await memoryCache.getOrSet(
    makeKey("hot", apiType, selection),
    TODAY_TTL_MS,
    () => calculate(periods.today, "today"),
    { refresh },
  );
  return { today, historical: cold };
}

export const todayCacheTtlMs = TODAY_TTL_MS;
