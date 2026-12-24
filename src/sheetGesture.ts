import { spring } from "./motion";
import { useEffect, useRef, type RefObject } from "react";

// A downward drag belongs to the sheet only when it starts on the header
// or at the top of the list. Never take over an in-progress scroll.
export function useSheetGesture(
  ref: RefObject<HTMLDialogElement | null>,
  close: () => void,
) {
  const dismiss = useRef(close);
  dismiss.current = close;
  useEffect(() => {
    const dialog = ref.current!;
    const controller = new AbortController();
    const signal = controller.signal;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: Touch | PointerEvent | undefined,
      distance = 0,
      started = 0,
      active = false,
      closing = false;
    let fromHeader = false;
    let velocity = 0,
      lastMove = 0;
    let animation: Animation | undefined,
      composerAnimation: Animation | undefined;
    let footer: HTMLElement | null = null,
      limit = 0,
      travel = 0;
    const translate = (dy: number) => "translate3d(0," + dy + "px,0)";
    const pin = (dy: number) => translate(-Math.min(limit, dy));
    const shade = (dy: number) =>
      "0 " +
      -dy +
      "px 0 rgb(0 0 0 / " +
      0.8 * Math.max(0, 1 - dy / travel) +
      ")";
    function frame(dy: number) {
      return {
        transform: translate(dy),
        ...(dialog.classList.contains("discussion") && !dialog.matches(":modal")
          ? { boxShadow: shade(dy) }
          : {}),
      };
    }
    function finish(cancel: boolean) {
      start = undefined;
      if (!active) return;
      active = false;
      const elapsed = Math.max(1, performance.now() - started);
      const speed =
        performance.now() - lastMove > 100
          ? 0
          : Math.min(3, velocity || distance / elapsed);
      closing =
        !cancel &&
        (distance >= Math.min(96, dialog.offsetHeight * 0.35) ||
          (distance >= 40 && speed > 0.65));
      const to = closing ? Math.max(distance, travel + 2) : 0;

      const duration = closing
        ? Math.max(
            230,
            Math.min(350, 235 + (to - distance) * 0.22 - speed * 16),
          )
        : 290;
      dialog.style.removeProperty("transform");
      dialog.style.removeProperty("box-shadow");
      footer?.style.removeProperty("transform");
      if (closing) dialog.classList.add("leaving");
      if (reduced) {
        if (closing) dismiss.current();
        return;
      }
      const timing: KeyframeAnimationOptions = {
        duration,
        easing: closing ? "cubic-bezier(.24,.56,.45,1)" : spring,
        fill: closing ? "forwards" : "none",
      };
      animation = dialog.animate([frame(distance), frame(to)], timing);
      if (footer) {
        const frames = [{ transform: pin(distance), offset: 0 }];
        if (distance < limit && to > limit)
          frames.push({
            transform: pin(limit),
            offset: (limit - distance) / (to - distance),
          });
        frames.push({ transform: pin(to), offset: 1 });
        composerAnimation = footer.animate(frames, timing);
      }
      animation.onfinish = () => {
        if (closing && !signal.aborted) dismiss.current();
      };
    }
    dialog.addEventListener(
      "touchstart",
      (e) => {
        if (closing) return;
        finish(true);
        const target = e.target as Element;
        if (
          e.touches.length !== 1 ||
          target === dialog ||
          target.closest(
            "input,textarea,select,footer,.sortGrip,[contenteditable]",
          )
        )
          return;
        const scroll = target.closest(".commentList,.cueList") ?? dialog;
        fromHeader = !!target.closest(".sheet > header,.discussionHead");
        if (!fromHeader && scroll.scrollTop > 0) return;
        start = e.touches[0];
        lastMove = started = performance.now();
        velocity = 0;
        distance = 0;
      },
      { signal, passive: true },
    );
    function move(finger: Touch | PointerEvent, e: TouchEvent | PointerEvent) {
      if (!start) return;
      const dy = finger.clientY - start.clientY;
      if (!active) {
        if (dy <= 0 || Math.abs(finger.clientX - start.clientX) >= dy)
          return finish(true);
        active = true;
        animation?.cancel();
        composerAnimation?.cancel();
        travel = Math.max(1, innerHeight - dialog.getBoundingClientRect().top);
        footer = dialog.querySelector("footer");
        limit = footer
          ? Math.max(
              0,
              dialog.clientHeight -
                footer.offsetHeight -
                (dialog.querySelector(".discussionHead")?.clientHeight ?? 0) -
                50,
            )
          : 0;
      }
      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      velocity = (dy - distance) / Math.max(8, now - lastMove);
      lastMove = now;
      distance = Math.max(0, dy);
      if (!reduced) {
        Object.assign(dialog.style, frame(distance));
        if (footer) footer.style.transform = pin(distance);
      }
    }
    dialog.addEventListener(
      "touchmove",
      (e) => {
        if (!start) return;
        // The pinned header already disables panning via touch-action.
        // During momentum scrolling a touchmove may be noncancelable.
        if (e.touches.length !== 1 || (!fromHeader && !e.cancelable))
          return finish(true);
        move(e.touches[0], e);
      },
      { signal, passive: false },
    );
    // Touch already has implicit pointer capture. Handle it only via touch events.
    dialog.addEventListener(
      "pointerdown",
      (e) => {
        const target = e.target as Element;
        if (
          e.pointerType === "touch" ||
          closing ||
          e.button !== 0 ||
          !target.closest(".discussionHead,.sheet > header") ||
          target.closest("button")
        )
          return;
        target.setPointerCapture(e.pointerId);
        start = e;
        lastMove = started = performance.now();
        velocity = 0;
        distance = 0;
      },
      { signal },
    );
    dialog.addEventListener(
      "pointermove",
      (e) => {
        if (start instanceof PointerEvent && e.pointerId === start.pointerId)
          move(e, e);
      },
      { signal },
    );
    for (const name of ["pointerup", "pointercancel"] as const)
      dialog.addEventListener(
        name,
        (e) => {
          if (start instanceof PointerEvent && e.pointerId === start.pointerId)
            finish(name === "pointercancel");
        },
        { signal },
      );
    dialog.addEventListener(
      "click",
      (e) => {
        if (closing) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      { signal, capture: true },
    );
    dialog.addEventListener("touchend", () => finish(false), { signal });
    dialog.addEventListener("touchcancel", () => finish(true), { signal });
    return () => {
      controller.abort();
      dialog.classList.remove("leaving");
      animation?.cancel();
      composerAnimation?.cancel();
      footer?.style.removeProperty("transform");
      dialog.style.removeProperty("box-shadow");
      dialog.style.removeProperty("transform");
    };
  }, [ref]);
}
