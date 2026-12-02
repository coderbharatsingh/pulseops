# PulseOps

PulseOps is a small service-usage dashboard for reviewing requests, reliability, and cost across the available dataset.

## Run locally

Requires Node.js 20.9 or newer.

```bash
npm install && npm run dev
```

Open http://localhost:3000.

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

## Tests

Run `npm test` for the data, API, and dashboard interaction tests. Run `npm run lint` for ESLint.

## Data notes

The bundled source covers October 1–30, 2026. Service names are normalized to lowercase, exact duplicate records are dropped, and records with invalid numeric values (including negative cost) are excluded from totals. Missing P95 latency is retained as missing and counted; it is never treated as zero.

## Project layout

- `app/` — Next.js page and API routes
- `lib/` — data cleaning, filtering, and calculations
- `tests/` — unit and API integration tests
- `service-usage.json` — bundled source dataset

## With more time

I would add date-range filtering and charts, then use the operational insights to show evidence-backed trends over the selected period.
