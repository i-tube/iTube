import { MixPlan } from "./MixPlan";
import { useContext, useState } from "react";
import {
  Bookmark,
  Copy,
  Ellipsis,
  ListMusic,
  ListPlus,
  ListStart,
  X,
} from "lucide-react";
import { Context, read, store, Thumbnail } from "./library";
import type { Video } from "./browser";
import { tr } from "./locale";
import "./mix.css";

type Station = { id: string; seed?: string; title: string; cover: string };
function saved() {
  const rows = read<Station[]>("savedMixes", []);
  return Array.isArray(rows)
    ? rows.filter(
        (r) =>
          r &&
          /^RD[\w-]{1,98}$/.test(r.id) &&
          typeof r.title === "string" &&
          /^[\w-]{11}$/.test(r.cover) &&
          (!r.seed || /^[\w-]{11}$/.test(r.seed)),
      )
    : [];
}
function persist(rows: Station[]) {
  store("savedMixes", rows);
  return JSON.stringify(saved()) === JSON.stringify(rows);
}
export function MixShelf({
  open,
}: {
  open: (tab: string, id: string, title: string, seed?: string) => void;
}) {
  const [rows, set] = useState(saved);
  const { notify } = useContext(Context);
  if (!rows.length) return null;
  return (
    <section className="mixSaved">
      <h3>{tr("Saved Mixes")}</h3>
      {rows.map((r) => (
        <div key={r.id} className="mixLine">
          <button onClick={() => open("Mix", r.id, r.title, r.seed)}>
            <span className="thumb">
              <Thumbnail id={r.cover} />
            </span>
            <strong>{r.title}</strong>
          </button>
          <button
            aria-label={tr("Remove Mix") + " · " + r.title}
            onClick={() => {
              const next = rows.filter((s) => s.id !== r.id);
              if (persist(next)) set(next);
              else notify(tr("Couldn’t save changes"));
            }}
          >
            <X size={19} />
          </button>
        </div>
      ))}
    </section>
  );
}
export function MixTools({
  station,
  start,
  query,
  search,
  unwatched,
  filter,
  compact,
  toggle,
  queue,
  items,
}: {
  station: Station;
  start: (rows: Video[]) => void;
  query: string;
  search: (q: string) => void;
  unwatched: boolean;
  filter: () => void;
  compact: boolean;
  toggle: () => void;
  queue: (rows: Video[], first: boolean) => void;
  items: Video[];
}) {
  const { notify } = useContext(Context);
  const [pinned, pin] = useState(() =>
    saved().some((r) => r.id === station.id),
  );
  const [manual, show] = useState("");
  function save() {
    const next = saved().filter((r) => r.id !== station.id);
    if (!pinned) next.unshift(station);
    if (persist(next)) pin(!pinned);
    else notify(tr("Couldn’t save changes"));
  }
  async function copy() {
    const { id, seed } = station;
    const url = new URL(
      seed
        ? "https://www.youtube.com/watch"
        : "https://www.youtube.com/playlist",
    );
    if (seed) url.searchParams.set("v", seed);
    url.searchParams.set("list", id);
    try {
      await navigator.clipboard.writeText(url.href);
      show("");
      notify(tr("Link copied"));
    } catch {
      show(url.href);
    }
  }
  return (
    <section className="mixTools">
      <div>
        <input
          type="search"
          aria-label={tr("Search this Mix")}
          placeholder={tr("Search")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <button
          aria-label={tr("Compact tracks")}
          aria-pressed={compact}
          onClick={toggle}
        >
          <ListMusic />
        </button>
        <button
          aria-label={tr("Save Mix")}
          aria-pressed={pinned}
          onClick={save}
        >
          <Bookmark fill={pinned ? "currentColor" : "none"} />
        </button>
        <button aria-label={tr("Copy Mix link")} onClick={copy}>
          <Copy />
        </button>
      </div>
      {manual && (
        <input
          readOnly
          aria-label={tr("Copy Mix link")}
          value={manual}
          onFocus={(e) => e.target.select()}
        />
      )}
      <div className="mixActions">
        <button aria-pressed={unwatched} onClick={filter}>
          {tr("Unwatched")}
        </button>
        <button
          aria-label={tr("Queue next")}
          disabled={!items.length}
          onClick={() => queue(items, true)}
        >
          <ListStart />
          {tr("Next")}
        </button>
        <button
          aria-label={tr("Add to queue")}
          disabled={!items.length}
          onClick={() => queue(items, false)}
        >
          <ListPlus />
          {tr("Append")}
        </button>
      </div>
      <MixPlan items={items} start={start} queue={queue} />
    </section>
  );
}
export function MixTracks({
  items,
  start,
}: {
  items: Video[];
  start: (rows: Video[]) => void;
}) {
  const { menu } = useContext(Context);
  return (
    <div className="mixTracks">
      {items.map((v, i) => (
        <div className="mixLine" key={v.id}>
          <button onClick={() => start(items.slice(i))}>
            <span className="thumb">
              <Thumbnail id={v.id} />
            </span>
            <span>
              <strong>{v.title}</strong>
              <small>{[v.by, v.duration].filter(Boolean).join(" · ")}</small>
            </span>
          </button>
          <button
            onClick={() => menu(v)}
            aria-label={tr("More") + " · " + v.title}
          >
            <Ellipsis />
          </button>
        </div>
      ))}
    </div>
  );
}
