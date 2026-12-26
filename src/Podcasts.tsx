import { useContext, useState, useEffect } from "react";
import { browse, type Video } from "./browser";
import { Context, read, store, Thumbnail, type Position } from "./library";
import { tr } from "./locale";
import { profilePrefix } from "./profileStorage";
import { age } from "./ChannelTools";
type Show = { id: string; title: string; items: Video[]; speed: number };
const shows = () => read<Show[]>("podcasts", []);
function episodes(items: Video[]) {
  return items.filter((v) => !v.short && !v.live && !v.upcoming).slice(0, 30);
}
export const listenPosition = (id: string) =>
  read<Position | null>("listen:" + id, null);
export function saveListen(id: string, time: number, length: number) {
  const ids = read<string[]>("listened", []);
  if (!ids.includes(id)) {
    if (ids.length >= 500)
      try {
        localStorage.removeItem(
          profilePrefix() + "listen:" + ids[ids.length - 1],
        );
      } catch {}
    store("listened", [id, ...ids].slice(0, 500));
  }
  store("listen:" + id, { time, length });
}
export function podcastRate(id?: string) {
  return id ? shows().find((s) => s.id === id)?.speed : undefined;
}
export function FollowShow({
  id,
  title,
  items,
}: {
  id: string;
  title: string;
  items: Video[];
}) {
  const { notify } = useContext(Context);
  const [active, set] = useState(() => shows().some((x) => x.id === id));
  if (!episodes(items).length) return null;
  return (
    <button
      className="followShow"
      aria-pressed={active}
      onClick={() => {
        const rest = shows().filter((x) => x.id !== id);
        store(
          "podcasts",
          active
            ? rest
            : [{ id, title, items: episodes(items), speed: 1 }, ...rest],
        );
        const followed = shows().some((x) => x.id === id);
        if (followed === active)
          notify(tr("Couldn’t save podcast changes on this device."));
        set(followed);
      }}
    >
      {tr(active ? "Unfollow podcast" : "Follow as podcast")}
    </button>
  );
}
export function PodcastLibrary({ start }: { start: (items: Video[]) => void }) {
  const { user, play, notify } = useContext(Context);
  const [list, set] = useState(shows),
    [open, expand] = useState(false),
    [revision, reload] = useState(0),
    [status, tell] = useState("");
  function change(id: string, speed?: number) {
    const next = shows().flatMap((s) =>
      s.id !== id ? [s] : speed ? [{ ...s, speed }] : [],
    );
    store("podcasts", next);
    const saved = shows();
    if (saved.find((s) => s.id === id)?.speed !== speed)
      notify(tr("Couldn’t save podcast changes on this device."));
    set(saved);
  }
  useEffect(() => {
    if (!open || !navigator.onLine) return;
    let alive = true;
    const profile = profilePrefix();
    async function update() {
      let failed = false;
      tell(tr("Refreshing shows…"));
      for (const show of shows()) {
        if (!alive || document.hidden || profile !== profilePrefix()) break;
        try {
          const page = await browse(user, "Playlist", show.id);
          if (!alive || profile !== profilePrefix()) return;
          const items = episodes(page.items);
          if (!items.length) {
            failed = true;
            continue;
          }
          store(
            "podcasts",
            shows().map((s) => (s.id === show.id ? { ...s, items } : s)),
          );
          set(shows());
        } catch {
          failed = true;
        }
      }
      if (alive)
        tell(
          failed
            ? tr("Some shows could not refresh. Showing saved episodes.")
            : "",
        );
    }
    void update();
    return () => {
      alive = false;
    };
  }, [open, user, revision]);
  const rows = (open ? list : []).map((s) => ({
    ...s,
    items: s.items.map((v) => ({
      ...v,
      podcast: s.id,
      pos: listenPosition(v.id),
    })),
  }));
  const done = (v: (typeof rows)[number]["items"][number]) =>
    v.pos && v.pos.time >= v.pos.length * 0.97;
  const upcoming = [
    ...new Map(
      rows
        .flatMap((s) =>
          s.items
            .filter((v) => !done(v))
            .sort(
              (a, b) => (age(a.stats) ?? Infinity) - (age(b.stats) ?? Infinity),
            )
            .slice(0, 5),
        )
        .map((v) => [v.id, v]),
    ).values(),
  ].sort((a, b) => (age(a.stats) ?? Infinity) - (age(b.stats) ?? Infinity));
  return (
    <details
      className="podcasts lab"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>
        {tr("Podcasts")} · {list.length}
      </summary>
      {!list.length ? (
        <p>
          {tr(
            "Open a playlist and choose Follow as podcast to add a show here.",
          )}
        </p>
      ) : (
        <>
          <button onClick={() => reload(revision + 1)}>
            {tr("Refresh shows")}
          </button>
          <small role="status">{status}</small>
          {!!upcoming.length && (
            <button className="listenNow" onClick={() => start(upcoming)}>
              {tr("Listen to unfinished episodes")} · {upcoming.length}
            </button>
          )}
          {rows.map((s) => (
            <details key={s.id}>
              <summary>
                <Thumbnail id={s.items[0].id} />
                <strong>{s.title}</strong>
              </summary>
              <label className="row">
                {tr("Show speed")}
                <select
                  value={s.speed}
                  onChange={(e) => change(s.id, +e.target.value)}
                >
                  {[0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              </label>
              <button onClick={() => change(s.id)}>
                {tr("Unfollow podcast")}
              </button>
              {s.items.map(({ pos, ...v }) => (
                <button
                  key={v.id}
                  className="episodeRow"
                  onClick={() =>
                    play(
                      v,
                      undefined,
                      pos && pos.time < pos.length * 0.97
                        ? Math.max(
                            0,
                            pos.time - read<number>("podcastRewind", 0),
                          )
                        : 0,
                    )
                  }
                >
                  <Thumbnail id={v.id} />
                  <span>
                    {v.title}
                    <small>
                      {done({ ...v, pos })
                        ? tr("Completed")
                        : pos
                          ? Math.floor((100 * pos.time) / pos.length) + "%"
                          : v.duration}
                    </small>
                  </span>
                </button>
              ))}
            </details>
          ))}
        </>
      )}
    </details>
  );
}
