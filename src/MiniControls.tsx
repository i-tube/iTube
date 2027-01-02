import type { MiniLayout } from "./gestures";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  Pause,
  Play,
  RotateCw,
  PictureInPicture2,
  ListVideo,
  SkipForward,
  SkipBack,
} from "lucide-react";
import { clock, type Chapter } from "./chapters";
import { tr } from "./locale";

type Media = RefObject<HTMLMediaElement | null>;
function observe(el: HTMLMediaElement, sync: () => void) {
  const events = [
    "timeupdate",
    "seeked",
    "durationchange",
    "loadedmetadata",
    "emptied",
    "ratechange",
    "playing",
  ];
  events.forEach((name) => el.addEventListener(name, sync));
  sync();
  return () => events.forEach((name) => el.removeEventListener(name, sync));
}

// Paint immediately on minimize, even when paused. Avoid rendering the feed on each tick.
export function MiniProgress({ media, live }: { media: Media; live: boolean }) {
  const bar = useRef<HTMLSpanElement>(null);
  // On queue advance the parent attaches the new video in its layout effect.
  useEffect(() => {
    const el = media.current;
    if (!el || live) return;
    return observe(el, () => {
      const fraction = el.currentTime / el.duration;
      if (bar.current)
        bar.current.style.width =
          (Number.isFinite(fraction)
            ? Math.max(0, Math.min(1, fraction)) * 100
            : 0) + "%";
    });
  }, [media, live]);
  return live ? null : <span ref={bar} className="miniBar" aria-hidden />;
}

type Props = {
  layout: (action: MiniLayout) => void;
  media: Media;
  live: boolean;
  title: string;
  author: string;
  chapters: Chapter[];
  paused: boolean;
  toggle: () => void;
  error: string;
  retry: () => void;
  previous?: () => void;
  next?: () => void;
  nextTitle?: string;
  queue: () => void;
  pip?: () => void;
  inPip: boolean;
  step: number;
};
export function MiniControls({
  layout,
  media,
  live,
  title,
  author,
  chapters,
  paused,
  toggle,
  error,
  retry,
  previous,
  next,
  nextTitle,
  queue,
  pip,
  inPip,
  step,
}: Props) {
  const [sample, update] = useState({ time: 0, length: 0, rate: 1 });
  useLayoutEffect(() => {
    const el = media.current;
    if (!el) return;
    return observe(el, () =>
      update({
        time: el.currentTime,
        length: el.duration,
        rate: el.playbackRate || 1,
      }),
    );
  }, [media]);
  const { time, length, rate } = sample;
  const seekable = !live && Number.isFinite(length) && length > 0 && !error;
  const current = chapters.filter((c) => c.time <= time).at(-1);
  const following = chapters.find((c) => c.time > time && c.time < length);
  const previousChapter = chapters
    .filter((c) => c.time < (current?.time ?? 0))
    .at(-1);
  const [undo, remember] = useState<number>();
  const scrubbing = useRef(false);
  function seek(t: number, save = true) {
    const el = media.current;
    if (!el || !seekable || !Number.isFinite(t)) return;
    if (save && !scrubbing.current) remember(el.currentTime);
    el.currentTime = Math.max(0, Math.min(t, length - 0.1));
    update({ ...sample, time: el.currentTime });
  }
  return (
    <div className="list miniControls">
      <strong>{title}</strong>
      <small>
        {author}
        {live ? " · " + tr("Live") : ""}
      </small>
      {error && <p role="alert">{tr(error)}</p>}
      {seekable && (
        <>
          <input
            type="range"
            min={0}
            max={length}
            step={1}
            value={time}
            aria-label={tr("Mini-player position")}
            aria-valuetext={clock(time)}
            onPointerDown={() => {
              remember(time);
              scrubbing.current = true;
            }}
            onPointerUp={() => {
              scrubbing.current = false;
            }}
            onPointerCancel={() => {
              scrubbing.current = false;
            }}
            onBlur={() => {
              scrubbing.current = false;
            }}
            onChange={(e) => seek(e.currentTarget.valueAsNumber)}
          />
          <div className="miniTimes">
            <span>
              {clock(time)} / {clock(length)}
            </span>
            <span>
              {clock(Math.max(0, Math.ceil((length - time) / rate)))}{" "}
              {tr("left")} · {rate}×
            </span>
          </div>
        </>
      )}
      <div className="miniTransport">
        {previous && (
          <button aria-label={tr("Previous video")} onClick={previous}>
            <SkipBack />
          </button>
        )}
        {seekable && (
          <button
            aria-label={tr("Seek backward")}
            onClick={() => seek(time - step)}
          >
            −{step}s
          </button>
        )}
        <button
          onClick={error ? retry : toggle}
          aria-label={tr(error ? "Retry" : paused ? "Play" : "Pause")}
        >
          {error ? (
            <RotateCw />
          ) : paused ? (
            <Play fill="currentColor" />
          ) : (
            <Pause fill="currentColor" />
          )}
        </button>
        {seekable && (
          <button
            aria-label={tr("Seek forward")}
            onClick={() => seek(time + step)}
          >
            +{step}s
          </button>
        )}
        {next && (
          <button aria-label={tr("Next video")} onClick={next}>
            <SkipForward />
          </button>
        )}
      </div>
      {seekable && chapters.length > 0 && (
        <label className="row">
          {tr("Chapter")}
          <select
            aria-label={tr("Jump to chapter")}
            value={current?.time ?? ""}
            onChange={(e) => seek(Number(e.target.value))}
          >
            {!current && (
              <option value="" disabled>
                {tr("Choose a chapter")}
              </option>
            )}
            {chapters.map((c) => (
              <option key={c.time} value={c.time}>
                {clock(c.time)} · {c.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {seekable && current && (
        <small>
          {current.title} ·{" "}
          {clock(
            Math.max(0, Math.ceil(((following?.time ?? length) - time) / rate)),
          )}{" "}
          {tr("left in chapter")}
        </small>
      )}
      {seekable && chapters.length > 0 && (
        <div className="miniChoices">
          <button
            disabled={!previousChapter}
            onClick={() => previousChapter && seek(previousChapter.time)}
          >
            {tr("Previous chapter")}
          </button>
          <button
            disabled={!current}
            onClick={() => current && seek(current.time)}
          >
            {tr("Restart chapter")}
          </button>
          <button
            disabled={!following}
            onClick={() => following && seek(following.time)}
          >
            {tr("Next chapter")}
          </button>
        </div>
      )}
      {seekable && undo !== undefined && (
        <button
          onClick={() => {
            seek(undo, false);
            remember(undefined);
          }}
        >
          {tr("Undo seek")} · {clock(undo)}
        </button>
      )}
      <details className="miniLayout">
        <summary>{tr("Position and size")}</summary>
        {(
          [
            ["Top left", "Top right", "Bottom left", "Bottom right"],
            ["Small", "Medium", "Large"],
            ["Tuck left", "Tuck right"],
            ["Reset layout"],
          ] as const
        ).map((group) => (
          <div
            key={group[0]}
            className="miniChoices"
            data-columns={group.length === 4 ? 2 : group.length}
          >
            {group.map((action) => (
              <button key={action} onClick={() => layout(action)}>
                {tr(action)}
              </button>
            ))}
          </div>
        ))}
      </details>
      {next && nextTitle && (
        <small className="miniNext">
          {tr("Up next")} · {nextTitle}
        </small>
      )}
      <button onClick={queue}>
        <ListVideo />
        {tr("Queue")}
      </button>
      {pip && (
        <button onClick={pip}>
          <PictureInPicture2 />
          {tr(inPip ? "Exit Picture in Picture" : "Start Picture in Picture")}
        </button>
      )}
    </div>
  );
}
