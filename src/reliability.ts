import { networkProfile } from "./quality";

// Only learn about format families. Never store media URLs or identifiers.
export const reliabilityKey = "itube:formatHealth";
export function health() {
  try {
    const rows = JSON.parse(localStorage.getItem(reliabilityKey) || "{}");
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(
        rows as Record<
          string,
          { score: number; at: number; starts?: number[] }
        >,
      ).filter(
        ([, r]) => Number.isFinite(r?.score) && now - r.at < 7 * 86400000,
      ),
    );
  } catch {
    return {};
  }
}
export function formatScore(format: string, rows = health()) {
  const item = rows[networkProfile() + "/" + format];
  const samples = item?.starts || [];
  const slow =
    samples.length >= 3 &&
    samples.filter((x) => x >= 3500).length > samples.length * 0.66;
  return (item?.score ?? 0) - (slow ? 4 : 0);
}
export function learn(format: string, success: boolean) {
  const rows = health();
  const score = Math.max(
    -6,
    Math.min(
      3,
      (rows[networkProfile() + "/" + format]?.score || 0) + (success ? 1 : -3),
    ),
  );
  rows[networkProfile() + "/" + format] = {
    ...rows[networkProfile() + "/" + format],
    score,
    at: Date.now(),
  };
  try {
    localStorage.setItem(reliabilityKey, JSON.stringify(rows));
  } catch {}
}

// Use only complete, unprepared starts. A single slow connection shouldn't
// switch codecs or override a user's quality or language choice.
export function observeStart(format: string, ms: number) {
  if (
    !Number.isFinite(ms) ||
    ms < 0 ||
    ms > 60000 ||
    document.hidden ||
    !navigator.onLine
  )
    return;
  const k = networkProfile() + "/" + format;
  const rows = health(),
    prior = rows[k];
  rows[k] = {
    score: prior?.score || 0,
    at: Date.now(),
    starts: [...(prior?.starts || []), Math.round(ms)].slice(-8),
  };
  try {
    localStorage.setItem(reliabilityKey, JSON.stringify(rows));
  } catch {}
}

export function networkPhases(from: number) {
  if (typeof performance.getEntriesByType !== "function") return;
  const rows = performance.getEntriesByType(
    "resource",
  ) as PerformanceResourceTiming[];
  const first = rows.find(
    (r) =>
      r.startTime >= from &&
      /^https:\/\/[-\w.]+\.googlevideo\.com\//.test(r.name) &&
      r.requestStart > 0 &&
      r.responseStart >= r.requestStart,
  );
  if (!first) return;
  return [
    first.domainLookupEnd - first.domainLookupStart,
    first.connectEnd - first.connectStart,
    first.responseStart - first.requestStart,
  ].map((n) => Math.max(0, Math.round(n)));
}
