import { tr } from "./locale";
import { useEffect, useRef, useState, type RefObject } from "react";
import { clock, type Chapter } from "./chapters";
import { recordViewing } from "./Personal";
type Media = RefObject<HTMLMediaElement | null>;
type Range = { a: number; b?: number };
export function usePlaybackTools(
  media: Media,
  by: string,
  live: boolean,
  chapters: Chapter[],
  retry: number,
  videoId: string,
) {
  const [loop, set] = useState<Range>();
  const channel = useRef(by);
  channel.current = by;
  const [error, warn] = useState("");
  const saved = useRef(0);
  function skipped(seconds: number) {
    saved.current = seconds;
    recordViewing("", 0, seconds);
  }
  function undo() {
    if (saved.current) recordViewing("", 0, -saved.current);
    saved.current = 0;
  }
  useEffect(() => {
    const el = media.current!;
    let prev = el.currentTime,
      total = 0;
    function flush() {
      if (total > 0) {
        recordViewing(channel.current, total, 0);
        total = 0;
      }
    }
    function baseline() {
      prev = el.currentTime;
    }
    function count() {
      const dt = el.currentTime - prev;
      baseline();
      if (el.seeking || el.paused || dt <= 0 || dt > 3 || el.playbackRate <= 0)
        return;
      total += dt / el.playbackRate;
      if (total >= 20) flush();
    }
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    for (const event of ["seeking", "seeked", "playing", "emptied"])
      el.addEventListener(event, baseline, opts);
    el.addEventListener("timeupdate", count, opts);
    for (const event of ["pause", "ended"])
      el.addEventListener(event, flush, opts);
    window.addEventListener("pagehide", flush, opts);
    document.addEventListener("visibilitychange", flush, opts);
    return () => {
      controller.abort();
      flush();
    };
  }, [media, retry]);
  useEffect(() => {
    if (!loop?.b || live) return;
    const el = media.current!,
      { a, b } = loop;
    let timer = 0;
    function check() {
      clearTimeout(timer);
      if (
        el.paused ||
        el.seeking ||
        el.ended ||
        !b ||
        !Number.isFinite(el.duration)
      )
        return;
      if (el.currentTime >= b) {
        el.currentTime = a;
        return;
      }
      const ms = (1000 * (b - el.currentTime)) / el.playbackRate;
      if (ms > 0 && ms < 1500)
        timer = window.setTimeout(check, Math.max(20, ms));
    }
    const controller = new AbortController();
    for (const event of [
      "playing",
      "pause",
      "timeupdate",
      "seeked",
      "ratechange",
    ])
      el.addEventListener(event, check, { signal: controller.signal });
    check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [media, retry, loop, live]);
  function repeatEnd() {
    if (!loop?.b || live) return false;
    const el = media.current!;
    el.currentTime = loop.a;
    void el.play().catch(() => set(undefined));
    return true;
  }
  const current = () => media.current!;
  function repeatChapter() {
    const el = current(),
      t = el.currentTime;
    const chapter = chapters.filter((c) => c.time <= t).at(-1);
    const a = chapter?.time ?? 0,
      b = chapters.find((c) => c.time > t)?.time ?? el.duration;
    if (!Number.isFinite(b) || b <= a)
      return warn(tr("Wait for the duration to load."));
    warn("");
    set({ a, b });
    el.currentTime = a;
  }
  return {
    skipped,
    undo,
    repeatEnd,
    looping: !!loop,
    stopLoop: () => set(undefined),
    range: (a: number, b: number) => {
      set({ a, b });
      current().currentTime = a;
    },
    controls: (
      <div className="loopRange">
        {loop && (
          <small>
            {tr("From ")}
            {clock(loop.a)}{" "}
            {loop.b !== undefined
              ? "to " + clock(loop.b)
              : tr("· Seek ahead to set the end")}
          </small>
        )}
        <div className="personalChips">
          {!loop ? (
            <button
              onClick={() => {
                warn("");
                set({ a: current().currentTime });
              }}
            >
              {tr("Set start A")}
            </button>
          ) : (
            !loop.b && (
              <button
                onClick={() => {
                  const b = current().currentTime;
                  if (b - loop.a < 1)
                    return warn(tr("Choose an end at least one second later."));
                  warn("");
                  set({ ...loop, b });
                  current().currentTime = loop.a;
                }}
              >
                {tr("Set end B")}
              </button>
            )
          )}
          {loop?.b && (
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    location.origin +
                      "/#share=" +
                      encodeURIComponent(
                        "https://youtu.be/" +
                          videoId +
                          "?t=" +
                          Math.floor(loop.a) +
                          "&end=" +
                          Math.ceil(loop.b!),
                      ),
                  );
                  warn(tr("Section link copied"));
                } catch {
                  warn(tr("Clipboard unavailable"));
                }
              }}
            >
              {tr("Copy section link")}
            </button>
          )}
          {!!chapters.length && (
            <button onClick={repeatChapter}>{tr("Repeat chapter")}</button>
          )}
          {loop && (
            <button
              onClick={() => {
                set(undefined);
                warn("");
              }}
            >
              {loop.b ? tr("Stop loop") : tr("Cancel")}
            </button>
          )}
        </div>
        {error && <small role="alert">{tr(error)}</small>}
      </div>
    ),
  };
}
