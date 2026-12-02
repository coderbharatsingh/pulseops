const sum = (records, key) => records.reduce((total, record) => total + (Number(record[key]) || 0), 0);

function groupByServiceDate(records) {
  const groups = new Map();
  for (const record of records) {
    const key = `${record.service}\u0000${record.date}`;
    let group = groups.get(key);
    if (!group) {
      group = { service: record.service, date: record.date, requests: 0, errors: 0, cost: 0, p95Weighted: 0, p95Weight: 0 };
      groups.set(key, group);
    }
    group.requests += record.requests;
    group.errors += record.errors;
    group.cost += record.cost_usd;
    if (record.p95_ms != null && Number.isFinite(record.p95_ms)) {
      // Region-level p95 values cannot be merged into a true global percentile without raw samples.
      // A request-weighted mean is a transparent trend proxy, not a recomputed percentile.
      group.p95Weighted += record.p95_ms * record.requests;
      group.p95Weight += record.requests;
    }
  }
  return [...groups.values()].map((group) => ({
    ...group,
    errorRate: group.requests ? group.errors / group.requests * 100 : 0,
    p95_ms: group.p95Weight ? group.p95Weighted / group.p95Weight : null,
  }));
}

export function filterUsageRecords(records, { service = "all", startDate, endDate }) {
  const selected = service.trim().toLowerCase();
  return records.filter((record) =>
    (selected === "all" || record.service === selected) &&
    record.date >= startDate && record.date <= endDate,
  );
}

export function aggregateDaily(records) {
  return groupByServiceDate(records)
    .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service))
    .reduce((days, row) => {
      const day = days.at(-1);
      if (day?.date === row.date) {
        day.requests += row.requests;
        day.errors += row.errors;
      } else days.push({ date: row.date, requests: row.requests, errors: row.errors });
      return days;
    }, []);
}

export function aggregateByServiceAnalytics(records) {
  const grouped = new Map();
  for (const row of groupByServiceDate(records)) {
    let service = grouped.get(row.service);
    if (!service) {
      service = { service: row.service, requests: 0, errors: 0, cost: 0, days: new Set(), p95Weighted: 0, p95Weight: 0 };
      grouped.set(row.service, service);
    }
    service.requests += row.requests;
    service.errors += row.errors;
    service.cost += row.cost;
    service.days.add(row.date);
    if (row.p95_ms != null) {
      service.p95Weighted += row.p95_ms * row.requests;
      service.p95Weight += row.requests;
    }
  }
  return [...grouped.values()].map((row) => ({
    service: row.service,
    requests: row.requests,
    errors: row.errors,
    errorRate: row.requests ? row.errors / row.requests * 100 : 0,
    cost: Math.round((row.cost + Number.EPSILON) * 100) / 100,
    daysReported: row.days.size,
    p95_ms: row.p95Weight ? row.p95Weighted / row.p95Weight : null,
  }));
}

export function buildChartData(records) {
  const serviceDays = groupByServiceDate(records);
  const dates = [...new Set(records.map((row) => row.date))].sort();
  const services = [...new Set(records.map((row) => row.service))].sort();
  const daily = aggregateDaily(records);
  const errorRateByService = aggregateByServiceAnalytics(records)
    .sort((a, b) => b.errorRate - a.errorRate);
  const costByService = aggregateByServiceAnalytics(records)
    .sort((a, b) => b.cost - a.cost);
  const byDateService = new Map(serviceDays.map((row) => [`${row.date}\u0000${row.service}`, row]));
  const latencyTrends = dates.map((date) => {
    const point = { date };
    for (const service of services) point[service] = byDateService.get(`${date}\u0000${service}`)?.p95_ms ?? null;
    return point;
  });
  return { daily, errorRateByService, latencyTrends, costByService, services };
}

function windowMetrics(records, startDate, endDate) {
  const selected = records.filter((row) => row.date >= startDate && row.date <= endDate);
  const requests = sum(selected, "requests");
  const errors = sum(selected, "errors");
  const latencyRows = selected.filter((row) => row.p95_ms != null);
  const latencyWeight = sum(latencyRows, "requests");
  return {
    requests,
    errors,
    errorRate: requests ? errors / requests * 100 : 0,
    p95: latencyWeight ? latencyRows.reduce((total, row) => total + row.p95_ms * row.requests, 0) / latencyWeight : null,
    cost: sum(selected, "cost_usd"),
  };
}

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Detects only conservative, baseline-backed trends; short ranges produce no trend claims. */
export function detectInsights(records) {
  const dates = [...new Set(records.map((row) => row.date))].sort();
  if (dates.length < 15) return { degradingServices: [], errorSpikes: [], costAnomalies: [] };
  const endDate = dates.at(-1);
  const recentStart = addDays(endDate, -6);
  const baselineStart = addDays(endDate, -13);
  const baselineEnd = addDays(endDate, -7);
  const services = [...new Set(records.map((row) => row.service))];
  const degradingServices = [];
  const errorSpikes = [];
  const costAnomalies = [];

  for (const service of services) {
    const serviceRows = records.filter((row) => row.service === service);
    const dailyRows = groupByServiceDate(serviceRows).sort((a, b) => a.date.localeCompare(b.date));
    const recent = windowMetrics(serviceRows, recentStart, endDate);
    const baseline = windowMetrics(serviceRows, baselineStart, baselineEnd);
    const rateIncrease = recent.errorRate - baseline.errorRate;
    const latencyIncrease = recent.p95 != null && baseline.p95 > 0 ? (recent.p95 - baseline.p95) / baseline.p95 : 0;
    if ((rateIncrease >= 0.2 || latencyIncrease >= 0.2) && baseline.requests > 0) {
      degradingServices.push({
        service,
        severity: rateIncrease >= 0.75 || latencyIncrease >= 0.5 ? "critical" : "warning",
        description: rateIncrease >= 0.2
          ? `Error rate rose ${rateIncrease.toFixed(2)} percentage points in the latest 7 days.`
          : `Request-weighted reported P95 rose ${(latencyIncrease * 100).toFixed(0)}% in the latest 7 days.`,
        metric: { currentErrorRate: recent.errorRate, baselineErrorRate: baseline.errorRate, currentP95: recent.p95, baselineP95: baseline.p95 },
        suggestedAction: "Review recent deployments and service dependencies.",
      });
    }

    const recentDaily = dailyRows.filter((row) => row.date >= recentStart && row.date <= endDate);
    for (const day of recentDaily) {
      const prior = serviceRows.filter((row) => row.date >= addDays(day.date, -7) && row.date < day.date);
      const priorDayCount = new Set(prior.map((row) => row.date)).size;
      if (priorDayCount < 4) continue;
      const priorMetrics = windowMetrics(prior, addDays(day.date, -7), addDays(day.date, -1));
      const dayRate = day.requests ? day.errors / day.requests * 100 : 0;
      const averageDailyErrors = priorMetrics.errors / priorDayCount;
      if (dayRate - priorMetrics.errorRate >= 0.5 && day.errors >= averageDailyErrors * 2) {
        errorSpikes.push({
          service,
          date: day.date,
          severity: dayRate - priorMetrics.errorRate >= 1 ? "critical" : "warning",
          description: `Error rate reached ${dayRate.toFixed(2)}%, above the prior 7-day average of ${priorMetrics.errorRate.toFixed(2)}%.`,
          metric: { currentErrorRate: dayRate, baselineErrorRate: priorMetrics.errorRate, errors: day.errors },
          suggestedAction: "Check the service logs and upstream dependencies for this date.",
        });
      }
    }

    const dailyCosts = dailyRows.filter((row) => row.date < endDate && row.date >= addDays(endDate, -14)).map((row) => row.cost);
    if (dailyCosts.length >= 7) {
      const mean = dailyCosts.reduce((a, b) => a + b, 0) / dailyCosts.length;
      const variance = dailyCosts.reduce((total, value) => total + (value - mean) ** 2, 0) / dailyCosts.length;
      const latestCost = dailyRows.filter((row) => row.date === endDate).reduce((total, row) => total + row.cost, 0);
      if (latestCost > mean + 2 * Math.sqrt(variance) && latestCost > mean * 1.5) {
        costAnomalies.push({
          service,
          date: endDate,
          severity: latestCost > mean * 2 ? "critical" : "warning",
          description: `Daily cost ${latestCost.toFixed(2)} USD is unusually high versus the recent ${mean.toFixed(2)} USD average.`,
          metric: { currentCost: latestCost, baselineCost: mean },
          suggestedAction: "Check for unexpected workload or resource consumption.",
        });
      }
    }
  }
  return { degradingServices, errorSpikes, costAnomalies };
}

/** Runs trend detection independently for today's live rows and historical source rows. */
export function detectInsightsByPeriod(records, today) {
  const historical = detectInsights(records.filter((record) => record.date !== today));
  const current = detectInsights(records.filter((record) => record.date === today));
  return {
    degradingServices: [...historical.degradingServices, ...current.degradingServices],
    errorSpikes: [...historical.errorSpikes, ...current.errorSpikes],
    costAnomalies: [...historical.costAnomalies, ...current.costAnomalies],
  };
}
