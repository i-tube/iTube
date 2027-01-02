import { ClipLists } from "./ClipLists";
import { Play, Shuffle, Star, Check } from "lucide-react";
import { shuffled } from "./Collections";
import { tr } from "./locale";
import { useContext, useEffect, useState, type RefObject } from "react";
import { read, store, Context, Thumbnail } from "./library";
import type { Video } from "./browser";
function saved() {
  return read<Video[]>("clipFavorites", []);
}
type ClipKey = "clipHistory" | "clipFavorites";
export function ClipLibrary({ close }: { close: () => void }) {
  const { play } = useContext(Context);
  const [tab, choose] = useState<ClipKey>("clipHistory");
  const [data, setData] = useState(() => ({
    clipHistory: read<Video[]>("clipHistory", []),
    clipFavorites: saved(),
  }));
  const [query, search] = useState(""),
    [sort, order] = useState("Newest"),
    [filter, limit] = useState("All");
  const [selection, select] = useState<string[] | null>(null);
  const [undo, setUndo] = useState<{ key: ClipKey; before: Video[] } | null>(
    null,
  );
  const [error, warn] = useState("");
  const history = tab === "clipHistory";
  const stars = new Set(data.clipFavorites.map((v) => v.id));
  const matches = data[tab].filter(
    (v) =>
      (!history ||
        filter === "All" ||
        stars.has(v.id) === (filter === "Favorites")) &&
      [v.title, v.by]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()),
  );
  if (sort === "Oldest") matches.reverse();
  if (sort === "Channel")
    matches.sort((a, b) => (a.by || "").localeCompare(b.by || ""));
  const picked = matches.filter((v) => selection?.includes(v.id));
  const byId = new Map(picked.map((v) => [v.id, v]));
  const ordered = (selection ?? []).flatMap((id) => byId.get(id) ?? []);
  const ids = new Set(picked.map((v) => v.id));
  const additions = picked.filter((v) => !stars.has(v.id));
  function update(key: ClipKey, next: Video[], restoring = false) {
    const before = data[key];
    if (JSON.stringify(read(key, [])) !== JSON.stringify(before)) {
      warn(tr("Library changed. Reopen to refresh."));
      return;
    }
    store(key, next);
    if (JSON.stringify(read(key, null)) !== JSON.stringify(next)) {
      warn(tr("Could not save on this device."));
      return;
    }
    warn("");
    setUndo(restoring ? null : { key, before });
    setData({ ...data, [key]: next });
    select(null);
  }
  function start(items: Video[], video = items[0]) {
    if (!video) return;
    close();
    play(video, { items, token: "", clipLibrary: true });
  }
  return (
    <div className="clipLibrary">
      <div className="personalChips">
        {(["clipHistory", "clipFavorites"] as const).map((key) => (
          <button
            key={key}
            aria-pressed={tab === key}
            onClick={() => {
              choose(key);
              limit("All");
              select(null);
              search("");
            }}
          >
            {tr(key === "clipHistory" ? "Shorts history" : "Favorites")}
          </button>
        ))}
      </div>
      {!!data[tab].length && (
        <>
          <input
            type="search"
            aria-label={tr("Find Shorts or channels")}
            placeholder={tr("Find Shorts or channels")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              select(null);
            }}
          />
          <div className="clipFilters">
            {history && (
              <select
                aria-label={tr("Filter Shorts")}
                value={filter}
                onChange={(e) => {
                  limit(e.target.value);
                  select(null);
                }}
              >
                {["All", "Favorites", "Not in favorites"].map((x) => (
                  <option key={x} value={x}>
                    {tr(x)}
                  </option>
                ))}
              </select>
            )}
            <select
              aria-label={tr("Sort Shorts")}
              value={sort}
              onChange={(e) => order(e.target.value)}
            >
              {["Newest", "Oldest", "Channel"].map((x) => (
                <option key={x} value={x}>
                  {tr(x)}
                </option>
              ))}
            </select>
          </div>
        </>
      )}
      {matches.length > 0 && (
        <div className="personalChips">
          {selection ? (
            <>
              <button onClick={() => select(null)}>{tr("Cancel")}</button>
              <button
                onClick={() =>
                  select(
                    ids.size === matches.length ? [] : matches.map((v) => v.id),
                  )
                }
              >
                {tr(
                  ids.size === matches.length ? "Deselect all" : "Select all",
                )}
              </button>
              <output>
                {ids.size} / {matches.length}
              </output>
              {!!ids.size && (
                <>
                  <button onClick={() => start(ordered)}>
                    {tr("Play selection")}
                  </button>
                  {!!additions.length && (
                    <button
                      onClick={() =>
                        update("clipFavorites", [
                          ...additions,
                          ...data.clipFavorites,
                        ])
                      }
                    >
                      {tr("Add to favorites")}
                    </button>
                  )}
                  {additions.length < ids.size && (
                    <button
                      onClick={() =>
                        update(
                          "clipFavorites",
                          data.clipFavorites.filter((v) => !ids.has(v.id)),
                        )
                      }
                    >
                      {tr("Remove from favorites")}
                    </button>
                  )}
                  {history && (
                    <button
                      onClick={() =>
                        update(
                          "clipHistory",
                          data.clipHistory.filter((v) => !ids.has(v.id)),
                        )
                      }
                    >
                      {tr("Remove from local history")}
                    </button>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <button className="primaryLocal" onClick={() => start(matches)}>
                <Play size={16} /> {tr("Play all")} · {matches.length}
              </button>
              {matches.length > 1 && (
                <button onClick={() => start(shuffled(matches))}>
                  <Shuffle size={16} /> {tr("Shuffle")}
                </button>
              )}
              <button onClick={() => select([])}>{tr("Select")}</button>
            </>
          )}
        </div>
      )}
      <ClipLists picked={ordered} start={start} done={() => select(null)} />
      {error && <p role="alert">{error}</p>}
      {undo && (
        <div className="personalChips" role="status">
          {tr(
            undo.key === "clipHistory"
              ? "History updated"
              : "Favorites updated",
          )}
          <button onClick={() => update(undo.key, undo.before, true)}>
            {tr("Undo")}
          </button>
        </div>
      )}
      {!matches.length && (
        <p>
          {tr(data[tab].length ? "No matching Shorts" : "No clips here yet.")}
        </p>
      )}
      <div className="clipGrid">
        {matches.map((v) => (
          <button
            key={v.id}
            className="miniRow"
            aria-pressed={selection ? ids.has(v.id) : undefined}
            onClick={() =>
              selection
                ? select(
                    ids.has(v.id)
                      ? selection.filter((id) => id !== v.id)
                      : [...selection, v.id],
                  )
                : start(matches, v)
            }
          >
            <span className="clipPoster">
              <Thumbnail id={v.id} short />
              {stars.has(v.id) && (
                <Star
                  size={23}
                  fill="currentColor"
                  aria-label={tr("Favorites")}
                />
              )}
              {selection && <i>{ids.has(v.id) && <Check size={18} />}</i>}
            </span>
            <strong>{v.title || v.id}</strong>
            <small>{v.by}</small>
          </button>
        ))}
      </div>
      {history &&
        !selection &&
        !!matches.length &&
        matches.length === data.clipHistory.length && (
          <button onClick={() => update("clipHistory", [])}>
            {tr("Clear local Shorts history")}
          </button>
        )}
    </div>
  );
}
export function ClipSettings() {
  return (
    <div className="lab">
      {(["Break reminder", "Daily limit"] as const).map((label, i) => {
        const key = i ? "clipLimit" : "clipBreak";
        return (
          <label className="row" key={key}>
            {tr(label)}
            <select
              defaultValue={read(key, 0)}
              onChange={(e) => store(key, +e.target.value)}
            >
              {[0, 5, 10, 15, 20, 30, 45, 60, 90].map((t) => (
                <option key={t} value={t}>
                  {t ? t + " min" : tr("Off")}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      <small>
        {tr(
          "Counts active Shorts playback on this device. A daily limit pauses playback until tomorrow or until you change the limit.",
        )}
      </small>
    </div>
  );
}
export function useClipTime(
  v: Video,
  media: RefObject<HTMLMediaElement | null>,
  pause: (el: HTMLMediaElement) => void,
) {
  const [alert, tell] = useState("");
  useEffect(() => {
    const el = media.current;
    if (!el || !v.short) return;
    let last = performance.now(),
      recorded = false;
    function check() {
      if (!el) return;
      const now = performance.now(),
        delta = now - last;
      last = now;
      if (el.paused || el.ended || document.hidden || el.seeking) return;
      if (!recorded) {
        recorded = true;
        if (read("freshShorts", true))
          store(
            "clipHistory",
            [
              v,
              ...read<Video[]>("clipHistory", []).filter((x) => x.id !== v.id),
            ].slice(0, 100),
          );
      }
      const minutes = read<number>("clipLimit", 0),
        reminder = read<number>("clipBreak", 0);
      if (!minutes && !reminder) {
        tell("");
        return;
      }
      const day = new Date().toDateString();
      const row = read("clipTime", { day, total: 0, since: 0 });
      if (row.day !== day) {
        row.total = 0;
        row.since = 0;
        row.day = day;
      }
      if (el.readyState >= 2 && delta > 0 && delta < 2000) {
        row.total += delta;
        row.since += delta;
      }
      const limit = minutes && row.total >= minutes * 60000;
      if (limit || (reminder && row.since >= reminder * 60000)) {
        pause(el);
        row.since = 0;
        tell(
          limit
            ? "Daily Shorts limit reached"
            : "Time for a break · Tap to resume",
        );
      } else tell("");
      store("clipTime", row);
    }
    const id = setInterval(check, 1000);
    el.addEventListener("playing", check);
    return () => {
      clearInterval(id);
      el.removeEventListener("playing", check);
    };
  }, [v.id, media, v.short]);
  return alert;
}
export function ClipActions({
  video,
  related,
}: {
  video: Video;
  related: Video[];
}) {
  const [marked, mark] = useState(() => saved().some((x) => x.id === video.id));
  const { play, channel } = useContext(Context);
  const clips = related.filter((x) => x.short && x.id !== video.id);
  const items = related
    .filter((x) => !x.live && !x.short && !x.upcoming)
    .sort(
      (a, b) =>
        Number(b.channel === video.channel) -
        Number(a.channel === video.channel),
    );
  return (
    <details className="lab">
      <summary>{tr("Favorites & related videos")}</summary>
      <button
        onClick={() => {
          store(
            "clipFavorites",
            marked
              ? saved().filter((x) => x.id !== video.id)
              : [video, ...saved()],
          );
          mark(!marked);
        }}
      >
        {marked ? tr("Remove from Shorts favorites") : tr("Favorite Short")}
      </button>
      {video.channel && (
        <button onClick={() => channel(video)}>
          {tr("More from ")}
          {video.by}
        </button>
      )}
      {clips.slice(0, 6).map((x) => (
        <button
          key={x.id}
          className="miniRow"
          onClick={() => play(x, { items: clips, token: "" })}
        >
          <Thumbnail id={x.id} short />
          {x.title}
        </button>
      ))}
      {items.slice(0, 8).map((x) => (
        <button key={x.id} className="miniRow" onClick={() => play(x)}>
          <Thumbnail id={x.id} />
          {x.title}
        </button>
      ))}
    </details>
  );
}
