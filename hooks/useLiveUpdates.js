"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildChartData, detectInsightsByPeriod, filterUsageRecords } from "../lib/analytics.js";
import { currentDateInIST } from "../lib/date-range.js";

const subscribeToWorkerSupport = () => () => {};
const getWorkerSupport = () => typeof Worker !== "undefined";
const getServerWorkerSupport = () => false;

/** Owns the analytics/SSE worker and releases its EventSource when the dashboard unmounts. */
export function useLiveUpdates({ enabled, records, filters, onDataUpdated, onDayRolledOver }) {
  const workerAvailable = useSyncExternalStore(subscribeToWorkerSupport, getWorkerSupport, getServerWorkerSupport);
  const workerRef = useRef(null);
  const callbacksRef = useRef({ onDataUpdated, onDayRolledOver });
  const requestId = useRef(0);
  const latestRequestId = useRef(0);
  const [status, setStatus] = useState(enabled ? "connecting" : "disabled");
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState(null);

  useEffect(() => { callbacksRef.current = { onDataUpdated, onDayRolledOver }; }, [onDataUpdated, onDayRolledOver]);

  useEffect(() => {
    if (!workerAvailable) {
      return undefined;
    }
    let worker;
    let failureTimer;
    try {
      worker = new Worker(new URL("../workers/liveUpdates.worker.js", import.meta.url), { type: "module" });
    } catch {
      failureTimer = setTimeout(() => {
        setStatus("unsupported");
        setAnalyticsError("The analytics worker could not be started.");
      }, 0);
      return () => clearTimeout(failureTimer);
    }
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
      if (message.type === "UNSUPPORTED") setStatus("unsupported");
    });
    worker.addEventListener("error", (event) => {
      setStatus("disconnected");
      setAnalyticsError(event.message || "The analytics worker stopped unexpectedly.");
    });
    return () => {
      worker.postMessage({ type: "STOP" });
      worker.terminate();
      workerRef.current = null;
    };
  }, [workerAvailable]);

  useEffect(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage(enabled ? { type: "START", url: "/api/events" } : { type: "STOP" });
  }, [enabled, workerAvailable]);

  useEffect(() => {
    if (!workerRef.current || !records) return;
    const id = ++requestId.current;
    latestRequestId.current = id;
    setAnalytics(null);
    workerRef.current.postMessage({ type: "ANALYZE", requestId: id, records, filters });
  }, [records, filters, workerAvailable]);

  function reconnect() {
    workerRef.current?.postMessage({ type: "RECONNECT", url: "/api/events" });
  }

  const fallbackAnalytics = useMemo(() => {
    const needsFallback = !workerAvailable || status === "unsupported" || status === "disconnected" || Boolean(analyticsError);
    if (analytics || !needsFallback) return null;
    const selectedRecords = filterUsageRecords(records, filters);
    return {
      charts: buildChartData(selectedRecords),
      insights: detectInsightsByPeriod(selectedRecords, currentDateInIST()),
    };
  }, [analytics, analyticsError, filters, records, status, workerAvailable]);

  return {
    status,
    workerAvailable,
    analytics: analytics ?? fallbackAnalytics,
    analyticsError: analytics || fallbackAnalytics ? null : analyticsError,
    reconnect,
  };
}
