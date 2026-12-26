import { useLayoutEffect, useRef } from "react";
import { cache, keyFor, previousRoute, type Route } from "./navigation";
import { feedY, feedScroller, installedFeed } from "./feedScroll";
import { readyShort } from "./handoff";
import { thumbnails } from "./thumbnails";

export const spring = "cubic-bezier(.22,1.14,.36,1)";
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const rect = (r: DOMRect) => ({
  left: r.x + "px",
  top: r.y + "px",
  width: r.width + "px",
  height: r.height + "px",
});
function poster(src: string, box: DOMRect) {
  const el = document.createElement("div");
  el.className = "movingPoster";
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, rect(box), {
    backgroundImage: "url(" + JSON.stringify(src) + ")",
  });
  return el;
}
function captureFrame(video: HTMLVideoElement, width: number) {
  if (video.videoWidth && video.readyState >= 2) {
    const frame = document.createElement("canvas");
    frame.width = width;
    frame.height = Math.max(
      1,
      Math.min(
        860,
        Math.round((frame.width * video.videoHeight) / video.videoWidth),
      ),
    );
    try {
      frame.getContext("2d")?.drawImage(video, 0, 0, frame.width, frame.height);
      return frame;
    } catch {
      /* The poster remains available. */
    }
  }
}
function fly(
  src: string,
  from: DOMRect,
  to: DOMRect,
  frame?: HTMLCanvasElement,
) {
  if (
    (!src && !frame) ||
    !from.width ||
    !to.width ||
    to.bottom <= 0 ||
    to.top >= innerHeight ||
    reduced()
  )
    return;
  const el = poster(src, to);
  if (frame) el.append(frame);
  document.body.append(el);
  const transform =
    "translate3d(" +
    (from.x - to.x) +
    "px," +
    (from.y - to.y) +
    "px,0) scale(" +
    from.width / to.width +
    "," +
    from.height / to.height +
    ")";
  const animation = el.animate(
    [
      { transform, opacity: 1, borderRadius: "14px" },
      { transform: "none", opacity: 1, offset: 0.81 },
      { transform: "none", opacity: 0 },
    ],
    { duration: 285, easing: "cubic-bezier(.24,.78,.28,1)" },
  );
  const interrupt = () => animation.cancel();
  document.addEventListener("pointerdown", interrupt, true);
  animation.onfinish = animation.oncancel = () => {
    document.removeEventListener("pointerdown", interrupt, true);
    el.remove();
  };
}
let origin:
  | {
      box: DOMRect;
      id: string;
      src: string;
      preview?: WeakRef<HTMLVideoElement>;
    }
  | undefined;
export function fromCard(id: string, button: HTMLElement) {
  const thumb = button.querySelector(".thumb") || button;
  const img =
    thumb instanceof HTMLImageElement ? thumb : thumb.querySelector("img");
  const preview = button.parentElement?.querySelector<HTMLVideoElement>(
    ".feedPlayback.ready video",
  );
  origin = {
    id,
    preview: preview ? new WeakRef(preview) : undefined,
    box: thumb.getBoundingClientRect(),
    src: img?.currentSrc || img?.src || "",
  };
}
export function openingPoster(id: string) {
  return origin?.id === id && origin.src && !origin.src.startsWith("blob:")
    ? origin.src
    : undefined;
}
export function useOpening(id: string) {
  useLayoutEffect(() => {
    const source = origin;
    origin = undefined;
    const stage = document.querySelector(".watch .stage");
    if (!stage || source?.id !== id || reduced()) return;
    const from = source.box,
      to = stage.getBoundingClientRect();
    // Move the actual playing preview when ownership transferred. A bitmap
    // would hide the decoder's live frames until the animation finished.
    const preview = source.preview?.deref();
    if (
      preview &&
      stage.contains(preview) &&
      preview.readyState >= 2 &&
      from.width &&
      to.width &&
      to.height
    ) {
      const animation = stage.animate(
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
              "," +
              from.height / to.height +
              ")",
            borderRadius: "14px",
          },
          {
            transformOrigin: "top left",
            transform: "none",
            borderRadius: "0px",
          },
        ],
        {
          id: "preview-open",
          duration: 225,
          easing: "cubic-bezier(.2,.8,.25,1)",
        },
      );
      const cancel = () => animation.cancel();
      const clear = () =>
        document.removeEventListener("pointerdown", cancel, true);
      document.addEventListener("pointerdown", cancel, true);
      animation.oncancel = animation.onfinish = clear;
      return () => {
        clear();
        cancel();
      };
    }
    fly(source.src, from, to);
  }, [id]);
}
export function returnToCard(id: string) {
  const stage = document.querySelector(".mini .stage");
  const thumb = Array.from(
    document.querySelectorAll<HTMLElement>("main [data-prepare]"),
  )
    .find((el) => el.dataset.prepare === id)
    ?.querySelector(".thumb");
  const img = thumb?.querySelector("img");
  if (stage && thumb && img)
    fly(
      img.currentSrc || img.src,
      stage.getBoundingClientRect(),
      thumb.getBoundingClientRect(),
    );
}

// Keep only geometry and public poster URLs, never a cloned player or DOM tree.
const strips =
  "main .chips,main .mixStrip,main .liveStrip,main .shortRow,main .historyStrip,main .postGallery";
type Preview = {
  y: number;
  anchor?: { id: string; top: number };
  offsets: { name: string; left: number }[];
  width: number;
  tiles: {
    box: DOMRect;
    src: string;
    title: string;
    by?: string;
    duration?: string;
    progress?: string;
  }[];
};
const previews = new Map<string, Preview>();
export function captureFeed(route: Route) {
  if (!document.querySelector("main")) return;
  const tiles = [];
  let anchor: Preview["anchor"];
  let nearest = Infinity;
  for (const el of document.querySelectorAll<HTMLElement>(
    "main .card,main .clipOpen,main .historyStrip button",
  )) {
    const thumb = el.querySelector(".thumb") || el;
    const box = thumb.getBoundingClientRect();
    if (box.top > innerHeight) break;
    if (box.bottom < -90 || box.right <= 0 || box.left >= innerWidth) continue;
    const id =
      el.dataset.prepare ||
      el.closest<HTMLElement>("[data-short-id]")?.dataset.shortId;
    const distance = Math.abs((box.bottom + box.top - innerHeight) / 2);
    if (id && distance < nearest && box.bottom > 0 && box.top < innerHeight) {
      anchor = { id, top: box.top };
      nearest = distance;
    }
    const img = thumb.querySelector("img");
    tiles.push({
      box,
      by:
        el.closest("article")?.querySelector(".byline span")?.textContent || "",
      duration: thumb.querySelector("b")?.textContent || "",
      progress: thumb.querySelector("i")?.style.width,
      src: img?.currentSrc || img?.src || "",
      title: el.querySelector("strong")?.textContent || "",
    });
    if (tiles.length >= 12) break;
  }
  if (previews.size >= 5) previews.delete(previews.keys().next().value!);
  const offsets = Array.from(
    document.querySelectorAll<HTMLElement>(strips),
    (el) => ({ name: el.className, left: el.scrollLeft }),
  );
  previews.set(keyFor(route), {
    anchor,
    y: feedY(),
    width: innerWidth,
    tiles,
    offsets,
  });
}
// Only correct the saved visit, never a new visit or a user's own scroll.
export function restoreAnchor(key: string, y: number) {
  const view = previews.get(key);
  if (!view?.anchor || y < 40 || Math.abs(y - view.y) > 2) return;
  const { id, top } = view.anchor;
  const selector =
    'main [data-prepare="' +
    CSS.escape(id) +
    '"] .thumb,main [data-short-id="' +
    CSS.escape(id) +
    '"] .clipOpen';
  const scroller = feedScroller();
  function align() {
    const el = document.querySelector(selector);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - top;
    if (Math.abs(delta) > 1) scroller.scrollTo(0, feedY() + delta);
  }
  align();
  // A history traversal may apply a viewport correction after layout.
  let frame = requestAnimationFrame(() => {
    align();
    frame = requestAnimationFrame(align);
  });
  const observer = new ResizeObserver(align);
  const main = document.querySelector("main");
  if (main) observer.observe(main);
  const controller = new AbortController();
  const stop = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    observer.disconnect();
    controller.abort();
  };
  const timer = setTimeout(stop, 900);
  for (const event of [
    "pointerdown",
    "touchstart",
    "wheel",
    "keydown",
    "resize",
    "pagehide",
  ])
    window.addEventListener(event, stop, {
      capture: true,
      passive: true,
      signal: controller.signal,
    });
  return stop;
}
export function restoreStrips(route: Route) {
  const view = previews.get(keyFor(route));
  if (!view || view.width !== innerWidth) return;
  document.querySelectorAll<HTMLElement>(strips).forEach((el, i) => {
    const saved = view.offsets[i];
    if (saved?.name === el.className && saved.left) el.scrollLeft = saved.left;
  });
}
export function clearPreviews() {
  previews.clear();
  clearReels();
  origin = undefined;
}
function backPreview(route: Route, parent: HTMLElement = document.body) {
  const panel = document.createElement("div");
  panel.className = "backPreview";
  panel.setAttribute("aria-hidden", "true");
  const view = previews.get(keyFor(route));
  const tiles: Preview["tiles"] | undefined =
    view?.width === innerWidth
      ? view.tiles
      : cache
          .get(keyFor(route))
          ?.items.slice(0, 3)
          .map((v, i) => ({
            box: new DOMRect(
              0,
              92 + i * ((innerWidth * 9) / 16 + 78),
              innerWidth,
              (innerWidth * 9) / 16,
            ),
            src: thumbnails(v.id, v.short)[0],
            title: v.title,
          }));
  for (const t of tiles || []) {
    const tile = poster(t.src, t.box);
    const title = document.createElement("b");
    title.textContent = t.title;
    tile.append(title);
    if (t.by) {
      const by = document.createElement("small");
      by.textContent = t.by;
      title.append(by);
    }
    if (t.duration) {
      const badge = document.createElement("span");
      badge.textContent = t.duration;
      tile.append(badge);
    }
    if (t.progress) {
      const bar = document.createElement("i");
      bar.style.width = t.progress;
      tile.append(bar);
    }
    panel.append(tile);
  }
  const header = document.createElement("strong");
  header.textContent = route.title || route.tab;
  panel.append(header);
  parent.append(panel);
  return panel;
}
// Reuse the inert feed preview without mounting a second player.
export function pullBackdrop(root: HTMLElement) {
  const panel = document.createElement("div");
  panel.className = "pullBackdrop";
  panel.setAttribute("aria-hidden", "true");
  const route = previousRoute(true);
  if (route) backPreview(route, panel);
  root.append(panel);
  return panel;
}
export function useEdgeBack(full: boolean, route: Route, short: boolean) {
  const last = useRef({
    key: keyFor(route),
    depth: history.state?.depth || 1,
    full,
  });
  const interactive = useRef(false);
  useLayoutEffect(() => {
    const before = last.current;
    const depth = history.state?.depth || 1;
    const key = keyFor(route);
    last.current = { key, depth, full };
    const gestured = interactive.current;
    interactive.current = false;
    if (gestured || full || reduced() || key === before.key || document.hidden)
      return;
    const page = document.querySelector("main");
    const back = depth < before.depth;
    const push = ["Channel", "Search", "Playlist"].includes(route.tab);
    const dx = back ? -28 : push ? Math.min(96, innerWidth * 0.22) : 0;
    const entry = page?.animate(
      [
        { translate: dx ? dx + "px 0" : "none", opacity: 0.68 },
        { translate: "none", opacity: 1 },
      ],
      {
        id: "route-entry",
        duration: dx ? 210 : 145,
        easing: "cubic-bezier(.2,.8,.25,1)",
      },
    );
    return () => entry?.cancel();
  }, [keyFor(route), full]);
  useLayoutEffect(() => {
    const previous = previousRoute(full);
    if (!previous || short || !history.state) return;
    const page = document.querySelector<HTMLElement>(full ? ".watch" : "main");
    if (!page) return;
    const controller = new AbortController();
    const { signal } = controller;
    let slide: Animation | undefined;
    let start: Touch | undefined,
      panel: HTMLElement | undefined,
      dx = 0,
      lastX = 0,
      velocity = 0,
      time = 0,
      settling = false;
    function reset() {
      document.removeEventListener("touchmove", move);
      slide?.cancel();
      slide = undefined;
      start = undefined;
      panel?.remove();
      panel = undefined;
      page!.classList.remove("slidingBack");
      page!.style.removeProperty("translate");
      settling = false;
    }
    const turn = matchMedia("(orientation: landscape)");
    turn.addEventListener("change", reset, { signal });
    function finish(cancel: boolean) {
      if (!start) return;
      document.removeEventListener("touchmove", move);
      start = undefined;
      if (!panel) return;
      const speed = performance.now() - time < 110 ? velocity : 0;
      const commit =
        !cancel &&
        speed > -0.5 &&
        (dx > innerWidth * 0.38 || (dx > 55 && speed > 0.65));
      const done = () => {
        if (signal.aborted) return;
        if (commit) {
          interactive.current = true;
          history.back();
        } else reset();
      };
      if (reduced()) return done();
      settling = true;
      const end = commit ? innerWidth : 0;
      const timing = {
        duration: commit
          ? Math.max(95, Math.min(220, (innerWidth - dx) / Math.max(1, speed)))
          : 220,
        easing: commit ? "ease-out" : spring,
        fill: "forwards" as const,
      };
      slide = page!.animate(
        [{ translate: dx + "px" }, { translate: end + "px" }],
        timing,
      );
      panel.animate(
        [
          { transform: panel.style.transform, filter: panel.style.filter },
          {
            transform: "translateX(" + (end - innerWidth) * 0.18 + "px)",
            filter: commit ? "brightness(1)" : "brightness(.72)",
          },
        ],
        timing,
      );
      slide.onfinish = done;
    }
    document.addEventListener(
      "touchstart",
      (e) => {
        if (settling) return;
        if (e.touches.length !== 1) return finish(true);
        const finger = e.touches[0],
          target = e.target as Element;
        if (
          finger.clientX >
            (installedFeed() && !full ? Math.min(84, innerWidth * 0.2) : 28) ||
          !page.contains(target) ||
          target.closest(
            "dialog,input,textarea,select,.timeline,.chips,.shortRow,.watchFilters,.historyStrip,.mixStrip,.liveStrip,.postGallery",
          ) ||
          document.querySelector("dialog[open]")
        )
          return;
        start = finger;
        dx = lastX = velocity = 0;
        time = performance.now();
        // Keep ordinary scrolling off the blocking touch path.
        document.addEventListener("touchmove", move, { passive: false });
      },
      { signal, passive: true },
    );
    function move(e: TouchEvent) {
      if (!start) return;
      if (!e.cancelable || e.touches.length !== 1) return finish(true);
      const x = e.touches[0].clientX - start.clientX,
        y = e.touches[0].clientY - start.clientY;
      if (!panel) {
        if (Math.hypot(x, y) < 8) return;
        if (x <= Math.abs(y) * 1.3) return finish(true);
        page!
          .getAnimations()
          .filter((a) => a.id === "route-entry")
          .forEach((a) => a.cancel());
        panel = backPreview(previous!);
        page!.classList.add("slidingBack");
      }
      e.preventDefault();
      dx = Math.min(innerWidth, Math.max(0, x));
      const now = performance.now();
      velocity = (dx - lastX) / Math.max(1, now - time);
      time = now;
      lastX = dx;
      if (!reduced()) {
        panel.style.filter =
          "brightness(" + (0.72 + (0.28 * dx) / innerWidth) + ")";
        page!.style.translate = dx + "px";
        panel.style.transform =
          "translateX(" + (dx - innerWidth) * 0.18 + "px)";
      }
    }
    document.addEventListener("touchend", () => finish(false), { signal });
    document.addEventListener("touchcancel", () => finish(true), { signal });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) reset();
      },
      { signal },
    );
    window.addEventListener("resize", reset, { signal });
    window.addEventListener("pagehide", reset, { signal });
    window.addEventListener(
      "popstate",
      () => {
        controller.abort();
        reset();
      },
      { signal },
    );
    return () => {
      controller.abort();
      reset();
    };
  }, [route, full, short]);
}

// Finish the drag over the new player. There is only ever one playing video.
// A low-resolution copy of the outgoing frame fills the trailing edge.
const frames = new Map<string, { time: number; frame?: HTMLCanvasElement }>();
export function clearReels() {
  frames.clear();
}
export function keepReel(id: string, video: HTMLVideoElement) {
  if (
    !video.currentTime ||
    video.ended ||
    video.duration - video.currentTime < 0.75
  ) {
    frames.delete(id);
    return;
  }
  frames.delete(id);
  if (frames.size >= 3) frames.delete(frames.keys().next().value!);
  frames.set(id, { time: video.currentTime, frame: captureFrame(video, 360) });
}
export function reelTime(id: string) {
  return frames.get(id)?.time;
}
export function revealShort(preview: HTMLElement) {
  if (!preview.style.backgroundImage)
    preview.style.backgroundImage = 'url("' + preview.dataset.poster + '")';
  if (preview.firstChild) return;
  const saved = frames.get(preview.dataset.clip!)?.frame;
  if (saved) {
    preview.append(saved);
    return;
  }
  const video = readyShort(preview.dataset.clip!);
  const frame = video && captureFrame(video, 480);
  if (frame) preview.append(frame);
}
export function pageShort(
  root: HTMLElement,
  video: HTMLVideoElement,
  offset: number,
  velocity: number,
) {
  const next = offset < 0;
  const preview = root.querySelector<HTMLElement>(
    next ? ".swipePreview.ahead" : ".swipePreview.behind",
  );
  if (!preview || !offset) return;
  // A second flick can finish before the first animation. Never leave a
  // stale full-screen layer above the active Short.
  document.querySelectorAll(".pagingShort").forEach((old) => {
    old.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    old.remove();
  });
  const bounds = root.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "pagingShort";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, rect(bounds));
  const outgoing = poster(
    video.poster,
    new DOMRect(0, 0, bounds.width, bounds.height),
  );
  const frame = captureFrame(video, 480);
  if (frame) outgoing.append(frame);
  layer.append(outgoing);
  const target = next ? -bounds.height : bounds.height;
  const incoming = poster(
    preview.dataset.poster!,
    new DOMRect(0, -target, bounds.width, bounds.height),
  );
  revealShort(preview);
  if (preview.firstChild) incoming.append(preview.firstChild);
  layer.append(incoming);
  document.body.append(layer);
  const timing = {
    duration: Math.min(
      275,
      Math.max(
        95,
        (bounds.height - Math.abs(offset)) / Math.max(2.1, velocity),
      ),
    ),
    easing: "cubic-bezier(.2,.72,.26,1)",
    fill: "forwards" as const,
  };
  const frames = [
    { transform: "translateY(" + offset + "px)" },
    { transform: "translateY(" + target + "px)" },
  ];
  outgoing.animate(frames, timing);
  const animation = incoming.animate(frames, timing);
  animation.oncancel = () => layer.remove();
  animation.onfinish = () => {
    layer.remove();
    // If playback is still starting, leave the incoming frame under the
    // controls until the decoder has a picture. Never obscure a different clip.
    const stage = document.querySelector<HTMLElement>(".reel .stage");
    const player = stage?.querySelector("video");
    if (
      !stage ||
      !player ||
      player === video ||
      player.readyState >= 2 ||
      stage.dataset.clip !== preview.dataset.clip ||
      player.error
    )
      return;
    incoming.getAnimations().forEach((a) => a.cancel());
    incoming.className = "shortBridge";
    incoming.removeAttribute("style");
    incoming.style.backgroundImage = preview.style.backgroundImage;
    stage.insertBefore(incoming, stage.querySelector(".shortSurface"));
    const controller = new AbortController();
    const timer = setTimeout(clear, 6000);
    function clear() {
      clearTimeout(timer);
      controller.abort();
      incoming.remove();
    }
    for (const name of ["loadeddata", "playing", "error", "emptied"])
      player.addEventListener(name, clear, { signal: controller.signal });
  };
}
