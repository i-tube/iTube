import { HistoryTile, ContinueWatching } from "./ContinueWatching";
import { tr } from "./locale";
import { useContext, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { FolderSearch } from "lucide-react";
import { browse, type Video } from "./browser";
import { snapshot } from "./session";
import { cache } from "./navigation";
import { Context, read, store, Sheet, Thumbnail } from "./library";
import { sourceId } from "./Collections";
import { isGuest } from "./guest";
import { clock } from "./chapters";
import { allowed, localFilters } from "./Personal";

const names = [
  "Continue watching",
  "Favorite channels",
  "Recent uploads",
  "Watch later",
];
export const homeSections = () =>
  read<string[]>("homeSections", ["Continue watching"]);
export function SectionOptions({
  value,
  set,
  guest,
}: {
  value: string[];
  set: (v: string[]) => void;
  guest: boolean;
}) {
  return (
    <>
      <h3 data-setting="shelves">{tr("Home shelves")}</h3>
      <section>
        {names.map((name) => (
          <label className="row" key={name}>
            {guest && name === "Watch later"
              ? tr("Saved videos")
              : guest && name === "Favorite channels"
                ? tr("Followed channels")
                : name}
            <input
              role="switch"
              type="checkbox"
              checked={value.includes(name)}
              onChange={(e) => {
                const next = e.target.checked
                  ? [...value, name]
                  : value.filter((x) => x !== name);
                store("homeSections", next);
                set(next);
              }}
            />
          </label>
        ))}
        <small>
          {tr(
            "Shown above recommendations in the order enabled. Empty shelves stay hidden.",
          )}
          {guest
            ? tr(" Recent uploads come from public Home.")
            : tr(" Uploads and favorites use Subscriptions.")}
        </small>
      </section>
    </>
  );
}
type Pages = Record<string, Video[]>;
const subs = "Subscriptions",
  later = "Watch later";
function usePages(keys: string, active: boolean) {
  const { user } = useContext(Context);
  const [pages, set] = useState<Pages>({});
  const [problem, fail] = useState(false);
  const [retry, again] = useState(0);
  const [busy, wait] = useState(false);
  useEffect(() => {
    if (!keys || !active || isGuest(user) || document.hidden) return;
    let valid = true;
    async function load() {
      wait(true);
      fail(false);
      for (const tab of keys.split("|")) {
        if (!valid) break;
        if (document.hidden) {
          fail(true);
          break;
        }
        if (pages[tab]) continue;
        try {
          const list = cache.get(tab + "/") || (await browse(user, tab, ""));
          if (valid)
            set((old) => ({ ...old, [tab]: list.items.slice(0, 200) }));
        } catch {
          if (valid) fail(true);
          continue;
        }
      }
      if (valid) wait(false);
    }
    void load();
    return () => {
      valid = false;
    };
  }, [user, keys, active, retry]);
  return { pages, busy, problem, retry: () => again((n) => n + 1) };
}
const localHistory = () => [
  ...snapshot("resume"),
  ...read<Video[]>("history", []),
];
const follows = () =>
  new Set(read<{ id: string }[]>("following", []).map((x) => x.id));
export function HomeShelves({
  sections,
  items,
  hidden,
  active,
}: {
  sections: string[];
  items: Video[];
  hidden: Set<string>;
  active: boolean;
}) {
  const { user, saved } = useContext(Context);
  const guest = isGuest(user);
  const load = names.slice(1, 3).some((x) => sections.includes(x));
  const keys = [load && subs, sections.includes(later) && later]
    .filter(Boolean)
    .join("|");
  const { pages, problem, retry } = usePages(keys, active);
  const channels = read<Record<string, { favorite?: boolean }>>(
    "subscriptions",
    {},
  );
  const following = follows();
  const uploads = guest ? items : pages[subs] || [];
  const filters = localFilters();
  const sources: Pages = {
    [names[0]]: localHistory(),
    [names[1]]: uploads.filter((v) =>
      guest ? following.has(v.channel) : channels[sourceId(v)]?.favorite,
    ),
    [names[2]]: uploads,
    [later]: guest ? saved : pages[later] || [],
  };
  return (
    <>
      {sections.map((name) => {
        const rows = [
          ...new Map(
            sources[name]
              .filter(
                (v) =>
                  !v.short &&
                  !v.live &&
                  !v.upcoming &&
                  !hidden.has(v.id) &&
                  !hidden.has(v.channel) &&
                  allowed(v, filters),
              )
              .map((v) => [v.id, v]),
          ).values(),
        ];
        if (name === names[0])
          return <ContinueWatching key={name} history={rows} home />;
        if (!rows.length) return null;
        const title =
          guest && name === later
            ? "Saved videos"
            : guest && name === names[1]
              ? "Followed channels"
              : name;
        return (
          <section className="resumeShelf" key={name} aria-label={title}>
            <h2>{title}</h2>
            <div className="historyStrip">
              {rows.slice(0, 10).map((v) => (
                <HistoryTile key={v.id} v={v} />
              ))}
            </div>
          </section>
        );
      })}
      {problem && (
        <button className="more" onClick={retry}>
          {tr("Retry Home shelves")}
        </button>
      )}
    </>
  );
}
function Matches({
  initial,
  close,
  results,
}: {
  results: Video[];
  initial: string;
  close: () => void;
}) {
  const { user, play, saved } = useContext(Context);
  const guest = isGuest(user);
  const [q, edit] = useState(initial);
  const [more, load] = useState(false);
  const { pages, busy, problem, retry } = usePages(
    "History|Subscriptions|Watch later",
    more,
  );
  const [scope, pick] = useState("All");
  const [limit, show] = useState(30);
  const following = follows();
  type Match = { video: Video; time?: number; label: string; note?: string };
  const groups: Pages = {
    "YouTube results": results,
    Playlists: [
      ...Array.from(cache).flatMap(([k, p]) =>
        k.startsWith("Playlist/") ? p.items : [],
      ),
      ...read<{ items: Video[] }[]>("folders", []).flatMap((f) => f.items),
    ],
    History: [
      ...localHistory(),
      ...(pages.History || cache.get("History/")?.items || []),
    ],
    [guest ? "Following" : subs]: guest
      ? (cache.get("Home/")?.items || snapshot("home")).filter((v) =>
          following.has(v.channel),
        )
      : pages[subs] || cache.get("Subscriptions/")?.items || [],
    Saved: [...saved, ...(pages[later] || cache.get(later + "/")?.items || [])],
  };
  const found = new Map<string, Match>();
  const terms = q.trim().toLowerCase().split(/\s+/);
  function add(row: Match) {
    if (scope !== "All" && scope !== row.label) return;
    const v = row.video;
    const text = [v.title, v.by, row.note].join(" ").toLowerCase();
    if (!terms.every((t) => text.includes(t))) return;
    const id = v.id + ":" + (row.time ?? "");
    if (!found.has(id)) found.set(id, row);
  }
  for (const moment of read<Match[]>("moments", []))
    add({ ...moment, label: "Moments" });
  if (q.trim())
    for (const { video, lines } of read<
      { video: Video; lines: { text: string; start: number }[] }[]
    >("transcriptIndex", [])) {
      for (const l of lines)
        if (terms.every((t) => l.text.toLowerCase().includes(t)))
          add({ video, note: l.text, time: l.start, label: "Transcripts" });
    }
  for (const [label, videos] of Object.entries(groups))
    for (const video of videos) add({ video, label });
  return (
    <Sheet title={tr("Search library")} close={close}>
      <div className="personal">
        <div className="phrase">
          <input
            aria-label={tr("Search library")}
            type="search"
            value={q}
            placeholder={tr("Title, channel, note or transcript")}
            onChange={(e) => {
              edit(e.target.value);
              show(30);
            }}
          />
        </div>
        <div className="personalChips libraryScopes">
          {["All", "Moments", "Transcripts", ...Object.keys(groups)].map(
            (s) => (
              <button
                key={s}
                aria-pressed={scope === s}
                onClick={() => {
                  pick(s);
                  show(30);
                }}
              >
                {tr(s)}
              </button>
            ),
          )}
        </div>
        <small>
          {tr(
            "Search loaded results, playlists, notes and indexed transcripts.",
          )}
        </small>
        {!guest && (!more || problem || busy) && (
          <button disabled={busy} onClick={() => (more ? retry() : load(true))}>
            {busy
              ? tr("Loading…")
              : problem
                ? tr("Retry library")
                : tr("Include recent YouTube library")}
          </button>
        )}
        {Array.from(found.values())
          .slice(0, limit)
          .map(({ video, time, note, label }) => (
            <button
              className="smartEntry"
              key={video.id + ":" + time}
              onClick={() => {
                close();
                play(video, undefined, time);
              }}
            >
              <div className="thumb">
                <Thumbnail id={video.id} short={video.short} />
              </div>
              <span>
                {note || video.title}
                <small>
                  {label} {time !== undefined ? clock(time) : ""} ·{" "}
                  {note ? video.title : video.by}
                </small>
              </span>
            </button>
          ))}
        {!found.size && <p>{tr("No matches in loaded items")}</p>}
        {found.size > limit && (
          <button onClick={() => show(limit + 30)}>{tr("More matches")}</button>
        )}
      </div>
    </Sheet>
  );
}
export function SearchLibrary({
  initial = "",
  results = [],
}: {
  initial?: string;
  results?: Video[];
}) {
  const [open, toggle] = useState(false);
  return (
    <>
      <button onClick={() => toggle(true)}>
        <FolderSearch size={20} />
        {tr("Search library")}
      </button>
      {open &&
        createPortal(
          <Matches
            results={results}
            initial={initial}
            close={() => toggle(false)}
          />,
          document.body,
        )}
    </>
  );
}

type SavedQuery = { term: string; selection?: string };
export function SearchPins({
  results,
  query,
  selection,
  run,
}: {
  query: string;
  selection?: string;
  results?: Video[];
  run: (q: string, filters?: string) => void;
}) {
  const [pins, set] = useState(() => read<SavedQuery[]>("searchPins", []));
  const { play, channel } = useContext(Context);
  const pinned = pins.find(
    (p) => p.term === query && p.selection === selection,
  );
  function toggle(p?: SavedQuery) {
    const next = p
      ? pins.filter((x) => x !== p)
      : [{ term: query, selection }, ...pins].slice(0, 30);
    const key = JSON.stringify([query || p?.term, selection ?? p?.selection]);
    const seen = read<Record<string, string[]>>("searchSeen", {});
    if (p) delete seen[key];
    else seen[key] = (results || []).map((x) => x.id).slice(0, 60);
    store("searchSeen", Object.fromEntries(Object.entries(seen).slice(-30)));
    store("searchPins", next);
    set(next);
  }
  if (query)
    return (
      <button aria-pressed={!!pinned} onClick={() => toggle(pinned)}>
        {pinned ? tr("Unsave search") : tr("Save search")}
      </button>
    );
  const recent = read<Video[]>("foundVideos", []);
  if (!pins.length && !recent.length) return null;
  return (
    <details className="lab">
      <summary>{tr("Saved searches & discoveries")}</summary>
      {pins.map((p) => (
        <div className="inboxRow" key={JSON.stringify(p)}>
          <button onClick={() => run(p.term, p.selection)}>
            {p.term} · {p.selection?.replaceAll("|", " · ") || "All"}
          </button>
          <button onClick={() => toggle(p)}>{tr("Remove")}</button>
        </div>
      ))}
      {!!recent.length && (
        <>
          <small>{tr("Recent search results")}</small>
          {recent.map((v) => (
            <div className="inboxRow" key={v.id}>
              <button onClick={() => play(v)}>{v.title}</button>
              <button onClick={() => channel(v)}>{v.by}</button>
            </div>
          ))}
          <button
            onClick={() => {
              store("foundVideos", []);
              store("discoverySources", {});
              window.dispatchEvent(new Event("itube-search-change"));
              set([...pins]);
            }}
          >
            {tr("Clear discoveries")}
          </button>
        </>
      )}
    </details>
  );
}
