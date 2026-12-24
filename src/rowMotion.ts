import { useEffect } from "react";
// Keep vertical movement native. Only claim a deliberate horizontal sweep.
export function useRowMotion() {
  useEffect(() => {
    let startX = 0,
      startY = 0,
      row: HTMLElement | null = null,
      held = 0,
      dx = 0,
      block = 0;
    function clear() {
      clearTimeout(held);
      if (row) {
        row.removeEventListener("touchmove", move, true);
        row.style.removeProperty("translate");
        row.removeAttribute("data-swiping");
      }
      row = null;
      dx = 0;
    }
    function action(el: HTMLElement, selector: string) {
      const target = el.querySelector<HTMLButtonElement>(selector);
      if (target && !target.disabled) {
        block = performance.now() + 400;
        clear();
        target.click();
      }
    }
    function down(e: TouchEvent) {
      clear();
      block = 0;
      const t = e.touches[0],
        node = e.target;
      if (
        e.touches.length !== 1 ||
        !t ||
        t.clientX < 32 ||
        !(node instanceof Element) ||
        node.closest("input,textarea,select,.sortGrip,.previewControls")
      )
        return;
      row = node.closest<HTMLElement>(
        "article:has(> .card),.queueItem,.moveItem,.clip",
      );
      if (!row) return;
      row.addEventListener("touchmove", move, {
        passive: false,
        capture: true,
      });
      startX = t.clientX;
      startY = t.clientY;
      if (node.closest(".card,.clipOpen"))
        held = window.setTimeout(() => {
          if (row) action(row, 'button[aria-label="Video options"],.clipMenu');
        }, 520);
    }
    function move(e: TouchEvent) {
      if (!row) return;
      const t = e.touches[0];
      if (!t || e.touches.length !== 1) return clear();
      const x = t.clientX - startX,
        y = t.clientY - startY;
      if (Math.hypot(x, y) < 10) return;
      clearTimeout(held);
      if (Math.abs(y) > Math.abs(x) * 0.65 || row.classList.contains("clip"))
        return clear();
      if (!e.cancelable) return clear();
      e.preventDefault();
      dx = x;
      row.dataset.swiping = x < 0 ? "left" : "right";
      row.style.translate = Math.max(-74, Math.min(x * 0.62, 74)) + "px";
    }
    function finish() {
      if (row && Math.abs(dx) > 76) {
        if (row.matches(".queueItem"))
          action(
            row,
            dx < 0
              ? 'button[aria-label^="Remove "]'
              : 'button[aria-label^="Move up "]',
          );
        else if (row.matches(".moveItem"))
          action(
            row,
            dx < 0
              ? 'button[aria-label^="Move down "]'
              : 'button[aria-label^="Move up "]',
          );
        else
          action(
            row,
            dx < 0
              ? 'button[aria-label="Video options"]'
              : 'button[aria-label^="Save"],button[aria-label^="Manage saved video"]',
          );
      }
      clear();
    }
    const ac = new AbortController(),
      opts = { signal: ac.signal, capture: true };
    document.addEventListener("touchstart", down, { ...opts, passive: true });
    document.addEventListener("touchend", finish, opts);
    document.addEventListener("touchcancel", clear, opts);
    document.addEventListener("scroll", clear, opts);
    document.addEventListener(
      "click",
      (e) => {
        if (e.detail && block > performance.now()) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      },
      opts,
    );
    return () => {
      ac.abort();
      clear();
    };
  }, []);
}
