import { getServiceSelection, usageResponse, jsonError } from "../../../lib/api.js";

export const dynamic = "force-dynamic";

export function GET(request) {
  try {
    const { selection, error } = getServiceSelection(request);
    if (error) return error;
    return Response.json(usageResponse(selection));
  } catch {
    return jsonError("Unable to load usage data.", 500);
  }
}
