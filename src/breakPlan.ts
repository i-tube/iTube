import type { Video } from "./browser";
import { timestamp } from "./chapters";

export type Pick = {
  v: Video;
  seconds: number;
  creator: string;
  watched: boolean;
};
export function candidates(items: Video[], progress: (v: Video) => number) {
  const seen = new Set<string>();
  const result: Pick[] = [];
  for (const v of items) {
    const seconds = timestamp(v.duration);
    if (!seconds || v.live || v.short || v.upcoming || !v.id || seen.has(v.id))
      continue;
    seen.add(v.id);
    result.push({
      v,
      seconds,
      creator: v.channel || v.by?.trim().toLowerCase() || v.id,
      watched: progress(v) > 0,
    });
  }
  return result;
}

// Multiple-choice knapsack. Descending totals keep each channel's alternatives
// from building on a choice already made within that group.
export function fillTime(rows: Pick[], budget: number, variety: boolean) {
  if (!Number.isInteger(budget) || budget < 1 || budget > 10800) return [];
  const groups = new Map<string, Pick[]>();
  for (const row of rows) {
    if (row.seconds > budget) continue;
    const key = variety ? row.creator : row.v.id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(row);
  }
  const from = new Array<Pick | undefined>(budget + 1);
  for (const group of groups.values()) {
    for (let t = budget; t >= 1; t--) {
      if (from[t]) continue;
      for (const row of group) {
        if (t === row.seconds || from[t - row.seconds]) {
          from[t] = row;
          break;
        }
      }
    }
    if (from[budget]) break;
  }
  let t = budget;
  while (t && !from[t]) t--;
  const ids = new Set<string>();
  while (t) {
    const row = from[t]!;
    ids.add(row.v.id);
    t -= row.seconds;
  }
  return rows.filter((row) => ids.has(row.v.id));
}
