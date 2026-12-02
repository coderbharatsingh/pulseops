import { buildChartData, detectInsightsByPeriod, filterUsageRecords } from "../lib/analytics.js";
import { currentDateInIST } from "../lib/date-range.js";

let eventSource;

function postStatus(status) {
  self.postMessage({ type: "CONNECTION_STATUS", status });
}

function stopEventSource() {
  if (!eventSource) return;
  eventSource.close();
  eventSource = undefined;
}

function startEventSource(url = "/api/events") {
  stopEventSource();
  if (typeof EventSource === "undefined") {
    postStatus("disconnected");
    self.postMessage({ type: "UNSUPPORTED" });
    return;
  }

  postStatus("connecting");
  eventSource = new EventSource(url);
  eventSource.onopen = () => postStatus("connected");
  eventSource.onerror = () => postStatus(eventSource?.readyState === EventSource.CONNECTING ? "reconnecting" : "disconnected");
  eventSource.addEventListener("connected", () => postStatus("connected"));
  eventSource.addEventListener("heartbeat", () => self.postMessage({ type: "HEARTBEAT" }));
  eventSource.addEventListener("data-updated", (event) => {
    self.postMessage({ type: "DATA_UPDATED", payload: JSON.parse(event.data) });
  });
  eventSource.addEventListener("day-rolled-over", (event) => {
    self.postMessage({ type: "DAY_ROLLED_OVER", payload: JSON.parse(event.data) });
  });
}

self.addEventListener("message", (event) => {
  const message = event.data;
  if (message.type === "START") startEventSource(message.url);
  if (message.type === "STOP") {
    stopEventSource();
    postStatus("disabled");
  }
  if (message.type === "RECONNECT") startEventSource(message.url);
  if (message.type === "ANALYZE") {
    try {
      const filteredRecords = filterUsageRecords(message.records, message.filters);
      self.postMessage({
        type: "ANALYTICS",
        requestId: message.requestId,
        charts: buildChartData(filteredRecords),
        insights: detectInsightsByPeriod(filteredRecords, currentDateInIST()),
      });
    } catch (error) {
      self.postMessage({ type: "ANALYTICS_ERROR", requestId: message.requestId, message: error.message });
    }
  }
});
