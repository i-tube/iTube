import { useEffect, useRef, useState, type RefObject } from "react";
import { categories, type Marks } from "./sponsor";
import { clock, type Chapter } from "./chapters";

type Media = RefObject<HTMLVideoElement | null>;
export function SeekZones({
  media,
  step,
  single,
}: {
  media: Media;
  step: number;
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
    const target = Math.min(upper, Math.max(lower, start + step * side));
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
          aria-label={(side < 0 ? "Rewind " : "Forward ") + step + " seconds"}
          className={"seekZone " + (side < 0 ? "rewind" : "forward")}
          onClick={(e) => tap(side, e.detail === 0)}
        >
          {flash * side > 0 && (
            <b>
              {side > 0 ? "⏩" : "⏪"} {Math.abs(flash)}s
            </b>
          )}
        </button>
      ))}
    </>
  );
}
export function Timeline({
  media,
  chapters,
  marks,
  open,
}: {
  media: Media;
  chapters: Chapter[];
  marks: Marks;
  open: () => void;
}) {
  const [position, set] = useState(0),
    [length, duration] = useState(0);
  useEffect(() => {
    const v = media.current!;
    function sync() {
      set(v.currentTime);
      duration(v.duration);
    }
    const events = ["loadedmetadata", "timeupdate", "durationchange", "seeked"];
    for (const name of events) v.addEventListener(name, sync);
    sync();
    return () => {
      for (const name of events) v.removeEventListener(name, sync);
    };
  }, [media]);
  if (!Number.isFinite(length) || length <= 0) return null;
  const pct = (n: number) => Math.min(100, (n / length) * 100) + "%";
  const current = chapters.filter((c) => c.time <= position).at(-1);
  const highlight = marks.highlight;
  return (
    <div className="timeline">
      <div className="track">
        <div className="rail">
          <i style={{ width: pct(position), background: "var(--red)" }} />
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
            <i className="divider" key={c.time} style={{ left: pct(c.time) }} />
          ))}
          {highlight !== undefined && (
            <i className="highlight" style={{ left: pct(highlight) }} />
          )}
        </div>
        <input
          aria-label="Seek"
          type="range"
          min={0}
          step={0.1}
          max={length}
          value={position}
          aria-valuetext={clock(position)}
          onChange={(e) => {
            const t = +e.target.value;
            media.current!.currentTime = t;
            set(t);
          }}
        />
        <span style={{ left: pct(position) }} />
      </div>
      <div className="timing">
        <span>
          {clock(position)} / {clock(length)}
        </span>
        {!!chapters.length && (
          <button aria-label="Chapters" onClick={open}>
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
              Highlight {clock(highlight)}
            </button>
          )}
      </div>
    </div>
  );
}
