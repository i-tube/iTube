import { tr } from "./locale";
import { Transfer } from "./Transfer";
import { GripVertical, Repeat, Shuffle } from "lucide-react";
import { NewPlaylist } from "./Playlists";
import { isGuest } from "./guest";
import { Context, read, type Position } from "./library";
import { clock } from "./chapters";
import { useEffect, useContext, useState } from "react";
import { shuffled } from "./Collections";
import { ChevronUp, ChevronDown, X, Play } from "lucide-react";
import type { Video } from "./browser";
import { progress } from "./library";
import { Thumbnail, Sheet } from "./library";
function estimates(items: Video[]) {
  const presets = read("speedPresets", { regular: 1, long: 1, short: 1 });
  const channels = read<Record<string, number>>("channelSpeeds", {});
  return items.map((v) => {
    const saved = read<Position | null>("pos:" + v.id, null);
    const length =
      saved?.length ||
      (/^([0-9]+:){1,2}[0-9]{2}$/.test(v.duration)
        ? v.duration.split(":").reduce((n, t) => n * 60 + Number(t), 0)
        : 0);
    if (v.live || v.upcoming || !length) {
      return { v, seconds: 0, rate: 0 };
    }
    const position = saved?.time ?? ((v.progress || 0) * length) / 100;
    const start =
      v.queueStart ?? (position >= 10 && position < length - 10 ? position : 0);
    const speed =
      channels[v.channel] ??
      presets[v.short ? "short" : length >= 1800 ? "long" : "regular"];
    const rate =
      Number.isFinite(speed) && speed >= 0.5 && speed <= 2 ? speed : 1;
    return { v, seconds: Math.max(0, length - start) / rate, rate };
  });
}
function QueueTime({ items, repeat }: { items: Video[]; repeat: boolean }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const times = estimates(items);
  const rates = new Set(times.map((t) => t.rate).filter(Boolean));
  const seconds = times.reduce((n, t) => n + t.seconds, 0);
  const missing = times.filter((t) => !t.rate).length;
  const pace = rates.size > 1 ? "saved speeds" : [...rates][0] + "×";
  return (
    <div className="queueTime">
      <strong>
        {items.length}
        {tr(" queued ·")}{" "}
        {seconds
          ? clock(seconds) + (missing ? "+" : "")
          : tr("Duration unknown")}
      </strong>
      <small>
        {missing
          ? missing + " without a known duration"
          : repeat
            ? "Per loop at " + pace
            : "Finish around " +
              new Date(now + seconds * 1000).toLocaleTimeString(
                document.documentElement.lang,
                {
                  hour: "2-digit",
                  minute: "2-digit",
                },
              ) +
              " if started now at " +
              pace}
      </small>
    </div>
  );
}
export function Queue({
  current,
  receive,
  items,
  listen,
  repeat,
  cycle,
  play,
  update,
  close,
}: {
  current?: Video;
  receive: (v: Video[]) => void;
  items: Video[];
  listen: () => void;
  repeat: boolean;
  cycle: (v: boolean) => void;
  play: (v: Video) => void;
  update: (items: Video[]) => void;
  close: () => void;
}) {
  const { user, saved } = useContext(Context);
  const channels = new Set(read<string[]>("listenChannels", []));
  const ids = new Set([current?.id, ...items.map((x) => x.id)]);
  const episodes = saved
    .filter((v) => {
      if (
        !channels.has(v.channel) ||
        ids.has(v.id) ||
        v.live ||
        v.short ||
        v.upcoming ||
        progress(v) >= 95
      )
        return false;
      ids.add(v.id);
      return true;
    })
    .slice(0, Math.max(0, 100 - items.length));
  const [drag, dragTo] = useState<{ from: number; to: number }>();
  const [undo, remember] = useState<{
    before: Video[];
    after: Video[];
    repeat: boolean;
  }>();
  function remove(after: Video[]) {
    remember({ before: items, after, repeat });
    update(after);
  }
  function move(i: number, d: number) {
    const next = items.slice();
    next.splice(i + d, 0, ...next.splice(i, 1));
    remove(next);
  }
  return (
    <Sheet title={tr("Queue")} close={close}>
      <div className="upNext">
        <Transfer current={current} items={items} receive={receive} />
        {episodes.length > 0 && (
          <button
            className="channelMore"
            onClick={() => remove([...items, ...episodes])}
          >
            {tr("Append ")}
            {episodes.length}
            {tr(" saved from listening channels")}
          </button>
        )}
        {undo?.after === items && (
          <button
            className="undoQueue"
            onClick={() => {
              update(undo.before);
              if (!items.length) cycle(undo.repeat);
              remember(undefined);
            }}
          >
            {undo.before.length < items.length
              ? tr("Undo addition")
              : undo.before.length === items.length
                ? tr("Undo reorder")
                : tr("Undo removal")}
          </button>
        )}
        {items.length ? (
          <>
            <QueueTime items={items} repeat={repeat} />
            {items.length > 1 && (
              <QueuePlanner
                key={items.map((v) => v.id).join(",")}
                items={items}
                apply={remove}
              />
            )}
            {!items[0].short && !items[0].live && (
              <button className="undoQueue" onClick={listen}>
                {tr("Listen to queue")}
              </button>
            )}
            {!isGuest(user) &&
              (items.length <= 100 ? (
                <NewPlaylist queue={items} done={close} />
              ) : (
                <small>
                  {tr("Save up to 100 queued videos as a private playlist.")}
                </small>
              ))}
            {items.some((v) => progress(v) >= 98) && (
              <button
                onClick={() => remove(items.filter((v) => progress(v) < 98))}
              >
                {tr("Remove finished videos")}
              </button>
            )}
            <div className="row">
              <button onClick={() => play(items[0])}>
                <Play size={18} />
                {tr("Play next")}
              </button>
              <button
                aria-label={tr("Shuffle queue")}
                onClick={() => remove(shuffled(items))}
              >
                <Shuffle size={19} />
              </button>
              <button
                aria-label={tr("Repeat queue")}
                aria-pressed={repeat}
                onClick={() => cycle(!repeat)}
              >
                <Repeat size={19} />
              </button>
              <button onClick={() => remove([])}>{tr("Clear queue")}</button>
            </div>
            {items.map((v, i) => (
              <div
                key={v.id}
                data-index={i}
                data-target={drag?.to === i}
                className="queueItem"
              >
                <button onClick={() => play(v)}>
                  <Thumbnail id={v.id} />
                  <strong>{v.title}</strong>
                </button>
                <button
                  className="sortGrip"
                  aria-label={"Drag " + v.title}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragTo({ from: i, to: i });
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const dialog = e.currentTarget.closest("dialog")!;
                    const rect = dialog.getBoundingClientRect();
                    if (e.clientY > rect.bottom - 42) dialog.scrollTop += 15;
                    if (e.clientY < rect.top + 90) dialog.scrollTop -= 15;
                    const target = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.closest<HTMLElement>(".queueItem");
                    if (target)
                      dragTo({ from: i, to: Number(target.dataset.index) });
                  }}
                  onPointerUp={() => {
                    if (drag && drag.from !== drag.to)
                      move(drag.from, drag.to - drag.from);
                    dragTo(undefined);
                  }}
                  onLostPointerCapture={() => dragTo(undefined)}
                >
                  <GripVertical size={19} />
                </button>
                <button
                  aria-label={"Move up " + v.title}
                  disabled={!i}
                  onClick={() => move(i, -1)}
                >
                  <ChevronUp />
                </button>
                <button
                  aria-label={"Move down " + v.title}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDown />
                </button>
                <button
                  aria-label={"Remove " + v.title}
                  onClick={() => remove(items.filter((x) => x.id !== v.id))}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </>
        ) : (
          <p>{tr("Open a video’s menu to add it to the queue.")}</p>
        )}
      </div>
    </Sheet>
  );
}

function QueuePlanner({
  items,
  apply,
}: {
  items: Video[];
  apply: (v: Video[]) => void;
}) {
  const [open, toggle] = useState(false);
  const [query, search] = useState("");
  const [filter, choose] = useState("All");
  const [minutes, budget] = useState(30);
  const [ids, select] = useState(new Set<string>());
  if (!open)
    return (
      <button className="undoQueue" onClick={() => toggle(true)}>
        {tr("Plan queue")}
      </button>
    );
  const times = estimates(items);
  const matches = times.filter(({ v, seconds }) => {
    if (
      ![v.title, v.by, v.channel]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
      return false;
    switch (filter) {
      case "In progress":
        return progress(v) > 0 && progress(v) < 98;
      case "Unwatched":
        return !progress(v);
      case "Shorts":
        return v.short;
      case "Under 10 minutes":
        return seconds > 0 && seconds <= 600;
      case "Unknown duration":
        return !seconds;
      default:
        return true;
    }
  });
  const selected = items.filter((v) => ids.has(v.id));
  const rest = items.filter((v) => !ids.has(v.id));
  function fit() {
    let left = minutes * 60;
    const next = new Set<string>();
    for (const { v, seconds } of matches)
      if (seconds > 0 && seconds <= left) {
        next.add(v.id);
        left -= seconds;
      }
    select(next);
  }
  function alternate() {
    const pending = items.slice(),
      result: Video[] = [];
    while (pending.length) {
      const index = pending.findIndex(
        (v) =>
          (v.channel || v.by) !== (result.at(-1)?.channel || result.at(-1)?.by),
      );
      result.push(...pending.splice(Math.max(0, index), 1));
    }
    apply(result);
  }
  return (
    <section className="queuePlan">
      <div>
        <strong>{tr("Plan queue")}</strong>
        <button onClick={() => toggle(false)}>{tr("Done")}</button>
      </div>
      <input
        type="search"
        aria-label={tr("Find in queue")}
        placeholder={tr("Title or channel")}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <select
        aria-label={tr("Filter queue")}
        value={filter}
        onChange={(e) => choose(e.target.value)}
      >
        {[
          "All",
          "In progress",
          "Unwatched",
          "Shorts",
          "Under 10 minutes",
          "Unknown duration",
        ].map((f) => (
          <option key={f} value={f}>
            {tr(f)}
          </option>
        ))}
      </select>
      <div>
        <button
          onClick={() =>
            select(new Set([...ids, ...matches.map((t) => t.v.id)]))
          }
        >
          {tr("Select matches")}
        </button>
        <button onClick={() => select(new Set())}>{tr("Deselect all")}</button>
      </div>
      <div>
        <select
          value={minutes}
          aria-label={tr("Time available")}
          onChange={(e) => budget(+e.target.value)}
        >
          {[10, 15, 30, 45, 60, 90, 120].map((m) => (
            <option key={m} value={m}>
              {m} min
            </option>
          ))}
        </select>
        <button onClick={fit}>{tr("Select what fits")}</button>
      </div>
      <small>
        {tr("Replaces selection in queue order. Skips unknown lengths.")}
      </small>
      <div className="planList">
        {matches.map(({ v, seconds }) => (
          <label key={v.id}>
            <input
              type="checkbox"
              checked={ids.has(v.id)}
              onChange={() => {
                const next = new Set(ids);
                if (!next.delete(v.id)) next.add(v.id);
                select(next);
              }}
            />
            <span>
              {v.title}
              <small>{v.by}</small>
            </span>
            <small>{seconds ? clock(seconds) : "—"}</small>
          </label>
        ))}
        {!matches.length && tr("No matches")}
      </div>
      <strong aria-live="polite">
        {tr("Selected")} · {selected.length} / {items.length}
      </strong>
      {selected.length > 0 && (
        <>
          <QueueTime items={selected} repeat={false} />
          <div>
            <button
              disabled={!rest.length}
              onClick={() => apply([...selected, ...rest])}
            >
              {tr("Move to front")}
            </button>
            <button
              disabled={!rest.length}
              onClick={() => apply([...rest, ...selected])}
            >
              {tr("Move to end")}
            </button>
            <button onClick={() => apply(rest)}>{tr("Remove selected")}</button>
          </div>
        </>
      )}
      <small>{tr("Reorder entire queue")}</small>
      <div>
        <button
          onClick={() =>
            apply(
              times
                .sort(
                  (a, b) => (a.seconds || Infinity) - (b.seconds || Infinity),
                )
                .map((t) => t.v),
            )
          }
        >
          {tr("Shortest first")}
        </button>
        <button
          onClick={() =>
            apply(times.sort((a, b) => b.seconds - a.seconds).map((t) => t.v))
          }
        >
          {tr("Longest first")}
        </button>
        <button onClick={alternate}>{tr("Space out channels")}</button>
      </div>
    </section>
  );
}
