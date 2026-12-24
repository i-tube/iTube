// WebKit can drift fixed/sticky elements during root scrolling in Home Screen
// apps (webkit.org/b/301172). Only the feed scrolls in the installed layout.
export function installedFeed() {
  return (
    matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function feedScroller() {
  return document.querySelector<HTMLElement>(".installedFeed") ?? window;
}

export function feedY() {
  const scroller = feedScroller();
  return scroller instanceof HTMLElement ? scroller.scrollTop : window.scrollY;
}

export function observeFeedSize(observer: ResizeObserver) {
  observer.observe(document.body);
  const main = document.querySelector(".installedFeed > main");
  if (main) observer.observe(main);
}

export function viewport() {
  const top =
    (
      document.querySelector(".chips") || document.querySelector("main .top")
    )?.getBoundingClientRect().bottom || 0;
  const nav = document.querySelector("nav")?.getBoundingClientRect();
  const bottom =
    nav && nav.width > nav.height
      ? Math.min(innerHeight, nav.top)
      : innerHeight;
  return { top, bottom };
}
export function score(
  thumb: HTMLElement,
  { top, bottom }: ReturnType<typeof viewport>,
) {
  const r = thumb.getBoundingClientRect();
  const visible = Math.min(bottom, r.bottom) - Math.max(top, r.top);
  if (
    !r.height ||
    visible < 0.7 * r.height ||
    r.right <= 0 ||
    r.left >= innerWidth
  )
    return Infinity;
  return Math.hypot(
    (r.top + r.bottom - top - bottom) / 2,
    (r.left + r.right - innerWidth) / 2,
  );
}

// Prefer the card ahead of the scroll only when both are similarly visible.
export function likelyPreview(direction: number) {
  const bounds = viewport(),
    first = feedY() <= 0;
  let closest = Infinity,
    candidate: HTMLElement | undefined;
  for (const el of document.querySelectorAll<HTMLElement>(
    "main .thumb[data-preview]",
  )) {
    const distance = score(el, bounds);
    if (!Number.isFinite(distance)) continue;
    if (first) return el;
    const box = el.getBoundingClientRect();
    const ahead =
      (box.top + box.bottom - bounds.top - bounds.bottom) * direction > 0;
    const rank = distance - (ahead ? Math.min(48, innerHeight * 0.05) : 0);
    if (rank < closest) {
      closest = rank;
      candidate = el;
    }
  }
  return candidate;
}
export function approach() {
  let last = feedY(),
    direction = 0;
  return () => {
    const now = feedY();
    if (Math.abs(now - last) > 12) {
      direction = Math.sign(now - last);
      last = now;
    }
    return direction;
  };
}
