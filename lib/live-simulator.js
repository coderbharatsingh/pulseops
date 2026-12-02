function cleanSimulationRecords(sourceRecords) {
  const seen = new Set();
  const records = [];
  for (const source of sourceRecords) {
    if (!source || typeof source !== "object") continue;
    const record = { ...source, service: typeof source.service === "string" ? source.service.trim().toLowerCase() : "" };
    const hasBadNumber = ["requests", "errors", "cost_usd"].some((key) => typeof record[key] !== "number" || !Number.isFinite(record[key]) || record[key] < 0) ||
      (record.p95_ms != null && (typeof record.p95_ms !== "number" || !Number.isFinite(record.p95_ms) || record.p95_ms < 0));
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(record.date ?? "") && !Number.isNaN(Date.parse(`${record.date}T00:00:00Z`));
    if (!record.service || !validDate || hasBadNumber || record.errors > record.requests) continue;
    const key = JSON.stringify(Object.keys(record).sort().map((name) => [name, record[name]]));
    if (seen.has(key)) continue;
    seen.add(key);
    records.push(record);
  }
  return { records, services: [...new Set(records.map((record) => record.service))].sort() };
}

function groupServiceBaselines(records) {
  const latestDateByService = new Map();
  for (const record of records) {
    const latest = latestDateByService.get(record.service);
    if (!latest || record.date > latest) latestDateByService.set(record.service, record.date);
  }

  const grouped = new Map();
  for (const record of records) {
    if (record.date !== latestDateByService.get(record.service)) continue;
    const baseline = grouped.get(record.service) ?? {
      service: record.service, requests: 0, errors: 0, cost_usd: 0, p95Weighted: 0, p95Weight: 0,
    };
    baseline.requests += record.requests;
    baseline.errors += record.errors;
    baseline.cost_usd += record.cost_usd;
    if (record.p95_ms != null) {
      baseline.p95Weighted += record.p95_ms * record.requests;
      baseline.p95Weight += record.requests;
    }
    grouped.set(record.service, baseline);
  }
  return [...grouped.values()].map((record) => ({
    ...record,
    p95_ms: record.p95Weight ? record.p95Weighted / record.p95Weight : null,
  }));
}

/** Builds clearly marked demo readings using observed rates, without modifying source-file rows. */
export function nextSimulatedSnapshot(sourceRecords, existingSnapshot, date, elapsedMs, random = Math.random) {
  const existingByService = new Map(existingSnapshot.map((record) => [record.service, record]));
  return groupServiceBaselines(sourceRecords).map((baseline) => {
    const previous = existingByService.get(baseline.service);
    const seconds = Math.max(15, elapsedMs / 1000);
    const requests = Math.max(1, Math.round(baseline.requests / 86_400 * seconds * (0.75 + random() * 0.5)));
    const baselineErrorRate = baseline.requests ? baseline.errors / baseline.requests : 0;
    const errors = Math.min(requests, Math.round(requests * baselineErrorRate * (0.8 + random() * 0.4)));
    const costPerRequest = baseline.requests ? baseline.cost_usd / baseline.requests : 0;
    const p95Jitter = 0.95 + random() * 0.1;
    return {
      date,
      service: baseline.service,
      region: "demo-live",
      requests: (previous?.requests ?? 0) + requests,
      errors: (previous?.errors ?? 0) + errors,
      p95_ms: baseline.p95_ms == null ? null : Math.max(0, Math.round(baseline.p95_ms * p95Jitter)),
      cost_usd: Math.round(((previous?.cost_usd ?? 0) + requests * costPerRequest) * 100) / 100,
      demo_generated: true,
    };
  });
}

function aggregateRows(records) {
  return records.reduce((total, record) => ({
    requests: total.requests + record.requests,
    errors: total.errors + record.errors,
    cost_usd: total.cost_usd + record.cost_usd,
    p95Weighted: total.p95Weighted + (record.p95_ms == null ? 0 : record.p95_ms * record.requests),
    p95Weight: total.p95Weight + (record.p95_ms == null ? 0 : record.requests),
  }), { requests: 0, errors: 0, cost_usd: 0, p95Weighted: 0, p95Weight: 0 });
}

function getBaseline(records, service, region) {
  const serviceRows = records.filter((record) => record.service === service);
  const regionalRows = serviceRows.filter((record) => record.region === region);
  const candidates = regionalRows.length ? regionalRows : serviceRows;
  const latestDate = candidates.reduce((latest, record) => record.date > latest ? record.date : latest, "");
  const latestRows = candidates.filter((record) => record.date === latestDate);
  return latestRows.length ? aggregateRows(latestRows) : null;
}

function advanceRow(record, baseline, elapsedMs, random) {
  if (!baseline?.requests) return record;
  const seconds = Math.max(15, elapsedMs / 1000);
  const requests = Math.max(1, Math.round(baseline.requests / 86_400 * seconds * (0.75 + random() * 0.5)));
  const baselineErrorRate = baseline.errors / baseline.requests;
  const errors = Math.min(requests, Math.round(requests * baselineErrorRate * (0.8 + random() * 0.4)));
  const costPerRequest = baseline.cost_usd / baseline.requests;
  const nextRecord = {
    ...record,
    requests: record.requests + requests,
    errors: record.errors + errors,
    cost_usd: Math.round((record.cost_usd + requests * costPerRequest) * 100) / 100,
  };
  if (record.p95_ms != null) nextRecord.p95_ms = Math.max(0, Math.round(record.p95_ms * (0.95 + random() * 0.1)));
  if (!record.demo_generated) nextRecord.demo_updated = true;
  return nextRecord;
}

/** Updates today's existing rows in place or appends a simulated row for missing services. */
export function advanceTodayRecords(sourceRecords, date, elapsedMs, random = Math.random) {
  const cleaned = cleanSimulationRecords(sourceRecords);
  const baselines = cleaned.records.filter((record) => record.date !== date && !record.demo_generated && !record.demo_updated);
  const todayServices = new Set(cleaned.records.filter((record) => record.date === date).map((record) => record.service));
  const updated = sourceRecords.map((record) => {
    const service = typeof record.service === "string" ? record.service.trim().toLowerCase() : "";
    if (record.date !== date || !service || typeof record.requests !== "number" || typeof record.errors !== "number" || typeof record.cost_usd !== "number") return record;
    const baseline = getBaseline(baselines, service, record.region);
    return advanceRow(record, baseline, elapsedMs, random);
  });

  const missingServices = cleaned.services.filter((service) => !todayServices.has(service));
  if (missingServices.length === 0 || baselines.length === 0) return updated;
  const additions = nextSimulatedSnapshot(
    baselines.filter((record) => missingServices.includes(record.service)),
    [],
    date,
    elapsedMs,
    random,
  );
  return [...updated, ...additions];
}
