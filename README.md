# PulseOps

PulseOps is a service-usage dashboard for an operations lead to review request volume, reliability, and spend across the bundled 30-day dataset.

## Features and stack

- Server-rendered Next.js App Router dashboard with a responsive service filter.
- Three Next.js Route Handler APIs for usage records, summaries, and data-quality insights.
- React, Tailwind CSS, TanStack Query v5, Lucide icons, Vitest, React Testing Library, and ESLint.
- Initial page data is loaded through the API route handlers during server rendering. TanStack Query caches filtered responses for five minutes.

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
- `GET /api/insights` returns data-quality warnings based on the source data. Trend and anomaly arrays remain empty until evidence-backed detection rules are added.

Each endpoint accepts an optional `service` query parameter. Omit it or use `service=all` to include every service. The available service names are returned by `/api/usage`. An unknown service returns HTTP 400 with a consistent `error` response.

Examples:

```text
GET /api/usage
GET /api/summary?service=payments-api
GET /api/insights?service=all
```

Usage data is separated into `data.today` and `data.historical`. This bundled snapshot has no records for the current IST date, so its current-day arrays and totals are empty; the available October data is returned as historical data. The usage response also includes service options, available date coverage, record counts, and data-quality counts.

## Tests

Run `npm test` for the data, API, and dashboard interaction tests. Run `npm run lint` for ESLint. To run a focused suite, use `npm test -- tests/usage.test.js`, `npm test -- tests/api.test.js`, or `npm test -- tests/dashboard.test.jsx`.

## Data notes

The bundled source covers October 1–30, 2026. Service names are normalized to lowercase, exact duplicate records are dropped, and records with invalid numeric values (including negative cost) are excluded from totals. Missing P95 latency is retained as missing and counted; it is never treated as zero.

This is a static snapshot: it has no current-day records or live source to refresh. Date-range filtering, charts, trend/anomaly detection, cache controls, and SSE live updates are not part of this core version. Data-quality insights are reported, while trend and anomaly arrays remain empty rather than presenting unsupported findings.

## Project layout

- `app/` — server-rendered page, providers, and API routes
- `components/` — dashboard, metric, table, quality, and loading UI
- `hooks/` — TanStack Query server-state hooks
- `lib/` — data cleaning, filtering, aggregation, and API helpers
- `tests/` — data, API integration, and dashboard interaction tests
- `service-usage.json` — bundled source dataset

## With more time

I would add date-range filtering and charts, then use the operational insights to show evidence-backed trends over the selected period.

See [SUBMISSION.md](./SUBMISSION.md) for the project submission answers.
