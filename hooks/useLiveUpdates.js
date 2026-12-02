"use client";

import { useEffect, useRef, useState } from "react";

/** Owns the analytics/SSE worker and releases its EventSource when the dashboard unmounts. */
export function useLiveUpdates({ enabled, records, filters, onDataUpdated, onDayRolledOver }) {
  const workerRef = useRef(null);
  const callbacksRef = useRef({ onDataUpdated, onDayRolledOver });
  const requestId = useRef(0);
  const latestRequestId = useRef(0);
  const [status, setStatus] = useState("disabled");
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState(null);

  useEffect(() => { callbacksRef.current = { onDataUpdated, onDayRolledOver }; }, [onDataUpdated, onDayRolledOver]);

  useEffect(() => {
    if (typeof Worker === "undefined") {
      setStatus("disconnected");
      return undefined;
    }
    const worker = new Worker(new URL("../workers/liveUpdates.worker.js", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.addEventListener("message", (event) => {
      const message = event.data;
      if (message.type === "CONNECTION_STATUS") setStatus(message.status);
      if (message.type === "DATA_UPDATED") callbacksRef.current.onDataUpdated(message.payload);
      if (message.type === "DAY_ROLLED_OVER") callbacksRef.current.onDayRolledOver(message.payload);
      if (message.type === "ANALYTICS" && message.requestId === latestRequestId.current) {
        setAnalytics(message);
        setAnalyticsError(null);
      }
      if (message.type === "ANALYTICS_ERROR" && message.requestId === latestRequestId.current) setAnalyticsError(message.message);
      if (message.type === "UNSUPPORTED") setStatus("disconnected");
    });
    worker.addEventListener("error", () => setStatus("disconnected"));
    return () => {
      worker.postMessage({ type: "STOP" });
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage(enabled ? { type: "START", url: "/api/events" } : { type: "STOP" });
    if (!enabled) setStatus("disabled");
  }, [enabled]);

  useEffect(() => {
    if (!workerRef.current || !records) return;
    const id = ++requestId.current;
    latestRequestId.current = id;
    setAnalytics(null);
    workerRef.current.postMessage({ type: "ANALYZE", requestId: id, records, filters });
  }, [records, filters]);

  function reconnect() {
    workerRef.current?.postMessage({ type: "RECONNECT", url: "/api/events" });
  }

  return { status, analytics, analyticsError, reconnect };
}
