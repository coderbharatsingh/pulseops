import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "../app/api/events/route.js";
import { appEvents, emitDayRolledOver } from "../lib/events.js";

async function connect() {
  const request = new Request("http://localhost/api/events");
  const response = await GET(request);
  return { request, response, reader: response.body.getReader() };
}

async function readUntil(reader, expected) {
  let output = "";
  while (!output.includes(expected)) output += new TextDecoder().decode((await reader.read()).value);
  return output;
}

afterEach(() => vi.useRealTimers());

describe("SSE endpoint", () => {
  it("confirms a connection and removes event listeners when the client leaves", async () => {
    const before = appEvents.listenerCount("data-updated");
    const { response, reader } = await connect();
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const chunk = await readUntil(reader, "event: connected");
    expect(chunk).toContain("event: connected");
    expect(appEvents.listenerCount("data-updated")).toBe(before + 1);
    await reader.cancel();
    expect(appEvents.listenerCount("data-updated")).toBe(before);
    expect(appEvents.listenerCount("day-rolled-over")).toBe(0);
  });

  it("broadcasts source updates to multiple connected clients", async () => {
    const first = await connect();
    const second = await connect();
    await readUntil(first.reader, "event: connected");
    await readUntil(second.reader, "event: connected");
    const firstEvent = first.reader.read();
    const secondEvent = second.reader.read();
    appEvents.emit("data-updated", { date: "2026-10-30", updatedAt: "2026-10-30T12:00:00.000Z" });
    expect(new TextDecoder().decode((await firstEvent).value)).toContain("event: data-updated");
    expect(new TextDecoder().decode((await secondEvent).value)).toContain("event: data-updated");
    await first.reader.cancel();
    await second.reader.cancel();
  });

  it("sends heartbeat events", async () => {
    vi.useFakeTimers();
    const { reader } = await connect();
    await reader.read();
    const heartbeat = readUntil(reader, "event: heartbeat");
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await heartbeat).toContain("event: heartbeat");
    await reader.cancel();
  });

  it("broadcasts one day-rollover event for a date to connected clients", async () => {
    const first = await connect();
    const second = await connect();
    await readUntil(first.reader, "event: connected");
    await readUntil(second.reader, "event: connected");
    const firstEvent = first.reader.read();
    const secondEvent = second.reader.read();
    emitDayRolledOver("2099-04-05", "2099-04-04");
    emitDayRolledOver("2099-04-05", "2099-04-04");
    expect(new TextDecoder().decode((await firstEvent).value)).toContain("event: day-rolled-over");
    expect(new TextDecoder().decode((await secondEvent).value)).toContain("event: day-rolled-over");
    expect(appEvents.listenerCount("day-rolled-over")).toBe(2);
    await first.reader.cancel();
    await second.reader.cancel();
    expect(appEvents.listenerCount("day-rolled-over")).toBe(0);
  });
});
