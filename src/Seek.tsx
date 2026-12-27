import { tr } from "./locale";
import { useEffect, useRef, useState, type RefObject } from "react";
import { categories, type Marks } from "./sponsor";
import { clock, type Chapter } from "./chapters";

type Media = RefObject<HTMLMediaElement | null>;
export function SeekZones({
  media,
  step,
  forward = step,
  single,
}: {
  media: Media;
  step: number;
  forward?: number;
  single: () => void;
}) {
  const last = useRef({ side: 0, at: 0, total: 0 });
  const [flash, set] = useState(0);
  const timer = useRef(0),
    taps = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(taps.current);
    },
    [],
  );
  function tap(side: number, keyboard: boolean) {
    const video = media.current!;
    const now = performance.now(),
      prior = last.current;
    const same = side === prior.side && now - prior.at < 360;
    clearTimeout(taps.current);
    if (!same && !keyboard) {
      taps.current = window.setTimeout(single, 360);
      last.current = { side, at: now, total: 0 };
      return;
    }
    const start = video.currentTime;
    const ranges = video.seekable;
    const lower = ranges.length ? ranges.start(0) : 0;
    const upper = ranges.length
      ? ranges.end(ranges.length - 1)
      : video.duration;
    if (!Number.isFinite(upper) || upper <= lower) return;
    const target = Math.min(
      upper,
      Math.max(lower, start + (side < 0 ? -step : forward)),
    );
    video.currentTime = target;
    const total = (same ? prior.total : 0) + target - start;
    last.current = { side, at: now, total };
    set(Math.round(total));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => set(0), 700);
  }
  return (
    <>
      {[-1, 1].map((side) => (
        <button
          key={side}
          aria-label={
            (side < 0 ? "Rewind " : "Forward ") +
            (side < 0 ? step : forward) +
            " seconds"
          }
          className={"seekZone " + (side < 0 ? "rewind" : "forward")}
          onClick={(e) => tap(side, e.detail === 0)}
        >
          {flash * side > 0 && (
            <b>
              {side > 0 ? "⏩" : "⏪"} {Math.abs(flash)}
              {tr("s")}
            </b>
          )}
        </button>
      ))}
    </>
  );
}
type Board = NonNullable<
  Awaited<ReturnType<typeof import("./browser").direct>>["board"]
>;
export function Frame({
  board,
  time,
  length,
}: {
  board: Board;
  time: number;
  length: number;
}) {
  const {
    columns,
    rows,
    thumbnail_count,
    interval,
    template_url,
    thumbnail_width,
    thumbnail_height,
  } = board;
  const index = Math.min(
    thumbnail_count - 1,
    Math.floor(
      interval > 0
        ? (time * 1000) / interval
        : (time / length) * thumbnail_count,
    ),
  );
  const tile = index % (columns * rows);
  const url = template_url.replace(
    "$M",
    String(Math.floor(index / (columns * rows))),
  );
  return (
    <div
      className="storyFrame"
      style={{ aspectRatio: thumbnail_width + "/" + thumbnail_height }}
    >
      <img
        alt=""
        referrerPolicy="no-referrer"
        src={url}
        key={url}
        onError={(e) => (e.currentTarget.hidden = true)}
        style={{
          width: columns * 100 + "%",
          height: rows * 100 + "%",
          left: -(tile % columns) * 100 + "%",
          top: -Math.floor(tile / columns) * 100 + "%",
        }}
      />
    </div>
  );
}
// WebKit exposes switch feedback on iPhone without navigator.vibrate.
// Keep this synchronous with the pointer gesture. Feedback is optional.
function chapterTick() {
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(8);
      return;
    }
    const input = document.createElement("input");
    if (!("switch" in input)) return;
    input.type = "checkbox";
    input.setAttribute("switch", "");
    input.tabIndex = -1;
    const label = document.createElement("label");
    label.hidden = true;
    label.append(input);
    document.body.append(label);
    try {
      label.click();
    } finally {
      label.remove();
    }
  } catch {
    /* Unsupported feedback must never interrupt a seek. */
  }
}

export function Timeline({
  selection,
  short,
  board,
  media,
  chapters,
  marks,
  open,
}: {
  media: Media;
  short: boolean;
  selection?: { a: number; b?: number };
  board?: Board;
  chapters: Chapter[];
  marks: Marks;
  open: () => void;
}) {
  const [recentSeek, feedback] = useState(false);
  const fade = useRef(0);
  useEffect(() => () => clearTimeout(fade.current), []);
  const [preview, show] = useState<{
    time: number;
    fine: boolean;
    precise?: boolean;
    cancel?: boolean;
  }>();
  const drag = useRef<{
    x: number;
    y: number;
    raw: number;
    cancel?: boolean;
    origin: number;
    lastTick: number;
    time: number;
    id: number;
  } | null>(null);
  const [left, toggleLeft] = useState(false),
    [rate, setRate] = useState(1);
  const [position, set] = useState(0),
    [length, duration] = useState(0);
  useEffect(() => {
    const v = media.current!;
    function sync() {
      setRate(v.playbackRate || 1);
      set(v.currentTime);
      duration(v.duration);
    }
    function cancel() {
      drag.current = null;
      show(undefined);
    }
    const rotation = matchMedia("(orientation: landscape)");
    rotation.addEventListener("change", cancel);
    const events = [
      "ratechange",
      "loadedmetadata",
      "timeupdate",
      "durationchange",
      "seeked",
    ];
    for (const name of events) v.addEventListener(name, sync);
    sync();
    return () => {
      rotation.removeEventListener("change", cancel);
      for (const name of events) v.removeEventListener(name, sync);
    };
  }, [media]);
  if (!Number.isFinite(length) || length <= 0) return null;
  const pct = (n: number) => Math.min(100, (n / length) * 100) + "%";
  const display = preview?.time ?? position;
  const current = chapters.reduce<Chapter | undefined>(
    (prev, c) => (c.time <= display ? c : prev),
    undefined,
  );
  function seek(t: number) {
    media.current!.currentTime = t;
    set(t);
    if (short) {
      clearTimeout(fade.current);
      feedback(true);
      fade.current = window.setTimeout(() => feedback(false), 600);
    }
  }
  function snap(time: number, width: number) {
    if (short || !width) return time;
    const radius = Math.min(3, (length * 6) / width);
    let closest = time,
      distance = radius;
    for (const c of chapters) {
      const diff = Math.abs(c.time - time);
      if (c.time > 0 && c.time < length && diff <= distance) {
        closest = c.time;
        distance = diff;
      }
    }
    return closest;
  }
  function move(e: React.PointerEvent<HTMLInputElement>) {
    const from = drag.current;
    if (!from || from.id !== e.pointerId) return;
    const lift = from.y - e.clientY;
    // Below the rail cancels. In landscape the rail is near the bottom,
    // so the far edge above the precision range is also a cancel target.
    from.cancel =
      !short &&
      (lift < (from.cancel ? -38 : -56) ||
        lift > Math.max(175, from.y * 0.8) - (from.cancel ? 12 : 0));
    if (from.cancel) {
      from.x = e.clientX;
      show({ time: from.origin, fine: false, cancel: true });
      return;
    }
    const fine = lift > (preview?.fine ? 22 : 38);
    const precise = lift > (preview?.precise ? 80 : 100);
    const delta =
      ((e.clientX - from.x) * length) /
      e.currentTarget.getBoundingClientRect().width;
    const previous = from.time;
    from.raw = Math.max(
      0,
      Math.min(
        length,
        from.raw +
          delta *
            (precise
              ? Math.min(0.025, 10 / length)
              : fine
                ? Math.min(0.1, 60 / length)
                : 1),
      ),
    );
    // Keep a snapped boundary stable through small finger jitter.
    const holding =
      !fine &&
      previous > 0 &&
      Math.abs(from.raw - previous) <
        Math.min(4.5, (length * 9) / e.currentTarget.clientWidth) &&
      chapters.some((c) => c.time === previous);
    from.time = holding
      ? previous
      : fine
        ? Math.min(length, Math.round(from.raw * 10) / 10)
        : snap(from.raw, e.currentTarget.getBoundingClientRect().width);
    from.x = e.clientX;
    if (
      e.timeStamp - from.lastTick >= 70 &&
      chapters.some(
        (c) => c.time > 0 && previous < c.time !== from.time < c.time,
      )
    ) {
      from.lastTick = e.timeStamp;
      chapterTick();
    }
    show({ time: from.time, fine, precise });
  }
  const highlight = marks.highlight;
  const strip = preview?.fine && board;
  const spacing = board
    ? board.interval > 0
      ? board.interval / 1000
      : length / board.thumbnail_count
    : 0;
  return (
    <div className="timeline">
      {preview && (
        <div
          className="scrub"
          style={{
            left: strip
              ? "50%"
              : "clamp(min(139px,50%)," +
                pct(display) +
                ",100% - min(139px,50%))",
          }}
        >
          {preview.cancel && (
            <strong role="status">{tr("Release to cancel")}</strong>
          )}
          {strip ? (
            <div className="storyStrip">
              {[-2, -1, 0, 1, 2].map((n) => (
                <div key={n}>
                  {display + n * spacing >= 0 &&
                    display + n * spacing <= length && (
                      <Frame
                        board={strip}
                        time={display + n * spacing}
                        length={length}
                      />
                    )}
                </div>
              ))}
            </div>
          ) : (
            board && <Frame board={board} time={display} length={length} />
          )}
          {!preview.fine && !preview.cancel && board && (
            <small>{tr("Pull up for precise seeking")}</small>
          )}
          <strong>
            {clock(display)}
            {preview.fine && "." + (Math.round(display * 10) % 10)}
            {preview.precise
              ? tr(" · Extra fine")
              : preview.fine
                ? tr(" · Fine")
                : current && current.time > 0 && current.time === display
                  ? tr(" · Chapter")
                  : ""}
            {!preview.cancel &&
              drag.current &&
              Math.abs(display - drag.current.origin) >= 1 && (
                <span className="seekDelta">
                  {" "}
                  {display >= drag.current.origin ? "+" : "−"}
                  {clock(Math.abs(display - drag.current.origin))}
                </span>
              )}
          </strong>
          {preview.fine && (
            <small>
              {preview.precise
                ? tr("Slide for tenths of a second")
                : tr("Pull higher for extra precision")}
            </small>
          )}
          {current && (
            <small key={current.time} className="scrubChapter">
              {current.title}
            </small>
          )}
        </div>
      )}
      <div
        className="track"
        data-seeking={(short && (!!preview || recentSeek)) || undefined}
      >
        <div className="rail">
          <i
            style={{
              width: pct(display),
              background: "var(--played, var(--red))",
            }}
          />
          {marks.parts.map((p) => (
            <i
              key={p.category + p.start}
              style={{
                left: pct(p.start),
                width: pct(p.end - p.start),
                background: categories[p.category][1],
              }}
            />
          ))}
          {chapters.map((c) => (
            <i
              className="divider"
              data-active={(!!preview && current === c) || undefined}
              key={c.time}
              style={{ left: pct(c.time) }}
            />
          ))}
          {selection?.b && (
            <i
              className="practiceSpan"
              style={{
                left: pct(selection.a),
                width: pct(selection.b - selection.a),
              }}
            />
          )}
          {highlight !== undefined && (
            <i className="highlight" style={{ left: pct(highlight) }} />
          )}
        </div>
        <input
          aria-label={tr("Seek")}
          type="range"
          min={0}
          step={0.1}
          max={length}
          value={display}
          aria-valuetext={
            preview?.fine
              ? clock(display) + "." + (Math.round(display * 10) % 10)
              : clock(display)
          }
          onPointerDown={(e) => {
            if (e.button !== 0 || drag.current) return;
            e.preventDefault();
            const r = e.currentTarget.getBoundingClientRect();
            const time = Math.max(
              0,
              Math.min(length, ((e.clientX - r.left) * length) / r.width),
            );
            drag.current = {
              id: e.pointerId,
              lastTick: -Infinity,
              x: e.clientX,
              y: e.clientY,
              raw: time,
              origin: media.current!.currentTime,
              time: snap(time, r.width),
            };
            e.currentTarget.setPointerCapture(e.pointerId);
            show({ time: drag.current.time, fine: false });
          }}
          onPointerMove={move}
          onPointerUp={(e) => {
            if (drag.current?.id !== e.pointerId) return;
            move(e);
            if (!drag.current.cancel) seek(drag.current.time);
            drag.current = null;
            show(undefined);
          }}
          onLostPointerCapture={(e) => {
            if (drag.current?.id === e.pointerId) {
              drag.current = null;
              show(undefined);
            }
          }}
          onPointerCancel={() => {
            drag.current = null;
            show(undefined);
          }}
          onChange={(e) => {
            if (!drag.current) seek(+e.target.value);
          }}
        />
        <span
          aria-hidden
          style={{
            left: short
              ? "clamp(7px," + pct(display) + ",100% - 7px)"
              : pct(display),
          }}
        />
      </div>
      <div className="timing">
        <button
          className="timeDisplay"
          aria-label={tr("Toggle remaining time")}
          aria-pressed={left}
          onClick={() => toggleLeft(!left)}
        >
          {left
            ? "−" + clock((length - position) / rate) + " · " + rate + "×"
            : clock(position) + " / " + clock(length)}
        </button>
        {!!chapters.length && (
          <button aria-label={tr("Chapters")} onClick={open}>
            {current?.title || "Chapters"} ›
          </button>
        )}
        {highlight !== undefined &&
          highlight < length &&
          position < highlight && (
            <button
              className="jump"
              onClick={() => {
                media.current!.currentTime = highlight;
              }}
            >
              {tr("Highlight ")}
              {clock(highlight)}
            </button>
          )}
      </div>
    </div>
  );
}
