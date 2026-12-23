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
