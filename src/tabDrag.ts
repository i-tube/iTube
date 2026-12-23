import { useLayoutEffect, useRef } from "react";

// Leave ordinary taps and keyboard activation to the buttons. Only a
// horizontal drag takes capture, and only its release changes the route.
export function useTabDrag(visible: boolean, current: string, order: string) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!visible || !bar) return;
    const buttons = Array.from(bar.querySelectorAll("button"));
    const active = buttons.findIndex((b) => b.hasAttribute("aria-current"));
    const client = new AbortController();
    const opts = { signal: client.signal };
    let point: PointerEvent | undefined,
      dragging = false,
      suppress = false,
      timer = 0;
    function position(index: number) {
      bar!.style.setProperty("--tab-x", index * 100 + "%");
      bar!.toggleAttribute("data-highlight", index >= 0);
    }
    bar.style.setProperty("--tabs", String(buttons.length));
    position(active);
    function cancel() {
      point = undefined;
      dragging = false;
      bar!.removeAttribute("data-tracking");
      position(active);
    }
    bar.addEventListener(
      "pointerdown",
      (e) => {
        suppress = false;
        if (!e.isPrimary || e.button !== 0 || innerWidth >= 700)
          return cancel();
        point = e;
      },
      opts,
    );
    function index(x: number) {
      const first = buttons[0].getBoundingClientRect();
      return Math.max(
        0,
        Math.min(buttons.length - 1, (x - first.left) / first.width - 0.5),
      );
    }
    bar.addEventListener(
      "pointermove",
      (e) => {
        if (point?.pointerId !== e.pointerId) return;
        if (!dragging) {
          const dx = Math.abs(e.clientX - point.clientX),
            dy = Math.abs(e.clientY - point.clientY);
          if (dy > dx && dy > 7) return cancel();
          if (dx < 8) return;
          dragging = true;
          bar.setPointerCapture(e.pointerId);
          bar.setAttribute("data-tracking", "");
        }
        position(index(e.clientX));
      },
      opts,
    );
    bar.addEventListener(
      "pointerup",
      (e) => {
        if (point?.pointerId !== e.pointerId) return;
        if (!dragging) return cancel();
        const bounds = bar.getBoundingClientRect();
        const target = Math.round(index(e.clientX));
        cancel();
        suppress = true;
        clearTimeout(timer);
        timer = window.setTimeout(() => (suppress = false), 400);
        if (
          e.clientY >= bounds.top - 36 &&
          e.clientY <= bounds.bottom + 36 &&
          target !== active
        )
          buttons[target].click();
      },
      opts,
    );
    bar.addEventListener(
      "click",
      (e) => {
        if (suppress && e.detail > 0) {
          e.stopPropagation();
          e.preventDefault();
          suppress = false;
        }
      },
      { ...opts, capture: true },
    );
    bar.addEventListener("pointercancel", cancel, opts);
    // Touch implicitly captures the icon. Transferring that capture to the
    // bar fires a bubbling lostpointercapture on the original child.
    bar.addEventListener(
      "lostpointercapture",
      (e) => {
        if (e.target === bar) cancel();
      },
      opts,
    );
    window.addEventListener("resize", cancel, opts);
    window.addEventListener("blur", cancel, opts);
    return () => {
      clearTimeout(timer);
      client.abort();
      cancel();
    };
  }, [visible, current, order]);
  return ref;
}
