import { EventEmitter } from "node:events";

const eventKey = Symbol.for("pulseops.events");
export const appEvents = globalThis[eventKey] ??= new EventEmitter();
appEvents.setMaxListeners(0);

const rolloverDays = Symbol.for("pulseops.rollover-days");
const announcedDays = globalThis[rolloverDays] ??= new Set();

/** Emits a rollover once per IST calendar day even when several cold keys expire. */
export function emitDayRolledOver(date, previousDate) {
  if (announcedDays.has(date)) return;
  announcedDays.add(date);
  for (const seen of announcedDays) {
    if (seen !== date) announcedDays.delete(seen);
  }
  appEvents.emit("day-rolled-over", { date, previousDate });
}
