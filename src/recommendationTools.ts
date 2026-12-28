import type { Video } from "./browser";
import { estimates } from "./estimates";
import { progress } from "./library";

export const limits = [
  "Any watch time",
  "Under 10 min",
  "Under 20 min",
  "Under 45 min",
  "Under 60 min",
];
export const states = [
  "Any progress",
  "Unwatched",
  "In progress",
  "Almost finished",
];
export const orders = [
  "Source order",
  "Quickest first",
  "Longest first",
  "Mix channels",
];
function fold(s: string) {
  return s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}
export function suggestions(
  items: Video[],
  current: string,
  saved: Video[],
  term: string,
  limit: number,
  state: number,
  order: number,
  savedOnly: boolean,
) {
  const words = fold(term).trim().split(/\s+/);
  const minutes = [0, 10, 20, 45, 60][limit];
  const ids = new Set([current]);
  const bookmarks = new Set(saved.map((v) => v.id));
  const matches = items.filter((v) => {
    if (!v.id || ids.has(v.id)) return false;
    ids.add(v.id);
    if (savedOnly && !bookmarks.has(v.id)) return false;
    if (!term.trim()) return true;
    const text = fold(v.title + " " + v.by);
    return words.every((w) => text.includes(w));
  });
  if (!minutes && !state && !order) return matches;
  const rows = (
    minutes || order === 1 || order === 2
      ? estimates(matches)
      : matches.map((v) => ({ v, seconds: 0 }))
  ).filter(({ v, seconds }) => {
    if (minutes && (!seconds || seconds >= minutes * 60)) return false;
    if (!state) return true;
    const pct = progress(v) || 0;
    return state === 1 ? !pct : state === 2 ? pct > 0 && pct < 95 : pct >= 95;
  });
  if (order === 1 || order === 2)
    rows.sort((a, b) =>
      !a.seconds || !b.seconds
        ? Number(!a.seconds) - Number(!b.seconds)
        : (a.seconds - b.seconds) * (order === 1 ? 1 : -1),
    );
  if (order === 3) {
    const counts = new Map<string, number>();
    const rounds = rows.map(({ v }) => {
      const key = v.channel || fold(v.by) || v.id;
      const round = counts.get(key) || 0;
      counts.set(key, round + 1);
      return round;
    });
    return rows
      .map(({ v }, i) => ({ v, round: rounds[i] }))
      .sort((a, b) => a.round - b.round)
      .map((r) => r.v);
  }
  return rows.map((r) => r.v);
}
