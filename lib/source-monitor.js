import { createHash } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { appEvents } from "./events.js";
import { memoryCache } from "./cache.js";
import { advanceTodayRecords } from "./live-simulator.js";
import { liveTodayResponses } from "./api.js";
import { cleanedUsage, cleanUsageData, currentDateInIST, replaceCleanedUsage } from "./usage.js";

const monitorKey = Symbol.for("pulseops.source-monitor");
const monitor = globalThis[monitorKey] ??= {
  version: "persisted-today-v4", started: false, running: false, digest: null, timer: null,
  rawRecords: [], liveDate: null, lastUpdatedAt: 0,
};

export function randomSourceCheckDelay(random = Math.random) {
  return 15_000 + Math.min(285_000, Math.floor(random() * 285_001));
}

function sameDayRecords(records, date) {
  return cleanUsageData(records).records.filter((record) => record.date === date);
}

function serializeDataset(records, originalText) {
  const lines = originalText.trim().split(/\r?\n/);
  if (lines.length === 1) return `${JSON.stringify(records)}\n`;
  const compactRows = lines.slice(1, -1).filter((line) => line.trim().startsWith("{"));
  if (compactRows.length > 0 && compactRows.length >= lines.length - 3) {
    return `[\n${records.map((record) => `  ${JSON.stringify(record)}`).join(",\n")}\n]\n`;
  }
  return `${JSON.stringify(records, null, 2)}\n`;
}

async function persistDataset(filePath, records, originalText) {
  const output = serializeDataset(records, originalText);
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await writeFile(tempPath, output, "utf8");
  await rename(tempPath, filePath);
  return output;
}

async function checkSourceFile() {
  if (monitor.running) return;
  monitor.running = true;
  try {
    const filePath = join(process.cwd(), "service-usage.json");
    const contents = await readFile(filePath, "utf8");
    const digest = createHash("sha256").update(contents).digest("hex");
    const today = currentDateInIST();
    let sourceLoaded = false;
    let sourceChanged = false;
    let sourceTodayChanged = false;
    let historicalChanged = false;

    if (monitor.digest === null || monitor.digest !== digest) {
      const fromDisk = JSON.parse(contents);
      sourceLoaded = monitor.digest === null;
      if (monitor.digest !== null) {
        sourceChanged = true;
        sourceTodayChanged = JSON.stringify(sameDayRecords(monitor.rawRecords, today)) !==
          JSON.stringify(sameDayRecords(fromDisk, today));
        const previousHistory = cleanUsageData(monitor.rawRecords).records.filter((record) => record.date !== today);
        const updatedHistory = cleanUsageData(fromDisk).records.filter((record) => record.date !== today);
        historicalChanged = JSON.stringify(previousHistory) !== JSON.stringify(updatedHistory);
      }
      monitor.rawRecords = fromDisk;
      monitor.digest = digest;
    }

    const now = Date.now();
    if (monitor.liveDate !== today) {
      monitor.liveDate = today;
      monitor.lastUpdatedAt = now - 30_000;
    }
    const elapsedMs = now - monitor.lastUpdatedAt;
    const advancedRecords = advanceTodayRecords(monitor.rawRecords, today, elapsedMs);
    const rowsChanged = JSON.stringify(advancedRecords) !== JSON.stringify(monitor.rawRecords);

    if (rowsChanged) {
      const output = await persistDataset(filePath, advancedRecords, contents);
      monitor.rawRecords = advancedRecords;
      monitor.digest = createHash("sha256").update(output).digest("hex");
      replaceCleanedUsage(advancedRecords);
      memoryCache.deleteByPrefix("hot:");
      const updatedAt = new Date().toISOString();
      const todayByService = await liveTodayResponses(today);
      appEvents.emit("data-updated", { date: today, updatedAt, simulated: true, todayByService });
    } else if (sourceChanged || sourceLoaded) {
      replaceCleanedUsage(monitor.rawRecords);
      if (sourceTodayChanged) {
        memoryCache.deleteByPrefix("hot:");
        const updatedAt = new Date().toISOString();
        const todayByService = await liveTodayResponses(today);
        appEvents.emit("data-updated", { date: today, updatedAt, simulated: false, todayByService });
      }
    } else if (monitor.digest !== null && cleanedUsage.records.length === 0) {
      replaceCleanedUsage(monitor.rawRecords);
    }

    if (historicalChanged) memoryCache.deleteByPrefix("cold:");
    monitor.lastUpdatedAt = now;
  } catch (error) {
    console.error("PulseOps source update failed:", error.stack ?? error);
  } finally {
    monitor.running = false;
    if (monitor.started) {
      monitor.timer = setTimeout(checkSourceFile, randomSourceCheckDelay());
      monitor.timer.unref?.();
    }
  }
}

/** Persists today's simulated service rows every 15 seconds to 5 minutes, without overlapping jobs. */
export function ensureSourceMonitorStarted() {
  if (process.env.NODE_ENV === "test") return Promise.resolve();
  if (monitor.version !== "persisted-today-v4") {
    clearTimeout(monitor.timer);
    monitor.version = "persisted-today-v4";
    monitor.started = false;
    monitor.running = false;
    monitor.digest = null;
    monitor.rawRecords = [];
    monitor.liveDate = null;
    monitor.lastUpdatedAt = 0;
    monitor.readyPromise = undefined;
  }
  if (monitor.started) return monitor.readyPromise ?? Promise.resolve();
  monitor.started = true;
  monitor.readyPromise = checkSourceFile();
  return monitor.readyPromise;
}
