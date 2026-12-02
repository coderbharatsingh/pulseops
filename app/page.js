import { Dashboard } from "../components/Dashboard.jsx";
import { GET as getUsage } from "./api/usage/route.js";
import { GET as getSummary } from "./api/summary/route.js";
import { GET as getInsights } from "./api/insights/route.js";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const apiRequest = (endpoint) => new Request(`http://pulseops.local/api/${endpoint}?service=all`);
  const responses = await Promise.all([
    getUsage(apiRequest("usage")),
    getSummary(apiRequest("summary")),
    getInsights(apiRequest("insights")),
  ]);
  const [usage, summary, insights] = await Promise.all(responses.map((response) => response.json()));
  const initialData = {
    usage,
    summary,
    insights,
  };
  return <Dashboard initialData={initialData} />;
}
