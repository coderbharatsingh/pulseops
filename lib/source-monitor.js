import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { appEvents } from "./events.js";
import { memoryCache } from "./cache.js";
import { nextSimulatedSnapshot } from "./live-simulator.js";
import { cleanedUsage, cleanUsageData, currentDateInIST, replaceCleanedUsage } from "./usage.js";

const monitorKey = Symbol.for("pulseops.source-monitor");
const monitor = globalThis[monitorKey] ??= {
  started: false, running: false, digest: null, timer: null,
  rawRecords: [], liveSnapshot: [], liveDate: null, lastUpdatedAt: 0,
};

export function randomSourceCheckDelay(random = Math.random) {
  return 15_000 + Math.min(285_000, Math.floor(random() * 285_001));
}

function sameDayRecords(records, date) {
  return cleanUsageData(records).records.filter((record) => record.date === date);
}

function tickDemoData(now = Date.now(), random = Math.random) {
  const today = currentDateInIST(new Date(now));
  if (monitor.liveDate !== today) {
    monitor.liveDate = today;
    monitor.liveSnapshot = [];
    monitor.lastUpdatedAt = now - 30_000;
  }
  const source = cleanUsageData(monitor.rawRecords);
  const history = source.records.filter((record) => record.date !== today);
  const baselines = history.length ? history : source.records;
  if (baselines.length === 0) return false;

  monitor.liveSnapshot = nextSimulatedSnapshot(
    baselines,
    monitor.liveSnapshot,
    today,
    now - monitor.lastUpdatedAt,
    random,
  );
  monitor.lastUpdatedAt = now;
  return true;
}

async function checkSourceFile() {
  if (monitor.running) return;
  monitor.running = true;
  try {
    const contents = await readFile(join(process.cwd(), "service-usage.json"));
    const digest = createHash("sha256").update(contents).digest("hex");
    let sourceTodayChanged = false;
    let historicalChanged = false;

    if (monitor.digest === null || monitor.digest !== digest) {
      const rawRecords = JSON.parse(contents.toString("utf8"));
      const oldToday = sameDayRecords(monitor.rawRecords, currentDateInIST());
      const newToday = sameDayRecords(rawRecords, currentDateInIST());
      const oldHistory = cleanUsageData(monitor.rawRecords).records.filter((record) => record.date !== currentDateInIST());
      const newHistory = cleanUsageData(rawRecords).records.filter((record) => record.date !== currentDateInIST());
      sourceTodayChanged = JSON.stringify(oldToday) !== JSON.stringify(newToday);
      historicalChanged = monitor.digest !== null && JSON.stringify(oldHistory) !== JSON.stringify(newHistory);
      monitor.rawRecords = rawRecords;
      monitor.digest = digest;
    }

    const today = currentDateInIST();
    if (tickDemoData()) {
      // Generated rows are isolated by the demo-live region and explicitly labeled in API metadata.
      replaceCleanedUsage([...monitor.rawRecords, ...monitor.liveSnapshot]);
      memoryCache.deleteByPrefix("hot:");
      appEvents.emit("data-updated", {
        date: today,
        updatedAt: new Date().toISOString(),
        simulated: true,
      });
    } else if (sourceTodayChanged) {
      replaceCleanedUsage(monitor.rawRecords);
      memoryCache.deleteByPrefix("hot:");
      appEvents.emit("data-updated", { date: today, updatedAt: new Date().toISOString(), simulated: false });
    }

    if (historicalChanged) {
      memoryCache.deleteByPrefix("cold:");
      if (!monitor.liveSnapshot.length) replaceCleanedUsage(monitor.rawRecords);
    }
  } catch (error) {
    console.error("PulseOps source check failed:", error.message);
  } finally {
    monitor.running = false;
    if (monitor.started) {
      monitor.timer = setTimeout(checkSourceFile, randomSourceCheckDelay());
      monitor.timer.unref?.();
    }
  }
}

/** Starts one sequential job that checks the source and advances demo live rows every 15s–5m. */
export function ensureSourceMonitorStarted() {
  if (monitor.started || process.env.NODE_ENV === "test") return;
  monitor.started = true;
  void checkSourceFile();
}
