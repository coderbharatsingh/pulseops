import { getServiceSelection, summaryResponse, jsonError } from "../../../lib/api.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const { selection, error } = getServiceSelection(request);
    if (error) return error;
    return Response.json(await summaryResponse(selection));
  } catch {
    return jsonError("Unable to calculate the usage summary.", 500);
  }
}
