import { retainedTerms } from "./searchPrivacy";
import { feedY } from "./feedScroll";
import { profilePrefix } from "./profileStorage";
import { snapshot, saveSnapshot, type Visit, type Route } from "./session";
import type { Page } from "./browser";
export type { Route };
export const first = { tab: "Home", arg: "", title: "Home" };
export const keyFor = (r: Route) =>
  r.selection
    ? JSON.stringify([r.tab, r.arg, r.selection])
    : r.tab + "/" + r.arg;
// Include indirect writes from channel tabs and playlist mutations.
class RouteCache<T> extends Map<string, T> {
  constructor(private limit: number) {
    super();
  }
  set(key: string, value: T) {
    this.delete(key);
    if (this.size >= this.limit) {
      const oldest = Array.from(this.keys()).find((k) => k !== "Home/");
      if (oldest !== undefined) this.delete(oldest);
    }
    return super.set(key, value);
  }
}
export const cache = new RouteCache<Page>(12);
export const scrolls = new RouteCache<number>(64);
export const filters = new RouteCache<string>(64);
// Continuations belong to the live YouTube session. Reconnect at the end
// of a saved list with a fresh request and merge new IDs after the old ones.
export const restored = new WeakSet<Page>();
let trail: Route[] = [];
let timer = 0;
export function begin() {
  const keep = retainedTerms();
  const visits = snapshot("visits").filter(
    ({ route }) => route.tab !== "Search" || !route.arg || keep.has(route.arg),
  );
  const searchable = new Set(visits.map((v) => keyFor(v.route)));
  for (const { route, y, filter } of visits) {
    if (route.tab === "Home") delete route.selection;
    scrolls.set(keyFor(route), y);
    filters.set(keyFor(route), filter);
  }
  for (const {
    key,
    items,
    more,
    layout,
    breaks,
    fetchedAt,
    channelInfo,
  } of snapshot("feeds")) {
    if (isSearchKey(key) && !searchable.has(key)) continue;
    const page = { items, token: "", layout, breaks, fetchedAt, channelInfo };
    if (more) restored.add(page);
    cache.set(key, page);
  }
  trail = visits.length ? visits.map((v) => v.route) : [first];
  return trail.at(-1)!;
}
export function attachHistory() {
  history.scrollRestoration = "manual";
  // A reload can already have our back stack. Only recreate it on cold launch.
  if (
    history.state?.profile === profilePrefix() &&
    history.state.depth === trail.length &&
    !history.state.watch
  ) {
    history.replaceState(
      { profile: profilePrefix(), route: trail.at(-1), depth: trail.length },
      "",
    );
  } else {
    trail.forEach((route, i) => {
      const state = { profile: profilePrefix(), route, depth: i + 1 };
      if (i) history.pushState(state, "");
      else history.replaceState(state, "");
    });
  }
}
export function isSearchKey(key: string) {
  return key.startsWith("Search/") || key.startsWith('["Search",');
}
function retainedTrail() {
  const keep = retainedTerms();
  return trail.filter((r) => r.tab !== "Search" || !r.arg || keep.has(r.arg));
}
export function saveVisits() {
  clearTimeout(timer);
  const visits: Visit[] = retainedTrail()
    .slice(-8)
    .map((route) => ({
      route,
      y: scrolls.get(keyFor(route)) || 0,
      filter: filters.get(keyFor(route)) || "All",
    }));
  return saveSnapshot("visits", visits);
}
export function rememberScroll(key: string) {
  scrolls.set(key, Math.max(0, feedY()));
  clearTimeout(timer);
  timer = window.setTimeout(saveVisits, 180);
}
export function saveFeeds() {
  const keys = [
    ...new Set([
      "Home/",
      ...retainedTrail().map(keyFor).reverse(),
      ...Array.from(cache.keys())
        .reverse()
        .filter((k) => k.startsWith("Channel/") || k === "Subscriptions/"),
    ]),
  ].slice(0, 5);
  return saveSnapshot(
    "feeds",
    keys.flatMap((key) => {
      const p = cache.get(key);
      return p &&
        !key.startsWith("Playlist/") &&
        key !== "History/" &&
        (!p.links?.length || !!p.channelInfo)
        ? [
            {
              key,
              channelInfo: p.channelInfo
                ? {
                    name: p.channelInfo.name,
                    handle: p.channelInfo.handle,
                    banner: p.channelInfo.banner,
                    uploads: p.channelInfo.uploads,
                    subscribers: p.channelInfo.subscribers,
                    picture: p.channelInfo.picture,
                    description: p.channelInfo.description.slice(0, 500),
                    params: {},
                  }
                : undefined,
              items: p.items.slice(0, 120),
              layout: p.layout?.slice(0, 120),
              breaks: p.breaks?.filter((n) => n < 120),
              fetchedAt: p.fetchedAt,
              more: !!p.token || restored.has(p) || p.items.length > 120,
            },
          ]
        : [];
    }),
  );
}
export function navigate(route: Route, replace: boolean) {
  trail.push(route);
  const state = { profile: profilePrefix(), route, depth: trail.length };
  if (replace) history.replaceState(state, "");
  else history.pushState(state, "");
  saveVisits();
}
export function previousRoute(full: boolean) {
  return trail.at(full ? -1 : -2);
}
export function pop(
  state: { depth?: number; route?: Route; watch?: boolean } | null,
) {
  const route = state?.route || first;
  if (!state?.watch) {
    trail = trail.slice(0, (state?.depth || 1) - 1);
    trail.push(route);
    saveVisits();
  }
  return route;
}
export function clearNavigation() {
  clearTimeout(timer);
  cache.clear();
  scrolls.clear();
  filters.clear();
  trail = [trail.at(-1) || first];
}

export function retitle(route: Route) {
  trail.splice(-1, 1, route);
  history.replaceState({ ...history.state, route }, "");
  saveVisits();
  return route;
}
