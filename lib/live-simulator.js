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
