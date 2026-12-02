import { getServiceSelection, insightsResponse, jsonError } from "../../../lib/api.js";
import { ensureSourceMonitorStarted } from "../../../lib/source-monitor.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    await ensureSourceMonitorStarted();
    const { selection, error } = getServiceSelection(request);
    if (error) return error;
    return Response.json(await insightsResponse(selection));
  } catch {
    return jsonError("Unable to analyze data quality.", 500);
  }
}
