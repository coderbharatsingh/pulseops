import { appEvents } from "../../../lib/events.js";
import { ensureSourceMonitorStarted } from "../../../lib/source-monitor.js";

export const dynamic = "force-dynamic";

export async function GET(request) {
  await ensureSourceMonitorStarted();
  let cleanupStream = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const encoder = new TextEncoder();
      const send = (event, data) => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const onDataUpdated = (data) => send("data-updated", data);
      const onDayRolledOver = (data) => send("day-rolled-over", data);
      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        appEvents.off("data-updated", onDataUpdated);
        appEvents.off("day-rolled-over", onDayRolledOver);
        request.signal.removeEventListener("abort", cleanup);
        try { controller.close(); } catch { /* The stream may already be cancelled by the client. */ }
      };
      cleanupStream = cleanup;

      controller.enqueue(encoder.encode("retry: 3000\n\n"));
      send("connected", { connectedAt: new Date().toISOString() });
      appEvents.on("data-updated", onDataUpdated);
      appEvents.on("day-rolled-over", onDayRolledOver);
      const heartbeat = setInterval(() => send("heartbeat", { at: new Date().toISOString() }), 25_000);
      request.signal.addEventListener("abort", cleanup, { once: true });
    },
    cancel() {
      cleanupStream();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
