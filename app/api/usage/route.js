import { getServiceSelection, usageResponse, jsonError } from "../../../lib/api.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { selection, error } = getServiceSelection(request);
    if (error) return error;
    return Response.json(await usageResponse(selection));
  } catch {
    return jsonError("Unable to load usage data.", 500);
  }
}
