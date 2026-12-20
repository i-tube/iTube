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
    let start: Touch | undefined,
      distance = 0,
      started = 0,
      active = false,
      closing = false;
    let animation: Animation | undefined;
    function finish(cancel: boolean) {
      start = undefined;
      if (!active) return;
      active = false;
      const elapsed = Math.max(1, performance.now() - started);
      closing =
        !cancel &&
        (distance >= Math.min(96, dialog.offsetHeight * 0.35) ||
          (distance >= 40 && distance / elapsed > 0.65));
      const from = dialog.style.transform;
      dialog.style.removeProperty("transform");
      const to = closing ? innerHeight - dialog.getBoundingClientRect().top : 0;
      if (reduced) {
        if (closing) dismiss.current();
        return;
      }
      animation = dialog.animate(
        [{ transform: from }, { transform: "translateY(" + to + "px)" }],
        { duration: 170, easing: "ease-out" },
      );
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
          target.closest("input,textarea,select,footer,[contenteditable]")
        )
          return;
        const scroll = target.closest(".commentList") ?? dialog;
        if (
          !target.closest(".sheet > header,.discussionHead") &&
          scroll.scrollTop > 0
        )
          return;
        start = e.touches[0];
        started = performance.now();
        distance = 0;
      },
      { signal, passive: true },
    );
    dialog.addEventListener(
      "touchmove",
      (e) => {
        if (!start) return;
        if (e.touches.length !== 1 || !e.cancelable) return finish(true);
        const finger = e.touches[0],
          dy = finger.clientY - start.clientY;
        if (!active) {
          if (dy <= 0 || Math.abs(finger.clientX - start.clientX) >= dy)
            return finish(true);
          active = true;
          animation?.cancel();
        }
        e.preventDefault();
        distance = Math.max(0, dy);
        if (!reduced) dialog.style.transform = "translateY(" + distance + "px)";
      },
      { signal, passive: false },
    );
    dialog.addEventListener("touchend", () => finish(false), { signal });
    dialog.addEventListener("touchcancel", () => finish(true), { signal });
    return () => {
      controller.abort();
      animation?.cancel();
      dialog.style.removeProperty("transform");
    };
  }, [ref]);
}
