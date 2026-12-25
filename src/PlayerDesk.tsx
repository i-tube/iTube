import { tr } from "./locale";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  ChevronsLeft,
  ChevronsRight,
  SkipForward,
  Pause,
  Play,
  Monitor,
  StepBack,
  StepForward,
  Headphones,
  ListVideo,
} from "lucide-react";
import { read, store } from "./library";
import { validChannel } from "./channelDefaults";
import type { Video } from "./browser";
import { clock } from "./chapters";
type Media = RefObject<HTMLMediaElement | null>;
export const listens = (v: Video) =>
  !v.short &&
  !v.live &&
  validChannel(v.channel) &&
  read<string[]>("listenChannels", []).includes(v.channel);
export function useDeck(
  media: Media,
  disabled: boolean,
  fps: number | undefined,
  toggle: () => void,
  next: (() => void) | undefined,
  full: () => void,
  quiet: () => void,
) {
  const [theater, theatre] = useState(false);
  const [size, resize] = useState(() => read<number>("deskSize", 62));
  const [forward, setForward] = useState(() => read<number>("forwardStep", 0));
  const [fine, setFine] = useState(() => read("frameControls", false));
  const [keys, enable] = useState(() => read("keyboardControls", true));
  const measured = useRef<number>(0);
  const jump = (by: number) => {
    const v = media.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + by));
  };
  // Sample just a few consecutive presented frames. A VFR source or a
  // dropped frame can invalidate the estimate, so never promise frame accuracy.
  useEffect(() => {
    const v = media.current;
    measured.current = 0;
    if (
      !(v instanceof HTMLVideoElement) ||
      !v.requestVideoFrameCallback ||
      disabled ||
      fps
    )
      return;
    let last = 0,
      count = 0,
      handle = 0;
    const sample: VideoFrameRequestCallback = (_, info) => {
      const dt = info.mediaTime - last;
      last = info.mediaTime;
      if (count && dt >= 1 / 120 && dt <= 1 / 12) measured.current = 1 / dt;
      if (++count < 6) handle = v.requestVideoFrameCallback(sample);
    };
    handle = v.requestVideoFrameCallback(sample);
    return () => v.cancelVideoFrameCallback?.(handle);
  }, [media, disabled, fps]);
  function step(dir: number) {
    const el = media.current;
    if (!el || !(el instanceof HTMLVideoElement)) return;
    if (!el.paused) toggle();
    const rate = fps || measured.current || 30;
    jump(dir / rate);
  }
  useEffect(() => {
    if (disabled || !keys) return;
    function shortcut(e: KeyboardEvent) {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.defaultPrevented ||
        document.querySelector("dialog[open]") ||
        !(e.target instanceof Element) ||
        e.target.closest("input,textarea,select,[contenteditable=true]") ||
        (e.key === " " && e.target.closest("button,a"))
      )
        return;
      const v = media.current;
      if (!v) return;
      switch (e.key.toLowerCase()) {
        case " ":
        case "k":
          if (!e.repeat) toggle();
          break;
        case "j":
          jump(-10);
          break;
        case "l":
          jump(10);
          break;
        case "arrowleft":
          jump(-5);
          break;
        case "arrowright":
          jump(5);
          break;
        case ",":
          step(-1);
          break;
        case ".":
          step(1);
          break;
        case "t":
          if (!e.repeat) theatre((old) => !old);
          break;
        case "m":
          if (!e.repeat) quiet();
          break;
        case "f":
          if (!e.repeat) full();
          break;
        case "n":
          if (e.shiftKey && !e.repeat) next?.();
          else return;
          break;
        default:
          if (/^\d$/.test(e.key) && Number.isFinite(v.duration))
            v.currentTime = (v.duration * Number(e.key)) / 10;
          else return;
      }
      e.preventDefault();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  return {
    forward,
    theater,
    size,
    jump,
    bar: (
      <div className="deskControls">
        {fine && (
          <div className="stepButtons">
            <button aria-label={tr("Previous frame")} onClick={() => step(-1)}>
              <StepBack size={18} />
            </button>
            <button aria-label={tr("Next frame")} onClick={() => step(1)}>
              <StepForward size={18} />
            </button>
          </div>
        )}
        <div className="deskSize">
          <button aria-pressed={theater} onClick={() => theatre(!theater)}>
            <Monitor size={18} />
            {tr("Theater")}
          </button>
          {!theater && (
            <input
              aria-label={tr("Player width")}
              type="range"
              min="48"
              max="72"
              value={size}
              onChange={(e) => {
                store("deskSize", +e.target.value);
                resize(+e.target.value);
              }}
            />
          )}
        </div>
      </div>
    ),
    controls: (
      <details className="captionOptions">
        <summary>{tr("Player controls & shortcuts")}</summary>
        <label className="row">
          {tr("Forward double-tap")}
          <select
            value={forward}
            onChange={(e) => {
              setForward(+e.target.value);
              store("forwardStep", +e.target.value);
            }}
          >
            <option value={0}>{tr("Match rewind")}</option>
            {[5, 10, 15, 30, 60].map((n) => (
              <option key={n} value={n}>
                {n}
                {tr(" seconds")}
              </option>
            ))}
          </select>
        </label>
        <label className="row">
          {tr("Show frame buttons")}
          <input
            type="checkbox"
            role="switch"
            checked={fine}
            onChange={(e) => {
              setFine(e.target.checked);
              store("frameControls", e.target.checked);
            }}
          />
        </label>
        <small>
          {tr(
            "Frame steps pause first. Timing follows the stream rate, a sample or a 30 fps estimate. The browser chooses the actual frame.",
          )}
        </small>
        <label className="row">
          {tr("Keyboard shortcuts")}
          <input
            type="checkbox"
            role="switch"
            checked={keys}
            onChange={(e) => {
              enable(e.target.checked);
              store("keyboardControls", e.target.checked);
            }}
          />
        </label>
        <small>
          {tr(
            "K play/pause · J/L ±10s · arrows ±5s · digits seek · comma/period step · T theater · F fullscreen · M mute · Shift+N next",
          )}
        </small>
      </details>
    ),
  };
}
export function AudioSettings({ v }: { v: Video }) {
  const [after, setAfter] = useState(() => read<number>("pauseRewind", 0));
  const [auto, change] = useState(() => listens(v));
  const [rewind, choose] = useState(() => read<number>("podcastRewind", 0));
  return (
    <details className="captionOptions">
      <summary>{tr("Listening preferences")}</summary>
      {validChannel(v.channel) && (
        <label className="row">
          {tr("Start this channel in audio only")}
          <input
            type="checkbox"
            role="switch"
            checked={auto}
            onChange={(e) => {
              const list = read<string[]>("listenChannels", []).filter(
                (x) => x !== v.channel,
              );
              if (e.target.checked) list.push(v.channel);
              store("listenChannels", list.slice(-200));
              change(e.target.checked);
            }}
          />
        </label>
      )}
      <label className="row">
        {tr("Rewind after a minute paused")}
        <select
          value={after}
          onChange={(e) => {
            setAfter(+e.target.value);
            store("pauseRewind", +e.target.value);
          }}
        >
          {[0, 5, 10, 15, 30].map((n) => (
            <option key={n} value={n}>
              {n ? n + tr(" seconds") : tr("Off")}
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        {tr("Rewind saved audio position")}
        <select
          value={rewind}
          onChange={(e) => {
            choose(+e.target.value);
            store("podcastRewind", +e.target.value);
          }}
        >
          {[0, 5, 10, 15, 30].map((x) => (
            <option key={x} value={x}>
              {x ? x + tr(" seconds") : tr("Off")}
            </option>
          ))}
        </select>
      </label>
      <small>
        {tr(
          "Applies when reopening a saved position. Explicit timestamps and retries keep their place. Unavailable audio falls back to video.",
        )}
      </small>
    </details>
  );
}
export function Listening({
  chapter,
  chapters,
  v,
  media,
  poster,
  toggle,
  next,
  paused,
  queue,
  video,
  jump,
}: {
  chapter: string;
  chapters: () => void;
  v: Video;
  media: Media;
  poster: string;
  toggle: () => void;
  next?: () => void;
  paused: boolean;
  queue: () => void;
  video: () => void;
  jump: (delta: number) => void;
}) {
  const [state, update] = useState({ time: 0, end: 0 });
  useEffect(() => {
    const el = media.current!;
    function sync() {
      const time = Math.floor(el.currentTime),
        end = Number.isFinite(el.duration) ? el.duration : 0;
      update((old) =>
        old.time === time && old.end === end ? old : { time, end },
      );
    }
    sync();
    el.addEventListener("timeupdate", sync);
    return () => el.removeEventListener("timeupdate", sync);
  }, [media]);
  return (
    <section className="listeningDeck" aria-label={tr("Now listening")}>
      <img src={poster} alt="" />
      <div>
        <small>
          <Headphones size={14} />
          {tr(" NOW LISTENING")}
        </small>
        <h2>{v.title}</h2>
        <p>{v.by}</p>
        {chapter && (
          <button className="listeningChapter" onClick={chapters}>
            {chapter} ›
          </button>
        )}
        <input
          aria-label={tr("Listening position")}
          type="range"
          value={state.time}
          max={state.end}
          onChange={(e) => (media.current!.currentTime = +e.target.value)}
        />
        <small>
          {clock(state.time)} · {clock(state.end)}
        </small>
        <div className="audioTransport">
          <button
            onClick={() => jump(-15)}
            aria-label={tr("Rewind 15 seconds")}
          >
            <ChevronsLeft />
            15
          </button>
          <button
            onClick={toggle}
            aria-label={paused ? tr("Resume audio") : tr("Pause audio")}
          >
            {paused ? (
              <Play fill="currentColor" />
            ) : (
              <Pause fill="currentColor" />
            )}
          </button>
          <button
            aria-label={tr("Forward 30 seconds")}
            onClick={() => jump(30)}
          >
            30
            <ChevronsRight />
          </button>
          <button
            aria-label={tr("Next in listening queue")}
            disabled={!next}
            onClick={next}
          >
            <SkipForward />
          </button>
        </div>
        <div className="personalChips">
          <button onClick={queue}>
            <ListVideo size={18} />
            {tr("Queue")}
          </button>
          <button onClick={video}>{tr("Watch video")}</button>
        </div>
      </div>
    </section>
  );
}
