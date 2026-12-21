import { useLayoutEffect, useRef, useState, type RefObject } from "react";

type Media = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type Point = { x: number; y: number };
type Position = Point & { width: number; edge: number };
const clamp = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(n, max));

export function fullscreen(video: Media, notify: (s: string) => void) {
  const failed = () => notify("Fullscreen is unavailable for this video.");
  try {
    if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    else if (video.requestFullscreen)
      void video.requestFullscreen().catch(failed);
    else failed();
  } catch {
    failed();
  }
}

// Keep the same inline video element through resizing and both player modes.
export function useGestures(
  media: RefObject<HTMLMediaElement | null>,
  mini: boolean,
  minimize: () => void,
  expand: () => void,
  close: () => void,
  notify: (s: string) => void,
  more: () => void,
  firstShort: boolean,
  stepShort?: (step: number) => void,
) {
  const dock = useRef<HTMLDivElement>(null);
  const placed = useRef<Position | null>(null);
  const transition = useRef<DOMRect | null>(null);
  const [edge, hide] = useState(0);
  const [fast, speed] = useState(false);
  const callbacks = useRef({
    minimize,
    expand,
    close,
    notify,
    more,
    firstShort,
    stepShort,
  });
  callbacks.current = {
    minimize,
    expand,
    close,
    notify,
    more,
    firstShort,
    stepShort,
  };
  useLayoutEffect(() => {
    const root = dock.current!,
      video = media.current! as Media,
      stage = root.querySelector<HTMLElement>(".stage")!;
    const points = new Map<number, Point>();
    let start: Point | undefined,
      origin: Position,
      delta = 0,
      downAt = 0,
      pinch = 0,
      dragging = false,
      ignore = false,
      hold = 0,
      originalSpeed = 0,
      tap = 0;
    const signal = new AbortController();
    const opts = { signal: signal.signal };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function bounds() {
      const nav =
        document.querySelector("nav")?.getBoundingClientRect().top ??
        innerHeight - 65;
      const top = Math.max(
        8,
        parseFloat(
          getComputedStyle(document.querySelector(".top") || document.body)
            .paddingTop,
        ) || 0,
      );
      const max = Math.min(
        480,
        innerWidth - 20,
        Math.max(140, ((nav - top - 16) * 16) / 9),
      );
      return {
        max,
        min: Math.min(max, clamp(innerWidth * 0.48, 156, 230)),
        bottom: nav - 8,
        top,
      };
    }
    function place(pos: Position, live = false) {
      const { max, min, bottom, top } = bounds();
      const width = clamp(pos.width, min, max);
      const x = pos.edge
        ? pos.edge < 0
          ? 34 - width
          : innerWidth - 34
        : clamp(
            pos.x,
            live ? -width * 0.6 : 8,
            innerWidth - (live ? width * 0.4 : width + 8),
          );
      const limit = bottom - (width * 9) / 16;
      const y = clamp(pos.y, top, live ? innerHeight : limit);
      root.style.opacity =
        live && y > limit ? String(Math.max(0.35, 1 - (y - limit) / 160)) : "";
      placed.current = { width, x, y, edge: pos.edge };
      root.style.width = width + "px";
      root.style.left = x + "px";
      root.style.top = y + "px";
      hide(pos.edge);
    }
    function reset() {
      if (!mini) return;
      const { min, bottom } = bounds();
      place(
        placed.current || {
          x: innerWidth - min - 10,
          y: bottom - (min * 9) / 16,
          width: min,
          edge: 0,
        },
      );
    }
    function resize(width: number) {
      const pos = placed.current!;
      place({
        ...pos,
        width,
        x: pos.x + (pos.width - width) / 2,
        y: pos.y + ((pos.width - width) * 9) / 32,
        edge: 0,
      });
    }
    function restore() {
      const pos = placed.current!;
      place({ ...pos, edge: 0 });
    }
    function toggleSize() {
      const { min, max } = bounds();
      resize(placed.current!.width > (min + max) / 2 ? min : max);
    }
    function release() {
      clearTimeout(hold);
      if (originalSpeed) {
        video.playbackRate = originalSpeed;
        originalSpeed = 0;
        speed(false);
      }
    }
    function distance() {
      const [a, b] = [...points.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    function down(e: PointerEvent) {
      const target = e.target as Element;
      if (
        e.button !== 0 ||
        target.closest(
          ".skip,.timeline,.failure,.playerTop button,.shortActions,.shortInfo,.fullButton,.miniAction",
        )
      )
        return;
      if (!mini && !target.closest(".stage")) return;
      if (
        !mini &&
        target.closest(".stage") &&
        e.clientY > stage.getBoundingClientRect().bottom - 30
      )
        return;
      const point = { x: e.clientX, y: e.clientY };
      points.set(e.pointerId, point);
      if (points.size > 1) {
        release();
        clearTimeout(tap);
        tap = 0;
        ignore = true;
        if (
          !mini &&
          !callbacks.current.stepShort &&
          points.size === 2 &&
          video instanceof HTMLVideoElement
        ) {
          pinch = distance();
          for (const id of points.keys()) root.setPointerCapture(id);
        }
        if (mini && points.size === 2) {
          origin = placed.current!;
          pinch = distance();
          root.setPointerCapture(e.pointerId);
        }
        return;
      }
      start = point;
      downAt = performance.now();
      dragging = false;
      ignore = false;
      delta = 0;
      if (mini) {
        origin = placed.current!;
        root.setPointerCapture(e.pointerId);
      } else if (!video.paused && target.closest(".stage")) {
        hold = window.setTimeout(() => {
          originalSpeed = video.playbackRate;
          video.playbackRate = 2;
          speed(true);
          ignore = true;
        }, 420);
      }
    }
    function move(e: PointerEvent) {
      if (!start || !points.has(e.pointerId)) return;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && points.size === 2) {
        if (mini) resize((origin.width * distance()) / pinch);
        else {
          const ratio = distance() / pinch;
          if (ratio > 1.12 || ratio < 0.89) {
            const fill = ratio > 1.12;
            if (video.classList.contains("zoomFill") !== fill) {
              video.classList.toggle("zoomFill", fill);
              callbacks.current.notify(
                fill ? "Zoomed to fill" : "Original size",
              );
            }
          }
        }
        return;
      }
      if (ignore) return;
      const dx = e.clientX - start.x,
        dy = e.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < 8) return;
      release();
      if (!mini && !dragging && Math.abs(dx) > Math.abs(dy)) {
        ignore = true;
        return;
      }
      if (!dragging) {
        root.setPointerCapture(e.pointerId);
        clearTimeout(tap);
        tap = 0;
      }
      dragging = true;
      delta = dy;
      if (mini)
        place({ ...origin, x: origin.x + dx, y: origin.y + dy, edge: 0 }, true);
      else {
        if (callbacks.current.stepShort) {
          stage.style.transform =
            callbacks.current.firstShort && dy > 0
              ? ""
              : "translateY(" + dy * 0.68 + "px)";
          return;
        }
        const scale = 1 - Math.min(0.42, (Math.max(0, dy) / innerHeight) * 0.8);
        stage.style.transform =
          "translateY(" + Math.max(-45, dy * 0.82) + "px) scale(" + scale + ")";
        stage.style.borderRadius = "14px";
      }
    }
    function open() {
      transition.current = stage.getBoundingClientRect();
      callbacks.current.expand();
    }
    function end(e: PointerEvent) {
      if (!points.delete(e.pointerId)) return;
      release();
      if (points.size || !start) return;
      const elapsed = Math.max(1, performance.now() - downAt);
      const dx = e.clientX - start.x;
      start = undefined;
      if (ignore || dragging) {
        // Suppress the synthetic click following a hold or a drag.
        const stop = (event: Event) => {
          event.stopPropagation();
          event.preventDefault();
        };
        root.addEventListener("click", stop, { capture: true, once: true });
        setTimeout(() => root.removeEventListener("click", stop, true), 220);
      }
      if (mini) {
        if (!ignore && dragging && e.type !== "pointercancel") {
          const pos = placed.current!;
          const pastBottom = pos.y + (pos.width * 9) / 16 - bounds().bottom;
          if (
            delta > Math.abs(dx) * 1.25 &&
            (pastBottom > 48 || (delta > 58 && delta / elapsed > 0.8))
          ) {
            video.pause();
            if (reduced) {
              callbacks.current.close();
              return;
            }
            root.style.pointerEvents = "none";
            const exit = root.animate(
              [
                { transform: "translateY(0)" },
                {
                  transform: "translateY(" + (innerHeight - pos.y) + "px)",
                  opacity: 0,
                },
              ],
              { duration: 150, easing: "ease-out", fill: "forwards" },
            );
            exit.onfinish = () => {
              if (!signal.signal.aborted) callbacks.current.close();
            };
            signal.signal.addEventListener(
              "abort",
              () => {
                exit.cancel();
                root.style.removeProperty("pointer-events");
              },
              { once: true },
            );
            return;
          }
          const flick = Math.abs(dx) > 48 && Math.abs(dx) / elapsed > 0.8;
          const side =
            pos.x < -pos.width * 0.24
              ? -1
              : pos.x + pos.width > innerWidth + pos.width * 0.24
                ? 1
                : flick
                  ? Math.sign(dx)
                  : 0;
          place({ ...pos, edge: side });
        } else if (!ignore && e.type !== "pointercancel") {
          if (origin.edge) restore();
          else if (tap) {
            clearTimeout(tap);
            tap = 0;
            toggleSize();
          } else
            tap = window.setTimeout(() => {
              tap = 0;
              open();
            }, 270);
        } else reset();
      } else {
        const from = stage.getBoundingClientRect();
        stage.style.removeProperty("transform");
        stage.style.removeProperty("border-radius");
        if (!ignore && dragging && e.type !== "pointercancel") {
          if (callbacks.current.stepShort) {
            if (Math.abs(delta) > 50)
              callbacks.current.stepShort(delta < 0 ? 1 : -1);
          } else if (delta > 65 || (delta > 30 && delta / elapsed > 0.55)) {
            transition.current = from;
            callbacks.current.minimize();
          } else if (delta < -55) {
            if (root.closest(".cinema")) callbacks.current.more();
            else if (video instanceof HTMLVideoElement)
              fullscreen(video, callbacks.current.notify);
          }
        }
      }
      pinch = 0;
    }
    reset();
    if (!mini) {
      root.style.removeProperty("opacity");
      root.style.removeProperty("top");
      root.style.removeProperty("left");
      root.style.removeProperty("width");
    }
    const from = transition.current;
    transition.current = null;
    if (from && !reduced) {
      const to = stage.getBoundingClientRect();
      if (to.width)
        stage.animate(
          [
            {
              transformOrigin: "top left",
              transform:
                "translate(" +
                (from.x - to.x) +
                "px," +
                (from.y - to.y) +
                "px) scale(" +
                from.width / to.width +
                ")",
            },
            { transformOrigin: "top left", transform: "none" },
          ],
          { duration: 240, easing: "ease-out" },
        );
    }
    root.addEventListener("pointerdown", down, opts);
    root.addEventListener("pointermove", move, opts);
    root.addEventListener("pointerup", end, opts);
    root.addEventListener("pointercancel", end, opts);
    window.addEventListener("resize", reset, opts);
    return () => {
      video.classList.remove("zoomFill");
      signal.abort();
      release();
      clearTimeout(tap);
      stage.style.removeProperty("transform");
      stage.style.removeProperty("border-radius");
    };
  }, [mini, media]);
  return { dock, edge, fast };
}
