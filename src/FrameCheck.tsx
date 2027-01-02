import { useEffect, useRef, useState } from "react";
import { pairedClock } from "./directMedia";
import { quality } from "./performance";
import { tr } from "./locale";

export type Result = {
  elapsedMs: number;
  advancedMs: number;
  rate: number;
  longestClockGapMs: number;
  minimumBufferMs: number;
  waits: number;
  callbacks?: number;
  longestFrameGapMs?: number;
  frames?: number;
  dropped?: number;
  maxAudioOffsetMs?: number;
  audioAdvancedMs?: number;
};

const ms = (seconds: number) => Math.round(seconds * 1000);
function measure(
  video: HTMLVideoElement,
  ahead: (m: HTMLMediaElement) => number,
  notify: (s: number) => void,
  finish: (r?: Result) => void,
) {
  const audio = pairedClock(video);
  const audioStart = audio?.currentTime;
  const begin = performance.now();
  const start = video.currentTime;
  const base = quality(video);
  const rate = video.playbackRate;
  let lastFrame = begin,
    lastClock = begin,
    lastSample = begin,
    position = start;
  let frameGap = 0,
    clockGap = 0,
    buffer = ahead(video),
    offset = 0,
    waits = 0;
  let handle: number | undefined,
    count = 0,
    closed = false;
  const request = () => {
    try {
      handle = video.requestVideoFrameCallback(() => {
        if (closed) return;
        const now = performance.now();
        frameGap = Math.max(frameGap, now - lastFrame);
        lastFrame = now;
        count++;
        request();
      });
    } catch {
      handle = undefined;
    }
  };
  if (typeof video.requestVideoFrameCallback === "function") request();
  const events = [
    "pause",
    "seeking",
    "ended",
    "emptied",
    "error",
    "ratechange",
    "loadstart",
  ];
  function wait() {
    waits++;
  }
  function cleanup() {
    closed = true;
    clearInterval(timer);
    if (handle !== undefined) video.cancelVideoFrameCallback?.(handle);
    for (const name of events) video.removeEventListener(name, interrupt);
    video.removeEventListener("waiting", wait);
    document.removeEventListener("visibilitychange", interrupt);
    window.removeEventListener("pagehide", interrupt);
  }
  function interrupt() {
    cleanup();
    finish();
  }
  const timer = window.setInterval(() => {
    const now = performance.now(),
      elapsed = now - begin;
    if (
      document.hidden ||
      video.paused ||
      video.seeking ||
      video.ended ||
      rate !== video.playbackRate ||
      pairedClock(video) !== audio ||
      now - lastSample > 1500
    )
      return interrupt();
    lastSample = now;
    const at = video.currentTime;
    clockGap = Math.max(clockGap, now - lastClock);
    if (at > position) {
      position = at;
      lastClock = now;
    }
    buffer = Math.min(buffer, ahead(video));
    if (audio) offset = Math.max(offset, Math.abs(audio.currentTime - at));
    if (elapsed < 10000) {
      notify(Math.ceil((10000 - elapsed) / 1000));
      return;
    }
    cleanup();
    const result: Result = {
      elapsedMs: Math.round(elapsed),
      advancedMs: ms(at - start),
      rate,
      longestClockGapMs: Math.round(clockGap),
      minimumBufferMs: ms(buffer),
      waits,
    };
    if (handle !== undefined) {
      result.callbacks = count;
      result.longestFrameGapMs = Math.round(
        Math.max(frameGap, now - lastFrame),
      );
    }
    if (audio && audioStart !== undefined) {
      result.maxAudioOffsetMs = ms(offset);
      result.audioAdvancedMs = ms(audio.currentTime - audioStart);
    }
    const end = quality(video);
    if (base && end) {
      const frames = end.totalVideoFrames - base.totalVideoFrames;
      const dropped = end.droppedVideoFrames - base.droppedVideoFrames;
      if (frames > 0 && dropped >= 0 && dropped <= frames)
        Object.assign(result, { frames, dropped });
    }
    finish(result);
  }, 250);
  for (const name of events) video.addEventListener(name, interrupt);
  video.addEventListener("waiting", wait);
  document.addEventListener("visibilitychange", interrupt);
  window.addEventListener("pagehide", interrupt);
  return cleanup;
}

export function FrameCheck({
  media,
  ahead,
  history,
  version,
}: {
  media: () => HTMLMediaElement | null;
  ahead: (el: HTMLMediaElement) => number;
  history: Result[];
  version: string;
}) {
  const panel = useRef<HTMLDetailsElement>(null);
  const stop = useRef<() => void>(undefined);
  const [left, tick] = useState(0);
  const [message, tell] = useState("");
  const [report, show] = useState("");
  useEffect(() => {
    const parent = panel.current?.closest(
      ".healthLog",
    ) as HTMLDetailsElement | null;
    const close = () => {
      if (parent && !parent.open && stop.current) cancel();
    };
    parent?.addEventListener("toggle", close);
    return () => {
      stop.current?.();
      parent?.removeEventListener("toggle", close);
    };
  }, []);
  function cancel() {
    stop.current?.();
    stop.current = undefined;
    tick(0);
    tell("");
  }
  function run() {
    const v = media();
    if (
      !(v instanceof HTMLVideoElement) ||
      v.paused ||
      v.ended ||
      v.seeking ||
      document.hidden
    ) {
      tell("Start video playback first");
      return;
    }
    show("");
    tell("");
    tick(10);
    stop.current = measure(v, ahead, tick, (r) => {
      stop.current = undefined;
      tick(0);
      if (!r)
        return tell(
          "Check interrupted. Keep playing without seeking or switching apps.",
        );
      history.unshift(r);
      history.length = Math.min(2, history.length);
      tell("Check complete");
    });
  }
  return (
    <details
      className="frameCheck"
      ref={panel}
      onToggle={(e) => {
        if (!e.currentTarget.open && stop.current) cancel();
      }}
    >
      <summary>{tr("Picture and sound check")}</summary>
      <small>
        {tr(
          "Keep this open for 10 seconds. Local only. Frame callbacks cannot confirm visible pictures or audible sound.",
        )}
      </small>
      <div className="healthTools">
        <button onClick={left ? cancel : run}>
          {left
            ? tr("Cancel check") + " · " + left + "s"
            : tr("Check playback")}
        </button>
        {!!history.length && !left && (
          <>
            <button
              onClick={() =>
                show(report ? "" : JSON.stringify({ version, checks: history }))
              }
            >
              {tr("Show check report")}
            </button>
            <button
              onClick={() => {
                history.length = 0;
                show("");
                tell("Checks cleared");
              }}
            >
              {tr("Clear checks")}
            </button>
          </>
        )}
      </div>
      {message && <small role="status">{tr(message)}</small>}
      {report && (
        <textarea
          readOnly
          aria-label={tr("Local check report")}
          value={report}
          onFocus={(e) => e.target.select()}
        />
      )}
      {history.map((r, i) => (
        <div className="frameResult" key={i}>
          <strong>
            {tr(i ? "Previous check" : "Latest check")} · {r.rate}×
          </strong>
          <small>
            {tr("Video clock")} +{r.advancedMs} ms · {tr("Longest sample gap")}{" "}
            {r.longestClockGapMs} ms
          </small>
          <small>
            {tr("Minimum buffer")} {r.minimumBufferMs} ms · {tr("Waiting")} ×{" "}
            {r.waits}
          </small>
          <small>
            {r.callbacks === undefined
              ? tr("Frame callbacks unavailable")
              : tr("Frame callbacks") +
                " " +
                r.callbacks +
                " · " +
                tr("Longest frame gap") +
                " " +
                r.longestFrameGapMs +
                " ms"}
          </small>
          <small>
            {r.frames
              ? tr("Dropped frames") + " " + r.dropped + " / " + r.frames
              : tr("No frame data")}
          </small>
          {r.maxAudioOffsetMs !== undefined && (
            <small>
              {tr("Separate audio clock")} +{r.audioAdvancedMs} ms ·{" "}
              {tr("Peak clock difference")} {r.maxAudioOffsetMs} ms
            </small>
          )}
        </div>
      ))}
    </details>
  );
}
