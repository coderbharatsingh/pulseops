import { Dashboard } from "../components/Dashboard.jsx";
import { insightsResponse, summaryResponse, usageResponse } from "../lib/api.js";
import { selectService } from "../lib/usage.js";

export default function HomePage() {
  const selection = selectService("all");
  const initialData = {
    usage: usageResponse(selection),
    summary: summaryResponse(selection),
    insights: insightsResponse(selection),
  };
  return <Dashboard initialData={initialData} />;
}
