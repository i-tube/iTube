import { useLayoutEffect, type RefObject } from "react";

// The player owns the opening pointer. The drawer owns subsequent gestures.
// Move only the recommendation rail and let the inline video keep its decoder.
export function liftDrawer(panel: HTMLElement, fraction: number) {
  const lift = Math.min(1, Math.max(0, fraction));
  panel.dataset.dragging = "";
  panel.style.setProperty("--lift", String(lift));
}
export function settleDrawer(panel: HTMLElement) {
  delete panel.dataset.dragging;
  panel.style.removeProperty("--lift");
}

export function useVideoDrawer(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  close?: () => void,
) {
  useLayoutEffect(() => {
    if (!open || !close || !ref.current) return;
    const panel = ref.current;
    if (document.activeElement?.matches(":focus-visible"))
      panel
        .querySelector<HTMLButtonElement>(".drawerTitle button")
        ?.focus({ preventScroll: true });
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let start: { id: number; x: number; y: number; t: number } | undefined;
    let dragging = false,
      dy = 0;
    const cancel = () => {
      start = undefined;
      dragging = false;
      settleDrawer(panel);
    };
    panel.addEventListener(
      "pointerdown",
      (e) => {
        if (!e.isPrimary || e.button !== 0) return cancel();
        start = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
        dy = 0;
      },
      opts,
    );
    panel.addEventListener(
      "pointermove",
      (e) => {
        if (!start || start.id !== e.pointerId) return;
        dy = Math.max(0, e.clientY - start.y);
        if (!dragging) {
          const dx = Math.abs(e.clientX - start.x);
          if (dx > 8 && dx > dy) return cancel();
          if (dy < 8) return;
          dragging = true;
          panel.setPointerCapture(e.pointerId);
        }
        if (!reduced) liftDrawer(panel, 1 - dy / (panel.clientHeight * 0.7));
      },
      opts,
    );
    panel.addEventListener(
      "pointerup",
      (e) => {
        if (!start || start.id !== e.pointerId) return;
        const dismiss =
          dragging &&
          (dy > panel.clientHeight * 0.22 ||
            (dy > 32 && dy / Math.max(1, e.timeStamp - start.t) > 0.55));
        cancel();
        if (dismiss) close();
      },
      opts,
    );
    panel.addEventListener("pointercancel", cancel, opts);
    window.addEventListener("blur", cancel, opts);
    panel.addEventListener(
      "lostpointercapture",
      (e) => {
        if (e.target === panel) cancel();
      },
      opts,
    );
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Escape" && !document.querySelector("dialog[open]"))
          close();
      },
      opts,
    );
    return () => {
      controller.abort();
      cancel();
    };
  }, [open, close, ref]);
}
