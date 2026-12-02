/** Requests one filtered dashboard response and preserves the shared API error shape. */
export async function fetchDashboardApi(endpoint, filters, refresh = false) {
  const parameters = new URLSearchParams({
    service: filters.service,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });
  if (refresh) parameters.set("refresh", "true");
  const response = await fetch(`${endpoint}?${parameters.toString()}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "The dashboard data could not be loaded.");
  return payload;
}
