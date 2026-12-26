import { tr } from "./locale";
import { useContext, useEffect, useState, type RefObject } from "react";
import { read, store, Context, Thumbnail } from "./library";
import type { Video } from "./browser";
function saved() {
  return read<Video[]>("clipFavorites", []);
}
export function ClipLibrary() {
  const [fav, choose] = useState(false),
    [items, set] = useState(() => read<Video[]>("clipHistory", []));
  const { play } = useContext(Context);
  const rows = fav ? saved() : items;
  return (
    <div className="lab">
      <div className="labRow">
        {["Shorts history", "Favorites"].map((n, i) => (
          <button
            key={n}
            aria-pressed={fav === !!i}
            onClick={() => choose(!!i)}
          >
            {n}
          </button>
        ))}
      </div>
      {!fav && items.length > 0 && (
        <button
          onClick={() => {
            store("clipHistory", []);
            set([]);
          }}
        >
          {tr("Clear local Shorts history")}
        </button>
      )}
      {!rows.length && <p>{tr("No clips here yet.")}</p>}
      {rows.map((v) => (
        <button
          className="miniRow"
          key={v.id}
          onClick={() => play(v, { items: rows, token: "" })}
        >
          <Thumbnail id={v.id} short />
          <span>
            {v.title} · {v.by}
          </span>
        </button>
      ))}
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
