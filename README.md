# PulseOps

PulseOps is a service-usage dashboard for an operations lead to review request volume, reliability, and spend across the bundled 30-day dataset.

## Features and stack

- Server-rendered Next.js App Router dashboard with service and date-range filters.
- Three Next.js Route Handler APIs for usage records, summaries, and data-quality insights.
- Daily request and error charts, per-service reliability comparisons, P95 latency proxy trends, and cost charts.
- Automatic operational insights for degrading services, error spikes, unusual costs, and data-quality issues.
- React, Tailwind CSS, TanStack Query v5, Recharts, Lucide icons, Vitest, React Testing Library, and ESLint.
- Initial page data is loaded through the API route handlers during server rendering. The browser can refresh the data manually or receive server-sent events when the source changes.

## Run locally

Requires Node.js 20.9 or newer.

```bash
npm install && npm run dev
```

Open http://localhost:3000.

No environment variables or `.env` file are required for the bundled static dataset.

## API

- `GET /api/usage` returns cleaned records and dataset metadata.
- `GET /api/summary` returns request, error-rate, and cost totals.
- `GET /api/insights` returns operational and data-quality findings.
- `GET /api/events` streams source-update and IST day-rollover events.

The data endpoints accept optional `service`, `startDate`, and `endDate` query parameters. Dates use `YYYY-MM-DD` in India Standard Time. Omit `service` or use `service=all` to include every service. `refresh=true` bypasses the server response cache. An unknown service, malformed date, or reversed range returns HTTP 400 with a consistent `error` response.

Examples:

```text
GET /api/usage
GET /api/summary?service=payments-api
GET /api/insights?startDate=2026-10-01&endDate=2026-10-15
GET /api/summary?refresh=true
```

Usage data is separated into `data.today` and `data.historical`. The bundled snapshot covers October 1–30, 2026 and has no current-day source rows. Today uses the real current IST date; when the background job starts, its clearly labeled demo rows appear in that period. Last 7/15/30 days use the latest source snapshot date as their anchor. Custom ranges are limited to source coverage. The usage response includes service options, available and selected date ranges, source and demo record counts, and data-quality counts.

Server response caching uses short-lived entries for current-day selections and keeps historical selections until the next IST midnight. One sequential background job checks the source file and advances a clearly labeled demo-live row for each service every 15 seconds to 5 minutes. Demo values use observed request, error, cost, and latency rates; they never alter the bundled JSON. It invalidates today's cache and emits `data-updated`; changed historical source rows invalidate the cold cache. The event stream also sends heartbeats and a single day-rollover event per IST date. The UI labels the simulated activity so it is not mistaken for source data.

## Tests

Run `npm test` for the data, API, and dashboard interaction tests. Run `npm run lint` for ESLint. To run a focused suite, use `npm test -- tests/usage.test.js`, `npm test -- tests/api.test.js`, or `npm test -- tests/dashboard.test.jsx`.

## Data notes

The bundled source covers October 1–30, 2026. Service names are normalized to lowercase, exact duplicate records are dropped, and records with invalid numeric values (including negative cost) are excluded from totals. Missing P95 latency is retained as missing and counted; it is never treated as zero. P95 values in the source are regional percentiles, not raw latency samples, so combined values are request-weighted averages of those regional P95 values and are labeled as proxies; they are not mathematically exact combined percentiles. Trend and anomaly findings are calculated from observed records; the dashboard only makes a claim when the selected range contains enough observations.

## Project layout

- `app/` — server-rendered page, providers, and API routes
- `components/` — dashboard, filters, charts, insights, table, quality, and loading UI
- `hooks/` — TanStack Query data hooks and live-update worker integration
- `lib/` — data cleaning, analytics, date helpers, response cache, event bus, and API helpers
- `workers/` — browser worker for the event stream and client-side analytics
- `tests/` — data, cache, events, API integration, and dashboard interaction tests
- `service-usage.json` — bundled source dataset

