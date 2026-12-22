import type { HomeRow, Page, Video } from "./browser";

export type FeedRow = HomeRow | { kind: "live"; ids: string[] };

// Compose each response independently so loading the next page cannot reorder
// the cards already on screen. Keep the original Home rows for the TV option.
export function mobileFeed(page: Page, index: Map<string, Video>) {
  const layout = page.layout || [];
  const out: FeedRow[] = [];
  let start = 0;
  const channels: string[] = [];
  let sinceShorts = 0,
    first = true;
  for (const end of [...(page.breaks || []), layout.length]) {
    if (end <= start || end > layout.length) continue;
    const batch = layout.slice(start, end);
    start = end;
    const clips: string[] = [],
      live: string[] = [],
      mixes: HomeRow[] = [],
      regular: HomeRow[] = [];
    for (const row of batch) {
      if (row.kind === "shorts")
        clips.push(...row.ids.filter((id) => index.has(id)));
      else if (row.kind === "mix") mixes.push(row);
      else if (row.kind === "video" && index.get(row.id)?.live)
        live.push(row.id);
      else if (row.kind !== "video" || index.has(row.id)) regular.push(row);
    }
    const channel = (row: HomeRow) => {
      if (row.kind !== "video") return "";
      const v = index.get(row.id);
      return v?.channel || v?.by?.trim().toLowerCase() || "";
    };
    let videos = regular.filter((r) => r.kind === "video").length;
    let emitted = 0;
    function shorts() {
      if (!clips.length) return;
      // Leave at least two clips for the next shelf. On a short page keep
      // overflow accessible via Show all rather than stacking shelves.
      const size = videos < 3 ? clips.length : clips.length === 5 ? 3 : 4;
      out.push({ kind: "shorts", ids: clips.splice(0, size) });
      sinceShorts = 0;
      first = false;
    }
    for (let i = 0; i < regular.length; i++) {
      if (regular[i].kind !== "video") {
        out.push(regular[i]);
        continue;
      }
      const id = channel(regular[i]);
      if (id && channels.includes(id)) {
        const offset = regular
          .slice(i + 1, i + 9)
          .findIndex((r) => channel(r) && !channels.includes(channel(r)));
        if (offset >= 0) {
          // Move a different creator forward but keep posts in their slots.
          const next = i + 1 + offset;
          const candidate = regular[next];
          let slot = next;
          for (let j = next - 1; j >= i; j--)
            if (regular[j].kind === "video") {
              regular[slot] = regular[j];
              slot = j;
            }
          regular[i] = candidate;
        }
      }
      channels.push(channel(regular[i]));
      if (channels.length > 2) channels.shift();
      out.push(regular[i]);
      emitted++;
      videos--;
      sinceShorts++;
      if (clips.length && sinceShorts >= (first ? 2 : 4)) shorts();
      else if (emitted >= 4 && mixes.length) out.push(...mixes.splice(0));
      else if (emitted >= 5 && live.length)
        out.push({ kind: "live", ids: live.splice(0) });
    }
    shorts();
    out.push(...mixes);
    if (live.length) out.push({ kind: "live", ids: live });
  }
  return out;
}
