export function currentDateInIST(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function dateToIso(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isoToLocalDate(value) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function quickRange(name, coverage, now = new Date()) {
  if (name === "today") {
    const today = currentDateInIST(now);
    return { startDate: today, endDate: today };
  }
  if (name === "custom") return null;
  const days = Number(name);
  const endDate = coverage.max;
  const end = isoToLocalDate(endDate);
  end.setDate(end.getDate() - days + 1);
  const calculatedStart = dateToIso(end);
  return {
    startDate: calculatedStart < coverage.min ? coverage.min : calculatedStart,
    endDate,
  };
}
