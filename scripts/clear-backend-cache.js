const baseUrl = (process.env.PULSEOPS_URL ?? "http://127.0.0.1:3000").replace(/\/$/, "");

try {
  const response = await fetch(`${baseUrl}/api/cache/clear`, { method: "POST" });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message ?? `Cache clear failed (${response.status}).`);
  console.log(`Cleared ${body.clearedEntries} backend cache entr${body.clearedEntries === 1 ? "y" : "ies"}.`);
} catch (error) {
  console.error(`Could not clear the running PulseOps backend cache: ${error.message}`);
  console.error("Start the local server first, or set PULSEOPS_URL to its base URL.");
  process.exitCode = 1;
}
