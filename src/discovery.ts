import { read, store } from "./library";
import type { Video } from "./browser";
import { allowed, localFilters } from "./Personal";
import { shortTitles, shortOwners } from "./logos";

export function markShort(id: string) {
  if (!read("freshShorts", true)) return;
  const seen = read<string[]>("recentShorts", []);
  if (seen[0] !== id)
    store("recentShorts", [id, ...seen.filter((x) => x !== id)].slice(0, 200));
}
export function rankClips(
  items: Video[],
  seen = read<string[]>("recentShorts", []),
  shelf = false,
) {
  const rules = localFilters();
  const recent = new Set(read("freshShorts", true) ? seen : []);
  const fresh: Video[] = [],
    repeat: Video[] = [];
  for (const v of items) {
    const title = v.title === "Short" ? shortTitles.get(v.id) || "" : v.title;
    const owner = shortOwners.get(v.id);
    const enriched = {
      ...v,
      channel: v.channel || owner?.channel || "",
      by: v.by || owner?.by || "",
      title: title || v.title,
    };
    if (!allowed(enriched, rules)) continue;
    (recent.has(v.id) ? repeat : fresh).push(enriched);
  }
  // Retain a repeat if the server only supplied previously played clips.
  return shelf ? [...fresh, ...repeat] : fresh.length ? fresh : repeat;
}
