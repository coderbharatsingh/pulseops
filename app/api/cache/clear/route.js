import { memoryCache } from "../../../../lib/cache.js";

export const dynamic = "force-dynamic";

/** Development-only hook used by `npm run cache:clear` against the live Node process. */
export async function POST() {
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found." } }, { status: 404 });
  }
  const clearedEntries = memoryCache.size;
  memoryCache.clear();
  return Response.json({ clearedEntries });
}
