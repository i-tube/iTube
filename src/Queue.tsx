import { SavedQueues } from "./SavedQueues";
import { tr } from "./locale";
import { Transfer } from "./Transfer";
import { GripVertical, Repeat, Shuffle } from "lucide-react";
import { NewPlaylist } from "./Playlists";
import { isGuest } from "./guest";
import { Context, read } from "./library";
import { moments } from "./Moments";
import { clock, timestamp } from "./chapters";
import { useEffect, useContext, useState } from "react";
import { shuffled } from "./Collections";
import { ChevronUp, ChevronDown, X, Play } from "lucide-react";
import type { Video } from "./browser";
import { progress } from "./library";
import { Thumbnail, Sheet } from "./library";
import { estimates } from "./estimates";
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
    timing?: boolean;
    restored?: boolean;
  }>();
  function remove(after: Video[], timing = false) {
    remember({ before: items, after, repeat, timing });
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
        <SavedQueues
          starts={(rows, change) => <QueueStarts items={rows} apply={change} />}
          items={items}
          current={current}
          apply={(after) => {
            remember({ before: items, after, repeat, restored: true });
            update(after);
          }}
        />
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
            {undo.restored
              ? tr("Undo queue change")
              : undo.timing
                ? tr("Undo start change")
                : undo.before.length < items.length
                  ? tr("Undo addition")
                  : undo.before.length === items.length
                    ? tr("Undo reorder")
                    : tr("Undo removal")}
          </button>
        )}
        {items.length ? (
          <>
            <QueueTime items={items} repeat={repeat} />
            <QueueStarts items={items} apply={(next) => remove(next, true)} />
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
                  <span className="queueCaption">
                    <strong>{v.title}</strong>
                    {v.queueStart !== undefined && editable(v) && (
                      <small>
                        {tr("Fixed start")} · {clock(v.queueStart)}
                      </small>
                    )}
                  </span>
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

function automatic({ queueStart, ...video }: Video): Video {
  return video;
}
const editable = (v: Video) => !v.live && !v.upcoming && !v.short;

function QueueStarts({
  items,
  apply,
}: {
  items: Video[];
  apply: (items: Video[]) => void;
}) {
  const [id, choose] = useState("");
  const choices = items.filter(editable);
  const current = choices.find((v) => v.id === id) ?? choices[0];
  if (!current) return null;
  return (
    <details className="queueStarts">
      <summary>{tr("Queue start times")}</summary>
      <div className="startForm">
        <select
          aria-label={tr("Queued video")}
          value={current.id}
          onChange={(e) => choose(e.target.value)}
        >
          {choices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.title || v.id}
            </option>
          ))}
        </select>
        <StartEditor
          key={current.id + ":" + current.queueStart}
          video={current}
          setStart={(time) =>
            apply(
              items.map((v) =>
                v.id !== current.id
                  ? v
                  : time === undefined
                    ? automatic(v)
                    : { ...v, queueStart: time },
              ),
            )
          }
        />
        {choices.length > 1 &&
          choices.some((v) => v.queueStart !== undefined) && (
            <button
              onClick={() =>
                apply(items.map((v) => (editable(v) ? automatic(v) : v)))
              }
            >
              {tr("Reset all video starts")}
            </button>
          )}
      </div>
    </details>
  );
}
function StartEditor({
  video,
  setStart,
}: {
  video: Video;
  setStart: (time?: number) => void;
}) {
  const local = read<{ time: number; length: number } | null>(
    "pos:" + video.id,
    null,
  );
  const [normal] = estimates([automatic(video)]);
  const length = local?.length || timestamp(video.duration || "") || 0;
  const stop = Math.min(length || Infinity, video.sectionEnd || Infinity);
  const initial = video.queueStart ?? normal.start;
  const [draft, enter] = useState(() => clock(initial));
  const time = timestamp(draft.trim());
  const valid = time !== undefined && time < stop;
  const marks = moments()
    .filter((m) => m.video.id === video.id && m.time >= 0 && m.time < stop)
    .sort((a, b) => a.time - b.time);
  const [estimate] = estimates([{ ...video, queueStart: time }]);
  return (
    <>
      <small role="status">
        {video.queueStart === undefined
          ? tr("Automatic resume")
          : tr("Fixed start")}{" "}
        · {clock(initial)}
      </small>
      <div className="startNudge">
        <button
          aria-label={tr("Start 10 seconds earlier")}
          disabled={!time}
          onClick={() => enter(clock(Math.max(0, (time ?? 0) - 10)))}
        >
          −10
        </button>
        <input
          aria-label={tr("Start time in queue")}
          value={draft}
          placeholder="0:00"
          autoComplete="off"
          aria-invalid={!valid}
          onChange={(e) => enter(e.target.value)}
        />
        <button
          aria-label={tr("Start 10 seconds later")}
          disabled={time === undefined || time + 10 >= stop}
          onClick={() => enter(clock((time ?? 0) + 10))}
        >
          +10
        </button>
      </div>
      {!valid ? (
        <small role="alert">
          {tr(
            time === undefined ? "Use m:ss or h:mm:ss" : "Time outside video",
          )}
        </small>
      ) : (
        <small>
          {estimate.rate
            ? clock(estimate.seconds) +
              " " +
              tr("remaining at") +
              " " +
              estimate.rate +
              "×"
            : tr("Duration unknown")}
        </small>
      )}
      <div className="startChoices">
        <button onClick={() => enter("0:00")}>{tr("Beginning")}</button>
        {local && local.time > 0 && local.time < stop && (
          <button onClick={() => enter(clock(local.time))}>
            {tr("On this device")} · {clock(local.time)}
          </button>
        )}
        {video.progress > 0 &&
          video.progress < 100 &&
          length > 0 &&
          (length * video.progress) / 100 < stop && (
            <button
              onClick={() => enter(clock((length * video.progress) / 100))}
            >
              {tr("Video progress")} · {video.progress}%
            </button>
          )}
      </div>
      {!!marks.length && (
        <select
          aria-label={tr("Start from a moment")}
          value=""
          onChange={(e) => enter(e.target.value)}
        >
          <option disabled value="">
            {tr("Start from a moment")}
          </option>
          {marks.map((m) => (
            <option key={m.time} value={clock(m.time)}>
              {clock(m.time)} · {m.note || m.collection || video.title}
            </option>
          ))}
        </select>
      )}
      <button
        className="applyStart"
        disabled={!valid || time === video.queueStart}
        onClick={() => setStart(time)}
      >
        {tr("Set start time")}
      </button>
      {video.queueStart !== undefined && (
        <button onClick={() => setStart()}>{tr("Use automatic resume")}</button>
      )}
      <small>
        {tr(
          "Applies to this queue entry only. Saved progress stays unchanged.",
        )}
      </small>
    </>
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
      case "Fixed start":
        return editable(v) && v.queueStart !== undefined;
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
          "Fixed start",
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
