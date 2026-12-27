import type { Plan, PlanActions } from "./ChapterPlan";
import { tr } from "./locale";
import { useEffect, useRef, useState, type RefObject } from "react";
import { clock, type Chapter } from "./chapters";
import { recordViewing } from "./Personal";
type Media = RefObject<HTMLMediaElement | null>;
type Range = {
  plan?: Plan;
  a: number;
  b?: number;
  limit?: number;
  pass?: number;
};
function stamp(t: number) {
  const tenths = Math.floor(t * 10);
  return clock(tenths / 10) + "." + (tenths % 10);
}
export function usePlaybackTools(
  media: Media,
  by: string,
  live: boolean,
  chapters: Chapter[],
  retry: number,
  videoId: string,
  pause: (el: HTMLMediaElement) => void,
  notify: (message: string) => void,
) {
  const [loop, renderLoop] = useState<Range>();
  const active = useRef<Range | undefined>(undefined);
  function set(range?: Range) {
    active.current = range;
    renderLoop(range);
    warn("");
  }
  function enter(el: HTMLMediaElement, plan: Plan, seek = true) {
    const part = plan.parts[plan.index];
    set({ a: part.time, b: part.end, plan });
    if (seek) el.currentTime = part.time;
  }
  function resume(el: HTMLMediaElement) {
    const pending = active.current;
    void el.play().catch(() => {
      if (active.current === pending && media.current === el && el.paused)
        notify(tr("Tap play to resume."));
    });
  }
  const plan: PlanActions = {
    active: loop?.plan,
    start(p, at) {
      const el = media.current;
      if (
        !el ||
        live ||
        !Number.isFinite(el.duration) ||
        p.parts.some((c) => c.end > el.duration)
      )
        return notify(tr("Wait for the duration to load."));
      const part = p.parts[p.index];
      enter(el, p, false);
      el.currentTime =
        at !== undefined && at >= part.time && at < part.end ? at : part.time;
      if (el.paused) resume(el);
    },
    jump(index) {
      const p = active.current?.plan;
      if (p?.parts[index] && media.current)
        enter(media.current, { ...p, index });
    },
    stop() {
      set();
    },
  };
  // Both ended and the precision timer can run before React renders again.
  function wrap(el: HTMLMediaElement) {
    const r = active.current;
    if (!r?.b || live) return false;
    if (r.plan) {
      const p = r.plan;
      const last = p.index + 1 === p.parts.length;
      if (last && p.round === p.rounds) {
        set();
        if (p.pause) pause(el);
        return p.pause;
      }
      const next = {
        ...p,
        index: last ? 0 : p.index + 1,
        round: p.round + Number(last),
      };
      // Let adjacent chapters play through without rebuffering.
      const part = next.parts[next.index];
      enter(
        el,
        next,
        part.time !== r.b || el.currentTime >= part.end || el.ended,
      );
      return true;
    }
    if (r.limit) {
      const pass = r.pass ?? 1;
      if (pass >= r.limit) {
        set();
        return false;
      }
      set({ ...r, pass: pass + 1 });
    }
    el.currentTime = r.a;
    return true;
  }
  function select(a: number, b: number, limit?: number) {
    const el = media.current!;
    if (!Number.isFinite(el.duration) || !Number.isFinite(a + b))
      return warn(tr("Wait for the duration to load."));
    if (a < 0 || b > el.duration || b - a < 1)
      return warn(tr("Keep at least one second inside the video."));
    set({ a, b, limit });
    el.currentTime = a;
  }
  function recent(seconds: number) {
    const t = media.current!.currentTime;
    select(Math.max(0, t - seconds), t);
  }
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
      { b } = loop;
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
      if (el.currentTime >= b && active.current === loop) {
        // Let ended handle the final frame once, including autoplay suppression.
        if (loop?.plan && b >= el.duration) return;
        wrap(el);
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
    document.addEventListener("visibilitychange", check, {
      signal: controller.signal,
    });
    check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [media, retry, loop, live]);
  function repeatEnd() {
    const el = media.current!;
    if (!wrap(el)) return false;
    if (!active.current) return true;
    if (active.current.plan) {
      resume(el);
      return true;
    }
    const pending = active.current;
    void el.play().catch(() => {
      if (active.current === pending) {
        set();
        warn(tr("Tap play to resume."));
      }
    });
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
    plan,
    looping: !!loop,
    selection: live ? undefined : loop,
    crossesLoopEnd: (end: number) =>
      !!active.current?.b &&
      end >= active.current.b &&
      active.current.b < media.current!.duration,
    stopLoop: () => set(undefined),
    range: (a: number, b: number) => {
      set({ a, b });
      current().currentTime = a;
    },
    controls: loop?.plan ? (
      <div className="loopRange">
        <small>
          {tr("Chapter sequence")} · {loop.plan.index + 1}/
          {loop.plan.parts.length} · {loop.plan.parts[loop.plan.index].title}
        </small>
        <button onClick={plan.stop}>{tr("Stop sequence")}</button>
      </div>
    ) : (
      <div className="loopRange">
        {loop && (
          <small>
            {tr("From ")}
            {stamp(loop.a)}{" "}
            {loop.b !== undefined
              ? tr("to") + " " + stamp(loop.b) + " · " + stamp(loop.b - loop.a)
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
        {!loop && (
          <details className="practice">
            <summary>{tr("Quick replay")}</summary>
            <div className="personalChips">
              <button onClick={() => recent(10)}>
                {tr("Last 10 seconds")}
              </button>
              <button onClick={() => recent(30)}>
                {tr("Last 30 seconds")}
              </button>
              <button onClick={() => select(0, current().duration)}>
                {tr("Repeat video")}
              </button>
            </div>
          </details>
        )}
        {loop?.b && (
          <div className="practice">
            <div className="personalChips">
              <button onClick={() => (current().currentTime = loop.a)}>
                {tr("Restart section")}
              </button>
              <button
                onClick={() =>
                  (current().currentTime = Math.max(loop.a, loop.b! - 2))
                }
              >
                {tr("Preview end")}
              </button>
            </div>
            <div
              className="personalChips"
              role="group"
              aria-label={tr("Total passes")}
            >
              <span>
                {tr("Pass")} {loop.pass ?? 1}
              </span>
              {[2, 3, 5, 0].map((n) => (
                <button
                  key={n}
                  aria-pressed={(loop.limit ?? 0) === n}
                  onClick={() => select(loop.a, loop.b!, n || undefined)}
                >
                  {n ? n + "×" : tr("Forever")}
                </button>
              ))}
            </div>
            {loop.limit && (
              <small>{tr("Playback continues after the last pass.")}</small>
            )}
            <details>
              <summary>{tr("Adjust section")}</summary>
              {(["A", "B", tr("Move both")] as const).map((label) => (
                <div key={label} className="adjustLoop">
                  <span>{label}</span>
                  {[-1, 1].map((sign) => {
                    const step = label === "A" || label === "B" ? 0.5 : 5;
                    const text = (sign < 0 ? "−" : "+") + step + " s";
                    return (
                      <button
                        key={sign}
                        aria-label={label + " " + text}
                        onClick={() =>
                          select(
                            loop.a + (label === "B" ? 0 : sign * step),
                            loop.b! + (label === "A" ? 0 : sign * step),
                            loop.limit,
                          )
                        }
                      >
                        {text}
                      </button>
                    );
                  })}
                </div>
              ))}
            </details>
          </div>
        )}
        {error && <small role="alert">{tr(error)}</small>}
      </div>
    ),
  };
}
