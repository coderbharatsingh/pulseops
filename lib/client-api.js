/** Requests one filtered dashboard response and preserves the shared API error shape. */
export async function fetchDashboardApi(endpoint, service) {
  const response = await fetch(`${endpoint}?service=${encodeURIComponent(service)}`);
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error?.message ?? "The dashboard data could not be loaded.");
  return payload;
}
