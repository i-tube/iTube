import { networkProfile } from "./quality";

// Only learn about format families. Never store media URLs or identifiers.
export const reliabilityKey = "itube:formatHealth";
export function health() {
  try {
    const rows = JSON.parse(localStorage.getItem(reliabilityKey) || "{}");
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(
        rows as Record<string, { score: number; at: number }>,
      ).filter(
        ([, r]) => Number.isFinite(r?.score) && now - r.at < 7 * 86400000,
      ),
    );
  } catch {
    return {};
  }
}
export function formatScore(format: string, rows = health()) {
  return rows[networkProfile() + "/" + format]?.score ?? 0;
}
export function learn(format: string, success: boolean) {
  const rows = health();
  const score = Math.max(
    -6,
    Math.min(3, formatScore(format, rows) + (success ? 1 : -3)),
  );
  rows[networkProfile() + "/" + format] = { score, at: Date.now() };
  try {
    localStorage.setItem(reliabilityKey, JSON.stringify(rows));
  } catch {}
}
