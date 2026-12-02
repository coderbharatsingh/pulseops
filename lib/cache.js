const entries = new Map();
const pending = new Map();
const generations = new Map();

function expireEntry(key, entry) {
  if (entries.get(key) !== entry) return;
  entries.delete(key);
  entry.onExpire?.();
}

export const memoryCache = {
  get(key) {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      expireEntry(key, entry);
      return undefined;
    }
    return entry.value;
  },

  set(key, value, ttlMs, onExpire) {
    const previous = entries.get(key);
    if (previous) clearTimeout(previous.timer);
    const entry = { value, expiresAt: Date.now() + ttlMs, onExpire, timer: undefined };
    entry.timer = setTimeout(() => expireEntry(key, entry), ttlMs);
    entry.timer.unref?.();
    entries.set(key, entry);
    return value;
  },

  delete(key) {
    generations.set(key, (generations.get(key) ?? 0) + 1);
    const entry = entries.get(key);
    if (entry) clearTimeout(entry.timer);
    return entries.delete(key);
  },

  deleteByPrefix(prefix) {
    for (const key of new Set([...entries.keys(), ...pending.keys()])) {
      if (key.startsWith(prefix)) generations.set(key, (generations.get(key) ?? 0) + 1);
    }
    for (const [key, entry] of entries) {
      if (!key.startsWith(prefix)) continue;
      clearTimeout(entry.timer);
      entries.delete(key);
    }
  },

  clear() {
    for (const entry of entries.values()) clearTimeout(entry.timer);
    entries.clear();
    pending.clear();
    generations.clear();
  },

  async getOrSet(key, ttlMs, factory, { refresh = false, onExpire } = {}) {
    if (!refresh) {
      const cached = this.get(key);
      if (cached !== undefined) return cached;
      if (pending.has(key)) return pending.get(key);
    }
    const generation = (generations.get(key) ?? 0) + 1;
    generations.set(key, generation);
    const task = Promise.resolve().then(factory);
    if (!refresh) pending.set(key, task);
    try {
      const value = await task;
      if (generations.get(key) === generation) this.set(key, value, ttlMs, onExpire);
      return value;
    } finally {
      if (pending.get(key) === task) pending.delete(key);
    }
  },

  get size() { return entries.size; },
};

/** Computes the remaining wall-clock time until the next midnight in IST. */
export function millisecondsUntilNextISTMidnight(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now).map(({ type, value }) => [type, value]));
  const nextMidnightUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + 1) - (5 * 60 + 30) * 60_000;
  return Math.max(1, nextMidnightUtc - now.getTime());
}
