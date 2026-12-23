import { feedY } from "./feedScroll";
import { canLoadAhead, connection } from "./playback";

// One observer for the feed, recommendations, and Shorts shelves. Rebuild only
// after a deliberate reversal, never during every frame of a scroll.
const targets = new Map<Element, Set<(near: boolean) => void>>();
let observer: IntersectionObserver | undefined;
let forward = true,
  anchor = 0;
function refresh() {
  observer?.disconnect();
  const margin = canLoadAhead()
    ? forward
      ? "480px 0px 1680px"
      : "1680px 0px 480px"
    : "0px";
  observer = new IntersectionObserver(
    (entries) => {
      const distance = ({ boundingClientRect: r }: IntersectionObserverEntry) =>
        Math.max(0, r.top - innerHeight, -r.bottom);
      entries.sort((a, b) => distance(a) - distance(b));
      for (const entry of entries) {
        const near = entry.isIntersecting;
        const image = entry.target.querySelector<HTMLImageElement>(
          ".thumb img,.clipOpen img",
        );
        if (near && image && !document.hidden) {
          image.fetchPriority =
            entry.boundingClientRect.top < innerHeight &&
            entry.boundingClientRect.bottom > 0
              ? "high"
              : "auto";
          image.loading = "eager";
        }
        targets.get(entry.target)?.forEach((change) => change(near));
      }
    },
    { root: document.querySelector(".installedFeed"), rootMargin: margin },
  );
  for (const target of targets.keys()) observer.observe(target);
}
function scroll(e: Event) {
  if (
    e.target !== document &&
    !(
      e.target instanceof HTMLElement &&
      e.target.classList.contains("installedFeed")
    )
  )
    return;
  const delta = feedY() - anchor;
  if (Math.abs(delta) < 60) return;
  anchor = feedY();
  if (forward === delta > 0) return;
  forward = delta > 0;
  refresh();
}
export function anticipate(target: Element, change: (near: boolean) => void) {
  if (!targets.size) {
    anchor = feedY();
    forward = true;
    window.addEventListener("scroll", scroll, { passive: true, capture: true });
    document.addEventListener("visibilitychange", refresh);
    connection?.addEventListener("change", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    refresh();
  }
  const callbacks = targets.get(target) ?? new Set();
  callbacks.add(change);
  targets.set(target, callbacks);
  observer!.observe(target);
  return () => {
    callbacks.delete(change);
    if (!callbacks.size) {
      targets.delete(target);
      observer?.unobserve(target);
    }
    if (!targets.size) {
      observer?.disconnect();
      observer = undefined;
      window.removeEventListener("scroll", scroll, true);
      document.removeEventListener("visibilitychange", refresh);
      connection?.removeEventListener("change", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    }
  };
}
