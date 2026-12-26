import { browse, type Client, type Page } from "./browser";

// Session-local only. Remember recent page heads so consecutive pulls don't
// bounce between YouTube's repeated first page and the same continuation.
const recent = new WeakMap<Client, Set<string>>();
export async function freshRecommendations(
  user: Client,
  previous: Page,
  first: Page,
  active: () => boolean,
  hidden: Set<string>,
  deep: boolean,
  progress: (v: Page["items"][number]) => number,
) {
  const seen = new Set(recent.get(user));
  for (const v of previous.items) seen.add(v.id);
  const videos = (page: Page) =>
    page.items.filter(
      (v) => !v.short && !hidden.has(v.id) && !hidden.has(v.channel),
    );
  if (previous.client && previous.client !== first.client) return first;
  const returning = recent.has(user);
  if (active()) recent.set(user, new Set([...seen].slice(-300)));
  const head = videos(first).slice(0, 3);
  if (
    !head.length ||
    (!deep && !head.every((v) => seen.has(v.id))) ||
    (deep && head.every((v) => !seen.has(v.id) && !(progress(v) >= 90)))
  )
    return first;
  const earlier = videos(previous);
  if (
    !deep &&
    videos(first).length < 5 &&
    !head.every((v, i) => earlier[i]?.id === v.id) &&
    !returning
  )
    return first;
  const pages = [first];
  const tokens = new Set<string>();
  // Repeated pulls should advance past the last batch, even when the
  // server returns the same start token every time. Never persist tokens.
  let page =
    returning && previous.client === first.client && previous.token
      ? { ...first, token: previous.token }
      : first;
  // Deep pulls should not stop on a full page of finished videos.
  const novel = (v: Page["items"][number]) =>
    !seen.has(v.id) && (!deep || !(progress(v) >= 90));
  const freshCount = () =>
    new Set(
      pages.flatMap((p) =>
        videos(p)
          .filter(novel)
          .map((v) => v.id),
      ),
    ).size;
  for (
    let i = 0;
    i < (deep ? 4 : 2) &&
    (deep ? freshCount() < 4 : !videos(page).some((v) => !seen.has(v.id)));
    i++
  ) {
    if (!page.token || tokens.has(page.token) || !active()) break;
    tokens.add(page.token);
    try {
      page = await browse(user, "Home", "", page.token, "All", first.client);
    } catch {
      if (i === 0 && first.token && first.token !== page.token) {
        page = first;
        continue;
      }
      break;
    }
    pages.push(page);
    // A previous cursor can return a successful but exhausted or cyclic
    // response. Spend the remaining request on the current Home cursor.
    if (
      (!page.token || tokens.has(page.token)) &&
      first.token &&
      !tokens.has(first.token) &&
      !videos(page).some((v) => !seen.has(v.id))
    )
      page = first;
  }
  if (!active()) return first;
  if (!freshCount()) {
    // Don't bounce back to the original batch on the next pull. Keep
    // genuinely changed shelves and non-video cards from the new response.
    if (
      returning &&
      previous.layout &&
      first.items.every((v) => seen.has(v.id)) &&
      first.layout?.every(
        (row) =>
          row.kind === "shorts" ||
          row.kind === "video" ||
          previous.layout?.some((r) => r.kind === row.kind && r.id === row.id),
      )
    ) {
      return { ...previous, fetchedAt: first.fetchedAt, topics: first.topics };
    }
    return first;
  }
  const items = new Map<string, Page["items"][number]>();
  const layout = pages.flatMap((p) => p.layout || []);
  for (const p of pages)
    for (const v of p.items) if (!items.has(v.id)) items.set(v.id, v);
  // Keep the relative order and shelf boundaries of the new results.
  const fresh = layout.flatMap((row): typeof layout => {
    if (row.kind === "video") return seen.has(row.id) ? [] : [row];
    if (row.kind === "shorts")
      // Promote a shelf as one unit. mergeRows removes its later copy.
      return row.ids.some((id) => !seen.has(id)) ? [row] : [];
    return previous.layout?.some((r) => r.kind === row.kind && r.id === row.id)
      ? []
      : [row];
  });

  return {
    ...first,
    token: tokens.has(page.token) ? "" : page.token,
    items: [...items.values()].sort(
      (a, b) => Number(seen.has(a.id)) - Number(seen.has(b.id)),
    ),
    layout: [...fresh, ...layout],
  };
}

// Keep YouTube's relative order within each group. Only replace ordinary
// video slots so sections, live streams and playlist positions survive.
export function balanceHome(
  next: Page,
  previous: Page | undefined,
  progress: (v: Page["items"][number]) => number,
  user: Client,
) {
  if (!next.layout) return;
  const seen = new Set(previous?.items.slice(0, 120).map((v) => v.id));
  for (const id of recent.get(user) || []) seen.add(id);
  const scores = new Map(
    next.items
      .filter((v) => !v.short && !v.live)
      .map((v) => [v.id, progress(v) >= 90 ? 2 : seen.has(v.id) ? 1 : 0]),
  );
  const regular = (row: NonNullable<Page["layout"]>[number]) =>
    row.kind === "video" && scores.has(row.id);
  const ranked = next.layout
    .filter(regular)
    .sort((a, b) =>
      a.kind === "video" && b.kind === "video"
        ? scores.get(a.id)! - scores.get(b.id)!
        : 0,
    );
  let i = 0;
  next.layout = next.layout.map((row) => (regular(row) ? ranked[i++] : row));
}
