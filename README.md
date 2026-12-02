# PulseOps

PulseOps is a service-usage dashboard for an operations lead to review request volume, reliability, and spend across eight services.

## Features and stack

- Server-rendered Next.js App Router dashboard with service and date-range filters.
- Three Next.js Route Handler APIs for usage records, summaries, and operational insights.
- Daily request and error charts, per-service reliability comparisons, P95 latency proxy trends, and cost charts.
- Automatic operational insights for degrading services, error spikes, unusual costs, and data-quality issues.
- URL-persisted service and date filters, with Today as the default and a two-calendar custom date picker.
- Clearly labeled simulated live activity written to the dataset so the SSE integration can be demonstrated without a telemetry backend.
- React, Tailwind CSS, TanStack Query v5, Recharts, Lucide icons, Vitest, React Testing Library, and ESLint.
- Initial page data is loaded through the API route handlers during server rendering. The browser can refresh data manually or receive full Today snapshots through server-sent events.

## Run locally

Requires Node.js 20.9 or newer.

```bash
npm install && npm run dev
```

Open http://localhost:3000.

No environment variables or `.env` file are required for the bundled static dataset.

To clear the backend's in-memory cache while the development server is running:

```bash
npm run cache:clear
```

If the server uses a different local address, set `PULSEOPS_URL` to its base URL before running the command.

## API

- `GET /api/usage` returns cleaned records and dataset metadata.
- `GET /api/summary` returns request, error-rate, and cost totals.
- `GET /api/insights` returns operational and data-quality findings.
- `GET /api/events` streams source-update and IST day-rollover events.
- `POST /api/cache/clear` clears the in-memory backend cache in development.

The data endpoints accept optional `service`, `startDate`, and `endDate` query parameters. Dates use `YYYY-MM-DD` in India Standard Time. Omit `service` or use `service=all` to include every service. `refresh=true` bypasses the server response cache. Empty periods are not cached. An unknown service, malformed date, or reversed range returns HTTP 400 with a consistent `error` response.

Examples:

```text
GET /api/usage
GET /api/summary?service=payments-api
GET /api/insights?startDate=2026-11-01&endDate=2026-11-15
GET /api/summary?refresh=true
```

Usage data is separated into `data.today` and `data.historical`. The source file contains 30 days of records for eight services, dated November 1–30, 2026. The original sample records were shifted from October to November so the Last 7, Last 15, and Last 30 days filters include data. These dates are for the sample dataset and do not represent newly collected November telemetry. The source file starts without current-day entries; the background job creates them when missing. Custom ranges can navigate beyond the bundled coverage, and ranges without records show an honest empty state. Filter selections are reflected in the URL so they survive refresh; default All services + Today is omitted from the URL. The usage response includes service options, source date coverage, selected dates, source and demo record counts, and data-quality counts.

Server response caching uses a shared Today slice across ranges and keeps historical selections until the next IST midnight. Empty periods are recalculated instead of cached. The browser keeps non-empty TanStack Query responses for five minutes; zero-record responses are immediately stale and removed when no component observes them. When the page or a data endpoint starts the monitor, one sequential background job immediately creates or updates today's rows; later checks run at random intervals between 15 seconds and 5 minutes. It uses the source's request, error, cost, and latency values as a baseline, then persists the result in `service-usage.json`. These entries are simulated demonstration data, not production telemetry. On an update, the server clears the hot cache and sends complete per-service Today usage, summary, and insight snapshots over SSE. The client merges them into cached Today and overlapping date ranges without making follow-up API calls. Changed historical source rows invalidate the cold cache. The stream also sends heartbeats and a single day-rollover event per IST date. Run `npm run cache:clear` while the development server is running to clear its in-memory cache (set `PULSEOPS_URL` if it uses another local address). The cache-clear endpoint is unavailable in production.

## Tests

Run `npm test` for the data, API, and dashboard interaction tests. Run `npm run lint` for ESLint. To run a focused suite, use `npm test -- tests/usage.test.js`, `npm test -- tests/api.test.js`, or `npm test -- tests/dashboard.test.jsx`.

Use `npm run cache:clear` to clear the development server's in-memory backend cache. Set `PULSEOPS_URL` if the server uses another local address. This command is development-only.

## Data notes

The source date coverage is shown on the dashboard and returned by the API. Service names are normalized to lowercase, exact duplicate records are dropped, and records with invalid numeric values (including negative cost) are excluded from totals. Missing P95 latency is retained as missing and counted; it is never treated as zero. P95 values in the source are regional percentiles, not raw latency samples, so combined values are request-weighted averages of those regional P95 values and are labeled as proxies; they are not mathematically exact combined percentiles. Trend and anomaly findings are calculated from observed records; the dashboard only makes a claim when the selected range contains enough observations. The live job is a local demonstration of file updates and SSE behavior, not a production ingestion service.

## Project layout

- `app/` — server-rendered page, providers, and API routes
- `components/` — dashboard, filters, charts, insights, table, quality, and loading UI
- `hooks/` — TanStack Query data hooks and live-update worker integration
- `lib/` — data cleaning, analytics, date helpers, response cache, event bus, and API helpers
- `workers/` — browser worker for the event stream and client-side analytics
- `scripts/` — local backend cache command
- `tests/` — data, cache, events, API integration, and dashboard interaction tests
- `service-usage.json` — bundled source dataset

