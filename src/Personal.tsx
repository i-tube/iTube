import { tr } from "./locale";
import { ClipLibrary } from "./ClipTools";
import { TranscriptLibrary } from "./Sections";
import { Studio } from "./Studio";
import { useState, useEffect, useContext } from "react";
import {
  Bookmark,
  ChartColumn,
  ListVideo,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { browse, type Video } from "./browser";
import { isGuest } from "./guest";

import { snapshot } from "./session";
import { Context, Sheet, read, store, progress, Thumbnail } from "./library";
import { clock } from "./chapters";
import { sourceId, shuffled } from "./Collections";

type Filters = {
  watched: boolean;
  mixes?: boolean;
  shorts?: boolean;
  live?: boolean;
  repeats?: boolean;
  words: string[];
  muted: { id: string; name: string }[];
};
export function localFilters() {
  return read<Filters>("localFilters", {
    watched: false,
    words: [],
    muted: [],
  });
}
export function allowed(v: Video, f: Filters) {
  return !(
    (f.watched && progress(v) >= 90) ||
    f.muted.some((c) => c.id === sourceId(v)) ||
    f.words.some((w) => v.title.toLowerCase().includes(w.toLowerCase()))
  );
}
export function FilterOptions({
  value: f,
  change,
}: {
  value: Filters;
  change: (f: Filters) => void;
}) {
  const [word, type] = useState("");
  return (
    <>
      <h3>{tr("Home and subscriptions")}</h3>
      <section>
        <label className="row">
          {tr("Hide watched videos")}
          <input
            type="checkbox"
            role="switch"
            checked={f.watched}
            onChange={(e) => change({ ...f, watched: e.target.checked })}
          />
        </label>
        <small>
          {tr(
            "Hide videos at least 90% watched. Filter titles by phrase or mute a channel from a video’s menu. Only on this device.",
          )}
        </small>
        <details className="feedChoices">
          <summary>{tr("Home recommendations")}</summary>
          {(
            [
              ["mixes", "Hide mixes"],
              ["shorts", "Hide Shorts"],
              ["live", "Hide live streams"],
              ["repeats", "Hide videos from the previous refresh"],
            ] as const
          ).map(([key, title]) => (
            <label key={key} className="row">
              {tr(title)}
              <input
                type="checkbox"
                role="switch"
                checked={!!f[key]}
                onChange={(e) => change({ ...f, [key]: e.target.checked })}
              />
            </label>
          ))}
          <small>
            {tr(
              "Only applies to All on Home. If every video repeats, keep the full selection.",
            )}
          </small>
        </details>
        <form
          className="phrase"
          onSubmit={(e) => {
            e.preventDefault();
            const w = word.trim();
            if (w && !f.words.some((x) => x.toLowerCase() === w.toLowerCase()))
              change({ ...f, words: [...f.words, w] });
            type("");
          }}
        >
          <input
            aria-label={tr("Filter title phrase")}
            placeholder={tr("Word or phrase")}
            maxLength={70}
            value={word}
            onChange={(e) => type(e.target.value)}
          />
          <button disabled={!word.trim()}>{tr("Add")}</button>
        </form>
        {f.words.map((w) => (
          <button
            key={w}
            onClick={() =>
              change({ ...f, words: f.words.filter((x) => x !== w) })
            }
          >
            {tr("Remove “")}
            {w}”
          </button>
        ))}
        {f.muted.map((c) => (
          <button
            key={c.id}
            onClick={() =>
              change({ ...f, muted: f.muted.filter((x) => x !== c) })
            }
          >
            {tr("Unmute ")}
            {c.name}
          </button>
        ))}
      </section>
    </>
  );
}

type Moment = { video: Video; time: number; collection?: string; note: string };
const moments = () => read<Moment[]>("moments", []);
export function SaveMoment({
  video,
  time,
  excerpt,
  done,
}: {
  video: Video;
  time: number;
  excerpt?: string;
  done: () => void;
}) {
  const { notify } = useContext(Context);
  const [at] = useState(() => Math.max(0, Math.floor(time || 0)));
  const [collection, group] = useState(
    () =>
      moments().find((m) => m.video.id === video.id && m.time === at)
        ?.collection || "",
  );
  const [note, set] = useState(
    () =>
      moments().find((m) => m.video.id === video.id && m.time === at)?.note ??
      excerpt?.slice(0, 300) ??
      "",
  );
  return (
    <form
      className="personal"
      onSubmit={(e) => {
        e.preventDefault();
        const rows = moments().filter(
          (m) => m.video.id !== video.id || m.time !== at,
        );
        store("moments", [
          { video, time: at, collection: collection.trim(), note: note.trim() },
          ...rows,
        ]);
        if (
          !moments().some(
            (m) =>
              m.video.id === video.id &&
              m.time === at &&
              m.note === note.trim(),
          )
        )
          return notify(tr("Couldn’t save on this device"));
        done();
        notify(tr("Saved to You → Moments"));
      }}
    >
      <strong>
        {video.title} · {clock(at)}
      </strong>
      <input
        placeholder={tr("Collection (optional)")}
        maxLength={70}
        value={collection}
        onChange={(e) => group(e.target.value)}
      />
      <textarea
        aria-label={tr("Moment note")}
        maxLength={300}
        value={note}
        onChange={(e) => set(e.target.value)}
        placeholder={tr("Add a private note (optional)")}
      />
      <button className="primaryLocal">{tr("Save moment")}</button>
    </form>
  );
}
function Moments() {
  const { play } = useContext(Context);
  const [rows, set] = useState(moments);
  const [group, select] = useState("");
  return (
    <>
      {!rows.length && (
        <p>
          {tr(
            "Open playback settings and tap Save moment to bookmark a timestamp.",
          )}
        </p>
      )}
      {rows.some((m) => m.collection) && (
        <select
          aria-label={tr("Moment collection")}
          value={group}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">{tr("All collections")}</option>
          {[...new Set(rows.map((m) => m.collection).filter(Boolean))].map(
            (c) => (
              <option key={c}>{c}</option>
            ),
          )}
        </select>
      )}
      {rows
        .filter((m) => !group || m.collection === group)
        .map((m) => (
          <div className="moment" key={m.video.id + ":" + m.time}>
            <button onClick={() => play(m.video, undefined, m.time)}>
              <div className="thumb">
                <Thumbnail id={m.video.id} />
              </div>
              <span>
                {m.video.title}
                <small>
                  {clock(m.time)} · {m.note || m.video.by}
                </small>
              </span>
            </button>
            <button
              aria-label={"Delete moment at " + clock(m.time)}
              onClick={() => {
                const rest = rows.filter((x) => x !== m);
                store("moments", rest);
                set(rest);
              }}
            >
              <Trash2 size={18} />
            </button>
          </div>
        ))}
    </>
  );
}
type Start = (rows: Video[]) => void;
function Smart({ history, start }: { history: Video[]; start: Start }) {
  const { user, play } = useContext(Context);
  const guest = isGuest(user);
  const [kind, pick] = useState("Unfinished");
  const [uploads, set] = useState<Video[]>([]);
  const [token, next] = useState("");
  const [loading, busy] = useState(false),
    [error, fail] = useState(false);
  const [request, load] = useState<string>();
  const remote = kind !== "Unfinished";
  useEffect(() => {
    if (!remote) {
      next("");
      return;
    }
    let active = true;
    busy(true);
    fail(false);
    browse(user, guest ? "Home" : "Subscriptions", "", request)
      .then((page) => {
        if (!active) return;
        set((prev) => (request ? [...prev, ...page.items] : page.items));
        next(page.token);
      })
      .catch(() => {
        if (active) fail(true);
      })
      .finally(() => {
        if (active) busy(false);
      });
    return () => {
      active = false;
    };
  }, [user, remote, request, guest]);
  const choices = read<Record<string, { favorite?: boolean }>>(
    "subscriptions",
    {},
  );
  const follows = new Set(
    read<{ id: string }[]>("following", []).map((x) => x.id),
  );
  const pool = remote ? uploads : [...snapshot("resume"), ...history];
  const filtered = localFilters();
  const videos = [
    ...new Map(
      pool
        .filter(
          (v) =>
            !v.upcoming &&
            !v.live &&
            !v.short &&
            (remote
              ? allowed(v, filtered) &&
                (guest
                  ? follows.has(v.channel)
                  : kind !== "Favorites" || choices[sourceId(v)]?.favorite) &&
                (kind !== "Unwatched" || !progress(v))
              : progress(v) > 0 && progress(v) < 98),
        )
        .map((v) => [v.id, v]),
    ).values(),
  ];
  return (
    <>
      <div className="personalChips">
        {["Unfinished", "Unwatched", guest ? "Following" : "Favorites"].map(
          (k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => {
                if (!remote) set([]);
                if (k === "Unfinished") load(undefined);
                pick(k);
              }}
            >
              {tr(k)}
            </button>
          ),
        )}
      </div>
      <small>
        {!remote
          ? tr("From recent history and resume points")
          : guest
            ? tr("From followed channels in public Home")
            : tr(
                "From loaded subscription pages · Set favorites in Organize channels",
              )}
      </small>
      {!!videos.length && (
        <div className="personalChips">
          <button onClick={() => start(videos)}>
            {tr("Play all · ")}
            {videos.length}
          </button>
          <button onClick={() => start(shuffled(videos))}>
            {tr("Shuffle")}
          </button>
        </div>
      )}
      {videos.map((v) => (
        <button key={v.id} className="smartEntry" onClick={() => play(v)}>
          <div className="thumb">
            <Thumbnail id={v.id} />
          </div>
          <span>
            {v.title}
            <small>{v.by}</small>
          </span>
        </button>
      ))}
      {remote && loading ? (
        <p>{tr("Loading uploads…")}</p>
      ) : remote && error ? (
        <p role="alert">{tr("Couldn’t refresh uploads. Reopen to retry.")}</p>
      ) : !videos.length ? (
        <p>{tr("No matching videos yet.")}</p>
      ) : null}
      {remote && token && !loading && !error && token !== request && (
        <button onClick={() => load(token)}>{tr("Load more uploads")}</button>
      )}
    </>
  );
}

type Day = {
  date: string;
  seconds: number;
  saved: number;
  channels: [string, number][];
};
const days = () => read<Day[]>("viewing", []);
const dayKey = (d: Date) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
export function recordViewing(by: string, seconds: number, saved: number) {
  if (!read("measureViewing", true)) return;
  const date = dayKey(new Date());
  const rows = days();
  const day: Day = rows.find((d) => d.date === date) ?? {
    date,
    seconds: 0,
    saved: 0,
    channels: [],
  };
  day.seconds += seconds;
  day.saved = Math.max(0, day.saved + saved);
  if (by && seconds) {
    const channels = new Map(day.channels);
    channels.set(by, (channels.get(by) || 0) + seconds);
    day.channels = [...channels].sort((a, b) => b[1] - a[1]).slice(0, 40);
  }
  store("viewing", [day, ...rows.filter((d) => d.date !== date)].slice(0, 30));
}
function Viewing() {
  const [enabled, toggle] = useState(() => read("measureViewing", true));
  const [rows, set] = useState(days);
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i - 6);
    return {
      label: d.toLocaleDateString(document.documentElement.lang, {
        weekday: "short",
      }),
      day: rows.find((x) => x.date === dayKey(d)),
    };
  });
  let total = 0,
    saved = 0;
  const channels = new Map<string, number>();
  for (const { day } of week)
    if (day) {
      total += day.seconds;
      saved += day.saved;
      for (const [name, n] of day.channels)
        channels.set(name, (channels.get(name) || 0) + n);
    }
  const max = Math.max(1, ...week.map((d) => d.day?.seconds || 0));
  return (
    <>
      <strong>{tr("Last 7 days")}</strong>
      <div className="timeTotals">
        <div>
          {clock(total)}
          <small>{tr("Watch time")}</small>
        </div>
        <div>
          {clock(saved)}
          <small>{tr("SponsorBlock saved")}</small>
        </div>
      </div>
      {week.map(({ label, day }) => (
        <div key={label} className="dayLine">
          <small>{label}</small>
          <div>
            <i style={{ width: (100 * (day?.seconds || 0)) / max + "%" }} />
          </div>
          <small>{clock(day?.seconds || 0)}</small>
        </div>
      ))}
      {!!channels.size && <strong>{tr("Most watched channels")}</strong>}
      {[...channels]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, n]) => (
          <div className="row" key={name}>
            {name}
            <small>{clock(n)}</small>
          </div>
        ))}
      <label className="row">
        {tr("Track viewing on this device")}
        <input
          role="switch"
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            store("measureViewing", e.target.checked);
            toggle(e.target.checked);
          }}
        />
      </label>
      <small>
        {tr(
          "Estimated from playback outside feed previews. Up to 30 active days kept for this profile on this device.",
        )}
      </small>
      <button
        onClick={() => {
          if (confirm(tr("Clear viewing statistics for this profile?"))) {
            store("viewing", []);
            set([]);
          }
        }}
      >
        {tr("Clear viewing statistics")}
      </button>
    </>
  );
}

export function PersonalLibrary({
  history,
  start,
}: {
  history: Video[];
  start: Start;
}) {
  const { saved } = useContext(Context);
  const [page, show] = useState("");
  return (
    <>
      {(
        [
          ["Collections", ListVideo],
          ["Moments", Bookmark],
          ["Transcripts", ListVideo],
          ["Shorts library", ListVideo],
          ["Smart playlists", ListVideo],
          ["Viewing statistics", ChartColumn],
        ] as const
      ).map(([name, Icon]) => (
        <button key={name} onClick={() => show(name)}>
          <Icon />
          {name}
          <ChevronRight />
        </button>
      ))}
      {page && (
        <Sheet title={page} close={() => show("")}>
          <div className="personal">
            {page === "Shorts library" ? (
              <ClipLibrary />
            ) : page === "Transcripts" ? (
              <TranscriptLibrary />
            ) : page === "Collections" ? (
              <Studio
                items={saved}
                history={history}
                start={(list) => {
                  show("");
                  start(list);
                }}
              />
            ) : page === "Moments" ? (
              <Moments />
            ) : page === "Smart playlists" ? (
              <Smart history={history} start={start} />
            ) : (
              <Viewing />
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
