import { profileKey } from "./profileStorage";
import { videoZoom, type ZoomAction } from "./zoom";
import { liftDrawer, settleDrawer } from "./videoDrawer";
import { revealShort, pageShort, pullBackdrop, spring } from "./motion";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";

type Media = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type Point = { x: number; y: number };
export type MiniLayout =
  | "Top left"
  | "Top right"
  | "Bottom left"
  | "Bottom right"
  | "Small"
  | "Medium"
  | "Large"
  | "Tuck left"
  | "Tuck right"
  | "Reset layout"
  | "Restore";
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
  pauseIntentionally: (video: HTMLMediaElement) => void,
  notify: (s: string) => void,
  more: () => void,
  firstShort: boolean,
  stepShort?: (step: number) => void,
  navigate?: (next: boolean) => void,
) {
  const [zoomAction, setZoomAction] = useState<ZoomAction>(null);
  const controller = useRef<ReturnType<typeof videoZoom> | undefined>(
    undefined,
  );
  const dock = useRef<HTMLDivElement>(null);
  const layout = useRef<((action: MiniLayout) => void) | undefined>(undefined);
  const corner = useRef({ right: true, bottom: true });
  const placed = useRef<Position | null>(null);
  const transition = useRef<DOMRect | null>(null);
  const [edge, hide] = useState(0);
  const [fast, speed] = useState(0);
  const callbacks = useRef({
    minimize,
    expand,
    close,
    pauseIntentionally,
    notify,
    more,
    firstShort,
    stepShort,
    navigate,
  });
  callbacks.current = {
    minimize,
    expand,
    close,
    pauseIntentionally,
    notify,
    more,
    firstShort,
    stepShort,
    navigate,
  };
  useLayoutEffect(() => {
    const root = dock.current!,
      video = media.current! as Media,
      stage = root.querySelector<HTMLElement>(".stage")!;
    const zoom =
      !mini && !stepShort && video instanceof HTMLVideoElement
        ? videoZoom(stage, video, setZoomAction)
        : undefined;
    const points = new Map<number, Point>();
    let start: Point | undefined,
      origin: Position,
      delta = 0,
      horizontal = false,
      downAt = 0,
      pinch = 0,
      dragging = false,
      ignore = false,
      hold = 0,
      heldPause = false,
      originalSpeed = 0,
      tap = 0;
    const signal = new AbortController();
    const opts = { signal: signal.signal };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let pinchCenter: Point | undefined;
    let snap: Animation | undefined;
    let grip = false,
      expanding = false;
    function finishExpansion(cancel: boolean) {
      const from = stage.getBoundingClientRect();
      expanding = grip = false;
      delete root.dataset.expanding;
      root.style.removeProperty("transform");
      root.style.removeProperty("transform-origin");
      if (!cancel) {
        transition.current = from;
        callbacks.current.expand();
      } else if (!reduced) {
        const to = root.getBoundingClientRect();
        snap = root.animate(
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
          { duration: 225, easing: spring },
        );
      }
    }
    let lastMove = 0,
      velocity = 0;
    let drawer: HTMLElement | null = null;
    function releaseDrawer() {
      if (drawer) settleDrawer(drawer);
      drawer = null;
    }
    let backdrop: HTMLElement | undefined;
    function clearPull() {
      backdrop?.remove();
      backdrop = undefined;
      delete root.dataset.pulling;
    }
    const stopMotion = () => {
      clearPull();
      document
        .querySelectorAll("body > .pagingShort,body > .movingPoster")
        .forEach((el) => el.remove());
      root
        .getAnimations({ subtree: true })
        .filter((a) => a.id === "rebound")
        .forEach((a) => a.cancel());
    };
    function bounds() {
      const safe = getComputedStyle(document.body);
      let left = 8 + (parseFloat(safe.paddingLeft) || 0);
      const right = innerWidth - 8 - (parseFloat(safe.paddingRight) || 0);
      // The stationary anchor includes the bottom safe area even when hidden.
      const bar = document.querySelector<HTMLElement>(".navAnchor");
      // Measure the actual player layer after a watch → feed transition.
      // WebKit can briefly report the previous visual viewport during popstate.
      const layer = root.parentElement!;
      const height = layer.matches(".installedFeed ~ .mini")
        ? layer.clientHeight
        : Math.min(innerHeight, window.visualViewport?.height || innerHeight);
      const side = bar && bar.offsetHeight > bar.offsetWidth;
      if (side) left += bar.offsetWidth;
      const nav = side ? height : height - (bar?.offsetHeight ?? 65);
      const top = Math.max(
        8,
        parseFloat(
          getComputedStyle(document.querySelector(".top") || document.body)
            .paddingTop,
        ) || 0,
      );
      const max = Math.min(
        480,
        right - left,
        Math.max(140, ((nav - top - 16) * 16) / 9),
      );
      return {
        max,
        left,
        right,
        min: Math.min(max, clamp(innerWidth * 0.48, 156, 230)),
        bottom: nav - 8,
        top,
      };
    }
    function place(pos: Position, live = false) {
      const { max, min, bottom, top, left, right } = bounds();
      const width = clamp(pos.width, min, max);
      const x = pos.edge
        ? pos.edge < 0
          ? left + 26 - width
          : right - 26
        : live
          ? clamp(pos.x, -width * 0.6, innerWidth - width * 0.4)
          : corner.current.right
            ? right - width
            : left;
      const limit = bottom - (width * 9) / 16;
      const y = live
        ? clamp(pos.y, top, innerHeight)
        : corner.current.bottom
          ? limit
          : top;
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
      // Rotation and page suspension can swallow the last pointer event.
      if (start) {
        release();
        if (expanding) finishExpansion(true);
        points.clear();
        start = pinchCenter = undefined;
        pinch = 0;
      }
      clearTimeout(tap);
      tap = 0;
      snap?.cancel();
      place(placed.current || { width: bounds().min, x: 0, y: 0, edge: 0 });
    }
    function resize(width: number) {
      place({ ...placed.current!, width, edge: 0 });
    }
    function settle(edge: number) {
      const pos = placed.current!;
      const { left, right, top, bottom } = bounds();
      corner.current = {
        right: edge ? edge > 0 : pos.x + pos.width / 2 >= (left + right) / 2,
        bottom: pos.y + (pos.width * 9) / 32 >= (top + bottom) / 2,
      };
      place({ ...pos, edge });
      const target = placed.current!;
      const dx = pos.x - target.x,
        dy = pos.y - target.y;
      if (!reduced && (dx || dy))
        snap = root.animate(
          [
            { transform: "translate3d(" + dx + "px," + dy + "px,0)" },
            { transform: "none" },
          ],
          { duration: 255, easing: "cubic-bezier(.2,.85,.3,1)" },
        );
    }
    function restore() {
      settle(0);
    }
    if (mini)
      layout.current = (action) => {
        if (!placed.current || points.size) return;
        snap?.cancel();
        clearTimeout(tap);
        tap = 0;
        const { min, max } = bounds();
        const pos = placed.current;
        if (action === "Reset layout") {
          corner.current = { right: true, bottom: true };
          resize(min);
        } else if (action === "Restore") restore();
        else if (action === "Tuck left" || action === "Tuck right")
          settle(action === "Tuck left" ? -1 : 1);
        else if (
          action === "Small" ||
          action === "Medium" ||
          action === "Large"
        )
          resize(
            action === "Small"
              ? min
              : action === "Large"
                ? max
                : (min + max) / 2,
          );
        else {
          corner.current = {
            right: action.endsWith("right"),
            bottom: action.startsWith("Bottom"),
          };
          resize(pos.width);
        }
      };
    function toggleSize() {
      const { min, max } = bounds();
      const before = root.getBoundingClientRect();
      resize(placed.current!.width > (min + max) / 2 ? min : max);
      const after = root.getBoundingClientRect();
      if (!reduced && after.width)
        snap = root.animate(
          [
            {
              transformOrigin: "top left",
              transform: `translate(${before.x - after.x}px,${before.y - after.y}px) scale(${before.width / after.width})`,
            },
            { transformOrigin: "top left", transform: "none" },
          ],
          { duration: 210, easing: "ease-out" },
        );
    }
    function release(event?: Event) {
      if (event?.type !== "pause") heldPause = false;
      clearTimeout(hold);
      if (originalSpeed) {
        video.playbackRate = originalSpeed;
        originalSpeed = 0;
        speed(0);
      }
    }
    function distance() {
      const [a, b] = [...points.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    }
    // Mobile browsers may omit the compatibility click after a touch on
    // the gesture surface. Activate the original button on release and
    // cancel only that touch's synthesized click. Leave keyboard and mouse alone.
    const controls = ".playerTop .playbackOptions,.transport button";
    let tapControl: HTMLButtonElement | null = null;
    function controlAt(target: EventTarget | null) {
      return target instanceof Element
        ? target.closest<HTMLButtonElement>(controls)
        : null;
    }
    function cancelTap() {
      tapControl = null;
    }
    if (!mini && !stepShort) {
      stage.addEventListener(
        "touchstart",
        (e) => {
          tapControl =
            e.touches.length === 1 && root.closest(".cinema")
              ? controlAt(e.target)
              : null;
        },
        { ...opts, passive: true },
      );
      stage.addEventListener("touchcancel", cancelTap, opts);
      stage.addEventListener(
        "touchend",
        (e) => {
          const button = tapControl;
          cancelTap();
          if (!button || e.touches.length || !e.cancelable || button.disabled)
            return;
          const point = e.changedTouches[0];
          if (
            !point ||
            controlAt(
              document.elementFromPoint(point.clientX, point.clientY),
            ) !== button
          )
            return;
          e.preventDefault();
          button.click();
        },
        { ...opts, passive: false },
      );
    }
    function down(e: PointerEvent) {
      const target = e.target as Element;
      if (
        e.button !== 0 ||
        target.closest(
          controls +
            ",.skip,.timeline,.liveTimeline,.failure,.playerTop button,.shortActions,.shortInfo,.fullButton,.miniAction",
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
      if (mini && snap?.playState === "running") {
        const rect = root.getBoundingClientRect();
        snap.cancel();
        if (!placed.current!.edge)
          place({ ...placed.current!, x: rect.left, y: rect.top }, true);
      }
      if (callbacks.current.stepShort && !points.size) {
        // A second flick may start before the previous transition ends.
        for (const el of [stage, ...root.querySelectorAll(".swipePreview")])
          for (const a of el.getAnimations())
            if (a.id === "rebound") a.cancel();
        for (const old of document.querySelectorAll(".pagingShort")) {
          old.getAnimations({ subtree: true }).forEach((a) => a.cancel());
          old.remove();
        }
      }
      const point = { x: e.clientX, y: e.clientY };
      points.set(e.pointerId, point);
      horizontal = false;
      if (points.size > 1) {
        releaseDrawer();
        if (expanding) finishExpansion(true);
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
          clearPull();
          stage.style.removeProperty("transform");
          stage.style.removeProperty("border-radius");
          pinch = distance();
          const [a, b] = points.values();
          zoom?.begin(a, b);
          for (const id of points.keys()) root.setPointerCapture(id);
        }
        if (mini && points.size === 2) {
          origin = placed.current!;
          const [a, b] = points.values();
          pinchCenter = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          pinch = distance();
          root.setPointerCapture(e.pointerId);
        }
        return;
      }
      stopMotion();
      start = point;
      lastMove = downAt = performance.now();
      velocity = 0;
      dragging = false;
      ignore = false;
      delta = 0;
      if (mini) {
        grip = !!target.closest(".expandGrip");
        origin = placed.current!;
        root.setPointerCapture(e.pointerId);
      } else if (!video.paused && target.closest(".stage")) {
        hold = window.setTimeout(() => {
          if (video.paused || document.hidden) return;
          if (callbacks.current.stepShort) {
            let pause = false;
            try {
              pause = JSON.parse(
                localStorage.getItem(profileKey("appearance")) || "{}",
              ).pauseShort;
            } catch {}
            if (pause) {
              ignore = heldPause = true;
              root.setPointerCapture(e.pointerId);
              callbacks.current.pauseIntentionally(video);
              return;
            }
          }
          let rate = 2;
          try {
            rate =
              JSON.parse(localStorage.getItem(profileKey("appearance")) || "{}")
                .hold ?? 2;
          } catch {}
          if (![1.5, 2, 2.5].includes(rate)) return;
          originalSpeed = video.playbackRate;
          video.playbackRate = rate;
          speed(rate);
          ignore = true;
        }, 420);
      }
    }
    function move(e: PointerEvent) {
      if (!start || !points.has(e.pointerId)) return;
      const last = points.get(e.pointerId)!;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && points.size === 2) {
        if (mini && pinchCenter) {
          const [a, b] = points.values();
          const { left, right, top, bottom, min, max } = bounds();
          const width = clamp((origin.width * distance()) / pinch, min, max);
          const ratio = width / origin.width;
          // Keep the content under the fingers until release, even if the
          // pinch also moves the player across the middle of the screen.
          const x = (a.x + b.x) / 2 - (pinchCenter.x - origin.x) * ratio;
          const y = (a.y + b.y) / 2 - (pinchCenter.y - origin.y) * ratio;
          place(
            {
              width,
              x: clamp(x, left, right - width),
              y: clamp(y, top, bottom - (width * 9) / 16),
              edge: 0,
            },
            true,
          );
        } else {
          const [a, b] = points.values();
          zoom?.pinch(a, b, distance() / pinch);
        }
        return;
      }
      if (ignore) return;
      const dx = e.clientX - start.x,
        dy = e.clientY - start.y;
      if (!dragging && Math.hypot(dx, dy) < 8) return;
      release();
      if (zoom?.active()) {
        if (!dragging) root.setPointerCapture(e.pointerId);
        dragging = true;
        zoom.pan(e.clientX - last.x, e.clientY - last.y);
        return;
      }
      if (!mini && !dragging && Math.abs(dx) > Math.abs(dy)) {
        if (
          ((root.closest(".cinema") && !callbacks.current.stepShort) ||
            (callbacks.current.stepShort && dx < 0)) &&
          start.x > 28 &&
          start.x < innerWidth - 28
        ) {
          horizontal = true;
          root.setPointerCapture(e.pointerId);
          clearTimeout(tap);
        }
        ignore = true;
        return;
      }
      if (!dragging) {
        expanding = mini && grip && dy < 0 && -dy > Math.abs(dx);
        if (e.type !== "pointerup") root.setPointerCapture(e.pointerId);
        clearTimeout(tap);
        tap = 0;
      }
      dragging = true;
      const now = performance.now();
      velocity = (dy - delta) / Math.max(8, now - lastMove);
      lastMove = now;
      delta = dy;
      if (expanding) {
        if (!reduced) {
          const p = clamp(
            -dy / Math.min(290, Math.max(95, origin.y * 0.58)),
            0,
            1,
          );
          const targetWidth = Math.min(innerWidth, 1016);
          const x = ((innerWidth - targetWidth) / 2 - origin.x) * p;
          const y = (bounds().top - origin.y) * p;
          root.dataset.expanding = "";
          root.style.transformOrigin = "top left";
          root.style.transform =
            "translate(" +
            x +
            "px," +
            y +
            "px) scale(" +
            (1 + p * (targetWidth / origin.width - 1)) +
            ")";
        }
        return;
      }
      if (mini)
        place({ ...origin, x: origin.x + dx, y: origin.y + dy, edge: 0 }, true);
      else {
        if (callbacks.current.stepShort) {
          const offset =
            reduced || (callbacks.current.firstShort && dy > 0)
              ? 0
              : clamp(dy, -root.clientHeight, root.clientHeight);
          const preview = root.querySelector<HTMLElement>(
            dy < 0 ? ".swipePreview.ahead" : ".swipePreview.behind",
          );
          if (preview && offset) revealShort(preview);
          root.style.setProperty("--swipe-y", offset + "px");
          stage.style.transform = offset ? "translateY(" + offset + "px)" : "";
          return;
        }
        if (reduced) return;
        if (dy < 0 && root.closest(".cinema")) {
          drawer ??=
            root.parentElement!.querySelector<HTMLElement>(".videoDrawer");
          if (drawer) {
            clearPull();
            stage.style.removeProperty("transform");
            stage.style.removeProperty("border-radius");
            liftDrawer(drawer, -dy / (root.clientHeight * 0.7));
            return;
          }
        }
        releaseDrawer();
        if (dy > 0) {
          backdrop ??= pullBackdrop(root);
          root.dataset.pulling = "";
          const progress = clamp(dy / innerHeight, 0, 1);
          backdrop.style.setProperty(
            "--feed-opacity",
            String(clamp((dy - 18) / 65, 0, 1)),
          );
          backdrop.style.setProperty(
            "--shade",
            String(
              Math.min(dy / 36, 1) * clamp(1.08 - progress * 2.35, 0, 0.9),
            ),
          );
        } else if (backdrop) clearPull();
        const scale = 1 - Math.min(0.52, (Math.max(0, dy) / innerHeight) * 0.8);
        stage.style.transform =
          "translate(" +
          ((1 - scale) * stage.clientWidth) / 2 +
          "px," +
          Math.max(-45, dy * 0.82) +
          "px) scale(" +
          scale +
          ")";
        stage.style.borderRadius = "14px";
      }
    }
    function open() {
      transition.current = stage.getBoundingClientRect();
      callbacks.current.expand();
    }
    function end(e: PointerEvent) {
      // A quick drag can end before the last pointermove is delivered.
      const lastPoint = points.get(e.pointerId);
      if (
        mini &&
        !ignore &&
        !expanding &&
        points.size === 1 &&
        lastPoint &&
        e.type === "pointerup" &&
        (lastPoint.x !== e.clientX || lastPoint.y !== e.clientY)
      )
        move(e);
      if (!points.delete(e.pointerId)) return;
      if (
        heldPause &&
        e.type === "pointerup" &&
        !document.hidden &&
        video.paused &&
        !video.ended
      )
        void video.play().catch(() => {});

      release();
      if (points.size || !start) return;
      releaseDrawer();
      const elapsed = Math.max(1, performance.now() - downAt);
      const dx = e.clientX - start.x;
      const swipe =
        horizontal &&
        e.type === "pointerup" &&
        Math.abs(dx) > Math.max(72, innerWidth * 0.15) &&
        Math.abs(dx) > Math.abs(e.clientY - start.y) * 1.8;
      horizontal = false;
      start = undefined;
      if (ignore || dragging) {
        // Suppress the synthetic click following a hold or a drag.
        const stop = (event: Event) => {
          if (
            (event.target as Element).closest(
              "button:not(.shortSurface,.expand,.seekZone)",
            )
          )
            return;
          event.stopPropagation();
          event.preventDefault();
        };
        root.addEventListener("click", stop, { capture: true, once: true });
        setTimeout(() => root.removeEventListener("click", stop, true), 220);
      }
      if (swipe) {
        callbacks.current.navigate?.(dx < 0);
        return;
      }
      if (expanding) {
        finishExpansion(
          ignore ||
            e.type === "pointercancel" ||
            -delta < Math.min(105, Math.max(45, origin.y * 0.23)),
        );
        return;
      }
      if (mini) {
        if (!ignore && dragging && e.type !== "pointercancel") {
          const pos = placed.current!;
          const pastBottom = pos.y + (pos.width * 9) / 16 - bounds().bottom;
          if (
            delta > Math.abs(dx) * 1.25 &&
            (pastBottom > 48 ||
              (delta > 58 &&
                delta < innerHeight * 0.35 &&
                delta / elapsed > 0.8))
          ) {
            callbacks.current.pauseIntentionally(video);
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

          const side =
            pos.x < -pos.width * 0.24
              ? -1
              : pos.x + pos.width > innerWidth + pos.width * 0.24
                ? 1
                : 0;
          settle(side);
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
        } else if (pinchCenter && e.type !== "pointercancel") settle(0);
        else reset();
        pinchCenter = undefined;
      } else {
        const from = stage.getBoundingClientRect();
        const transform = stage.style.transform;
        const offset =
          parseFloat(root.style.getPropertyValue("--swipe-y")) || 0;
        const speed = performance.now() - lastMove > 100 ? 0 : velocity;
        let committed = false;
        root.style.removeProperty("--swipe-y");
        if (!ignore && dragging && e.type !== "pointercancel") {
          if (callbacks.current.stepShort) {
            // Reversing deliberately before release cancels even a long drag.
            if (
              !(callbacks.current.firstShort && delta > 0) &&
              speed * Math.sign(delta) > -0.65 &&
              (Math.abs(delta) > 50 ||
                (Math.abs(delta) > 26 && speed * Math.sign(delta) > 0.7))
            ) {
              if (offset && video instanceof HTMLVideoElement) {
                pageShort(root, video, offset, Math.abs(speed));
                committed = true;
              }
              callbacks.current.stepShort(delta < 0 ? 1 : -1);
            }
          } else if (delta > 65 || (delta > 30 && speed > 0.55)) {
            committed = true;
            transition.current = from;
            callbacks.current.minimize();
          } else if (delta < -55) {
            if (root.closest(".cinema")) callbacks.current.more();
            else if (video instanceof HTMLVideoElement)
              fullscreen(video, callbacks.current.notify);
          }
        }
        // Keep the dragged frame until popstate switches the dock to mini.
        if (committed && backdrop) return;
        stage.style.removeProperty("transform");
        stage.style.removeProperty("border-radius");
        if (!reduced && !committed && transform) {
          const timing = { id: "rebound", duration: 265, easing: spring };
          const rebound = stage.animate(
            [{ transform }, { transform: "none" }],
            timing,
          );
          if (backdrop) {
            backdrop.animate([{ opacity: 1 }, { opacity: 0 }], {
              ...timing,
              fill: "forwards",
            });
            rebound.onfinish = () => {
              if (!signal.signal.aborted) clearPull();
            };
          }
          if (offset)
            root
              .querySelectorAll(".swipePreview")
              .forEach((el) =>
                el.animate(
                  [{ translate: "0 " + offset + "px" }, { translate: "none" }],
                  timing,
                ),
              );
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
    if (from && from.width > 0 && !reduced) {
      // Animate the entire clipped mini-player, including its rounded mask.
      const target = mini ? root : stage;
      const to = target.getBoundingClientRect();
      if (to.width)
        snap = target.animate(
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
          {
            duration: clamp(
              185 + Math.hypot(from.x - to.x, from.y - to.y) * 0.14,
              195,
              305,
            ),
            easing: "cubic-bezier(.2,.82,.22,1)",
          },
        );
    }
    function onResize() {
      // A rotation can interrupt a drag without delivering pointerup on iOS.
      if (mini) return;
      if (start) {
        release();
        releaseDrawer();
        clearPull();
        start = undefined;
        points.clear();
        pinch = 0;
        root.style.removeProperty("--swipe-y");
        stage.style.removeProperty("transform");
        stage.style.removeProperty("border-radius");
      }
      zoom?.draw();
    }
    let stageWidth = stage.clientWidth,
      stageHeight = stage.clientHeight;
    const size = new ResizeObserver(() => {
      if (
        stageWidth === stage.clientWidth &&
        stageHeight === stage.clientHeight
      )
        return;
      stageWidth = stage.clientWidth;
      stageHeight = stage.clientHeight;
      onResize();
    });
    if (!mini) size.observe(stage);
    else {
      let previousHeight = root.parentElement!.clientHeight;
      const layer = new ResizeObserver(() => {
        const height = root.parentElement?.clientHeight;
        if (height && height !== previousHeight) {
          previousHeight = height;
          reset();
        }
      });
      layer.observe(root.parentElement!);
      signal.signal.addEventListener("abort", () => layer.disconnect(), {
        once: true,
      });
    }
    controller.current = zoom;
    if (zoom) {
      zoom.draw();
      video.addEventListener("resize", zoom.draw, opts);
    }
    document.addEventListener("visibilitychange", release, opts);
    window.addEventListener("pagehide", release, opts);
    video.addEventListener("pause", release, opts);
    root.addEventListener("pointerdown", down, opts);
    root.addEventListener("pointermove", move, opts);
    root.addEventListener("pointerup", end, opts);
    root.addEventListener("pointercancel", end, opts);
    window.addEventListener("resize", reset, opts);
    window.visualViewport?.addEventListener("resize", reset, opts);
    window.addEventListener("pageshow", reset, opts);
    return () => {
      layout.current = undefined;
      size.disconnect();
      controller.current = undefined;
      zoom?.reset();
      signal.abort();
      releaseDrawer();
      clearPull();
      snap?.cancel();
      delete root.dataset.expanding;
      root.style.removeProperty("transform");
      root.style.removeProperty("transform-origin");
      release();
      clearTimeout(tap);
      root.style.removeProperty("--swipe-y");
      stage.style.removeProperty("transform");
      stage.style.removeProperty("border-radius");
    };
  }, [mini, media]);
  function collapse() {
    transition.current =
      dock.current?.querySelector(".stage")?.getBoundingClientRect() ?? null;
    callbacks.current.minimize();
  }
  function applyZoom() {
    if (zoomAction) controller.current?.[zoomAction]();
  }
  return { dock, edge, fast, collapse, zoomAction, applyZoom, layout };
}
