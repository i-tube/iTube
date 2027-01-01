import { resolveStream, type Prepared } from "./preparedStream";
import { supportsMedia } from "./directMedia";
import {
  feedScroller,
  observeFeedSize,
  approach,
  likelyPreview,
} from "./feedScroll";
import { profileKey } from "./profileStorage";
import { networkProfile, qualityOptions, qualityPreference } from "./quality";
import { hasOffer, offer, type WarmVideo } from "./handoff";
import { thumbnails } from "./thumbnails";
import { useEffect, useRef, useState, type RefObject } from "react";
import { connect, direct } from "./browser";

type SafariVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};
type MediaRef = RefObject<HTMLMediaElement | null>;
export function usePip(
  ref: RefObject<HTMLVideoElement | null>,
  retry: number,
  unavailable: () => void,
) {
  const [supported, set] = useState(false),
    [active, change] = useState(false);
  const timer = useRef(0);
  const attempt = useRef(0);
  useEffect(() => {
    const v = ref.current! as SafariVideo;
    const controller = new AbortController();
    function check() {
      const mode = "picture-in-picture";
      try {
        const capable = v.webkitSupportsPresentationMode?.(mode);
        set(
          capable !== false &&
            !!(
              (capable && v.webkitSetPresentationMode) ||
              (document.pictureInPictureEnabled && v.requestPictureInPicture)
            ),
        );
        const on =
          document.pictureInPictureElement === v ||
          v.webkitPresentationMode === mode;
        change(on);
        if (on) clearTimeout(timer.current);
      } catch {
        set(false);
      }
    }
    for (const name of [
      "loadedmetadata",
      "playing",
      "webkitpresentationmodechanged",
      "enterpictureinpicture",
      "leavepictureinpicture",
    ])
      v.addEventListener(name, check, { signal: controller.signal });
    window.addEventListener("pageshow", check, { signal: controller.signal });
    document.addEventListener("visibilitychange", check, {
      signal: controller.signal,
    });
    check();
    return () => {
      attempt.current++;
      controller.abort();
      clearTimeout(timer.current);
    };
  }, [ref, retry]);
  async function toggle() {
    const v = ref.current as SafariVideo;
    const token = ++attempt.current;
    clearTimeout(timer.current);
    const fallback = () => {
      if (token !== attempt.current) return;
      attempt.current++;
      clearTimeout(timer.current);
      unavailable();
    };
    try {
      if (document.pictureInPictureElement === v)
        return await document.exitPictureInPicture();
      if (!active)
        timer.current = window.setTimeout(() => {
          if (
            document.pictureInPictureElement !== v &&
            v.webkitPresentationMode !== "picture-in-picture"
          )
            fallback();
        }, 1600);
      if (
        v.webkitSetPresentationMode &&
        v.webkitSupportsPresentationMode?.("picture-in-picture")
      )
        v.webkitSetPresentationMode(active ? "inline" : "picture-in-picture");
      else await v.requestPictureInPicture();
    } catch {
      fallback();
    }
  }
  return { supported, active, toggle };
}

export function useRemote(
  media: MediaRef,
  remote: RefObject<{ play(): void; pause(): void } | null>,
  next?: () => void,
  previous?: () => void,
  enterPip?: () => void,
) {
  const back = useRef(previous);
  back.current = previous;
  const pip = useRef(enterPip);
  pip.current = enterPip;
  const hasPrevious = !!previous,
    hasPip = !!enterPip;
  const advance = useRef(next);
  advance.current = next;
  const hasNext = !!next;
  useEffect(() => {
    const el = media.current!;
    const session = navigator.mediaSession;
    if (!session?.setActionHandler) return;
    const controller = new AbortController();
    const handlers: MediaSessionAction[] = [];
    function bind(key: MediaSessionAction, action: MediaSessionActionHandler) {
      try {
        session.setActionHandler(key, action);
        handlers.push(key);
      } catch {
        /* Partial Media Session implementation. */
      }
    }
    function seek(t: number) {
      if (Number.isFinite(el.duration))
        el.currentTime = Math.max(0, Math.min(el.duration, t));
    }
    bind("play", () => remote.current?.play());
    bind("pause", () => remote.current?.pause());
    bind("seekto", (e) => seek(e.seekTime ?? el.currentTime));
    bind("seekforward", (e) =>
      seek(
        el.currentTime +
          (e.seekOffset ?? (el instanceof HTMLAudioElement ? 30 : 10)),
      ),
    );
    bind("seekbackward", (e) =>
      seek(
        el.currentTime -
          (e.seekOffset ?? (el instanceof HTMLAudioElement ? 15 : 10)),
      ),
    );
    if (hasNext) bind("nexttrack", () => advance.current?.());
    if (hasPrevious) bind("previoustrack", () => back.current?.());
    if (hasPip)
      bind("enterpictureinpicture" as MediaSessionAction, () =>
        pip.current?.(),
      );
    function sync() {
      try {
        session.playbackState = el.paused ? "paused" : "playing";
        if (Number.isFinite(el.duration) && el.duration > 0)
          session.setPositionState?.({
            duration: el.duration,
            position: Math.min(el.duration, el.currentTime),
            playbackRate: el.playbackRate,
          });
      } catch {
        /* Live streams and older WebKit versions can lack position state. */
      }
    }
    for (const event of [
      "playing",
      "pause",
      "seeked",
      "ratechange",
      "durationchange",
      "loadedmetadata",
      "ended",
      "webkitpresentationmodechanged",
      "leavepictureinpicture",
    ])
      el.addEventListener(event, sync, { signal: controller.signal });
    document.addEventListener("visibilitychange", sync, {
      signal: controller.signal,
    });
    window.addEventListener("pageshow", sync, { signal: controller.signal });
    sync();
    return () => {
      controller.abort();
      for (const name of handlers) {
        try {
          session.setActionHandler(name, null);
        } catch {}
      }
      try {
        session.playbackState = "none";
        session.setPositionState?.();
      } catch {}
    };
  }, [media, remote, hasNext, hasPrevious, hasPip]);
}

type Link = EventTarget & {
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  effectiveType?: string;
};
export const connection = (navigator as Navigator & { connection?: Link })
  .connection;
type Battery = EventTarget & { charging: boolean; level: number };
let battery: Battery | undefined;
const power = navigator as Navigator & { getBattery?: () => Promise<Battery> };
power
  .getBattery?.()
  .then((b) => {
    battery = b;
    const changed = () => window.dispatchEvent(new Event("itube-power"));
    b.addEventListener("levelchange", changed);
    b.addEventListener("chargingchange", changed);
    changed();
  })
  .catch(() => {});
function lowPower() {
  return battery && !battery.charging && battery.level <= 0.2;
}
export function limitedPreload() {
  const limit = localStorage.getItem(profileKey("lookupOnly"));
  return limit === null
    ? navigator.vendor === "Apple Computer, Inc."
    : limit === "true";
}
type Stream = Awaited<ReturnType<typeof direct>> & { apiMs: number };
type Entry = Prepared<Stream>;
const prepared = new Map<string, Entry>();
export function canLoadAhead() {
  return (
    localStorage.getItem(profileKey("economy")) !== "true" &&
    !lowPower() &&
    !document.hidden &&
    navigator.onLine !== false &&
    !connection?.saveData &&
    !["slow-2g", "2g"].includes(connection?.effectiveType || "")
  );
}
export function canPrepare() {
  return (
    canLoadAhead() && localStorage.getItem(profileKey("prepare")) !== "false"
  );
}
// Keep the anonymous playback client separate from the signed-in feed.
// Share even an in-flight bootstrap, but rotate it on expiry or failure.
let guest: { client: ReturnType<typeof connect>; expires: number } | undefined;
function playbackClient(fresh: boolean) {
  if (!fresh && guest && guest.expires > Date.now()) return guest.client;
  const client = connect();
  guest = { client, expires: Date.now() + 90000 };
  return client;
}
// Do not hand a failed preview or a rejected track back to the full player.
export function discardPrepared(id: string) {
  prepared.delete(id);
}
export function clearPrepared() {
  guest = undefined;
  prepared.clear();
  nextFeedRequest = 0;
}
window.addEventListener("pagehide", clearPrepared);
window.addEventListener("offline", clearPrepared);
window.addEventListener("online", clearPrepared);
connection?.addEventListener("change", clearPrepared);
function cached(id: string) {
  const entry = prepared.get(id);
  if (entry && entry.expires > Date.now()) return entry;
  prepared.delete(id);
}
export function streamDeadline(url: string) {
  const expiry = Number(
    new URL(url).searchParams.get("expire") ||
      url.match(/\/expire\/(\d+)/)?.[1],
  );
  return expiry > 0 ? expiry * 1000 - 30000 : Infinity;
}
// Include the separate audio URL when the picture and sound are paired.
export function mediaDeadline(
  stream: Awaited<ReturnType<typeof direct>>,
  listening = false,
) {
  if (listening) return stream.audioURL ? streamDeadline(stream.audioURL) : 0;
  const audio =
    stream.file && !stream.file.selected.combined
      ? stream.file.tracks[0]?.url
      : undefined;
  return Math.min(
    streamDeadline(stream.url),
    audio ? streamDeadline(audio) : Infinity,
  );
}
function request(id: string, fresh = false, excluded?: ReadonlySet<string>) {
  const start = performance.now();
  const client = playbackClient(fresh);
  const stream = client
    .then((yt) => direct(yt, id, excluded))
    .then((data) => ({
      ...data,
      apiMs: Math.round(performance.now() - start),
    }));
  const entry = { expires: Date.now() + 90000, stream };
  // A fallback must never displace the default choice for another play.
  if (excluded?.size) return entry;
  for (const [key, row] of prepared)
    if (row.expires <= Date.now()) prepared.delete(key);
  if (prepared.size >= 5) prepared.delete(prepared.keys().next().value!);
  prepared.set(id, entry);
  void stream
    .then((data) => {
      entry.expires = Math.min(entry.expires, mediaDeadline(data));
    })
    .catch(() => {
      if (guest?.client === client) guest = undefined;
      if (prepared.get(id) === entry) prepared.delete(id);
    });
  return entry;
}
export async function streamFor(
  id: string,
  fresh = false,
  excluded?: ReadonlySet<string>,
) {
  return resolveStream(
    () => (fresh || excluded?.size ? undefined : cached(id)),
    () => request(id, fresh, excluded),
  );
}
let nextFeedRequest = 0;
function connectCDN(url: string) {
  if (!allowMedia()) return;
  const origin = new URL(url);
  if (
    origin.protocol !== "https:" ||
    !origin.hostname.endsWith(".googlevideo.com")
  )
    return;
  const prior = Array.from(
    document.querySelectorAll<HTMLLinkElement>("link[data-itube-cdn]"),
  );
  if (prior.some((h) => h.href === origin.origin + "/")) return;
  if (prior.length >= 2) prior[0].remove();
  const hint = document.createElement("link");
  hint.rel = "preconnect";
  hint.href = origin.origin;
  hint.dataset.itubeCdn = "";
  document.head.append(hint);
  setTimeout(() => hint.remove(), 15000);
}
export function prepareSelection(id: string, settled = false) {
  if (!canPrepare() || hasOffer(id) || cached(id) || !/^[-\w]{11}$/.test(id))
    return;
  if (
    settled &&
    (constrained() ||
      Date.now() < nextFeedRequest ||
      connection?.effectiveType === "3g" ||
      qualityPreference() === "save")
  )
    return;
  nextFeedRequest = Date.now() + 6000;
  void request(id)
    .stream.then(({ url, file }) => {
      connectCDN(url);
      const audio = file && !file.selected.combined && file.tracks[0]?.url;
      if (audio) connectCDN(audio);
    })
    .catch(() => {});
}
// A detached element never starts playback or contributes to watch history.
function prepareAdjacent(id: string, regular = false, idleFeed = false) {
  let active = true;
  let release: (() => void) | undefined;
  function dispose() {
    active = false;
    release?.();
  }
  if (hasOffer(id)) return dispose;
  void streamFor(id)
    .then(async (stream) => {
      const deadline = Math.min(
        mediaDeadline(stream),
        cached(id)?.expires ?? Date.now(),
      );
      const valid = () => active && allowMedia() && deadline > Date.now();
      if (!valid() || hasOffer(id)) return;
      if (stream.file) {
        connectCDN(stream.url);
        const { selected, tracks } = stream.file;
        if (!selected.combined && tracks[0]) connectCDN(tracks[0].url);
        // Only one settled feed candidate, never an unbounded file or a
        // competing download alongside the playing video.
        if (
          !idleFeed ||
          !(
            selected.bytes &&
            selected.bytes > 0 &&
            selected.bytes <= 2 * 1024 * 1024
          )
        )
          return;
      }
      const el = document.createElement("video");
      el.muted = true;
      el.playsInline = true;
      el.preload = "auto";
      const slot: WarmVideo = {
        video: el,
        stream,
        deadline,
        kind: regular ? "preview" : "short",
      };
      const reject = () => {
        if (slot.claimed || !active) return;
        // Ignore an error from an older slot after another lookup won.
        const entry = cached(id);
        if (entry)
          void entry.stream.then(
            (latest) => {
              if (latest.url === stream.url && prepared.get(id) === entry)
                discardPrepared(id);
            },
            () => {},
          );
        dispose();
      };
      el.addEventListener("error", reject, { once: true });
      slot.onTake = () => el.removeEventListener("error", reject);
      if (stream.file || supportsMedia(el)) {
        el.src = stream.url;
        // Safari decides whether to fetch frames for a detached video.
        el.addEventListener(
          "loadeddata",
          () => {
            if (!slot.claimed) el.preload = "metadata";
          },
          { once: true },
        );
      } else {
        if (regular) {
          connectCDN(stream.url);
          return;
        }
        const { default: Hls } = await import("hls.js");
        if (!valid() || hasOffer(id) || !Hls.isSupported()) return;
        const hls = (slot.hls = new Hls({
          maxBufferLength: 3,
          maxMaxBufferLength: 6,
          backBufferLength: 0,
        }));
        const fail = (_: unknown, data: { fatal: boolean }) => {
          if (data.fatal && !slot.claimed && valid()) {
            reject();
          }
        };
        hls.on(Hls.Events.ERROR, fail);
        slot.onTake = () => {
          el.removeEventListener("error", reject);
          hls.off(Hls.Events.ERROR, fail);
        };
        hls.once(Hls.Events.MANIFEST_PARSED, () => {
          if (!slot.claimed && qualityPreference() === "save")
            qualityOptions(hls).select("save");
        });
        hls.attachMedia(el);
        hls.loadSource(stream.url);
      }
      release = offer(id, slot);
      if (!active) release();
    })
    .catch(() => {});
  return dispose;
}

// Pick a single tile after scrolling settles. Leave regular videos to the
// inline preview selector when previews are enabled.
export function useFeedPreparation(enabled: boolean, inline: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    const direction = approach();
    let selected: HTMLElement | undefined;
    let release: (() => void) | undefined;
    function stop() {
      clearTimeout(timer);
      release?.();
      selected = undefined;
      release = undefined;
    }
    function schedule() {
      direction();
      clearTimeout(timer);
      if (!canPrepare()) return stop();
      timer = window.setTimeout(
        () => {
          if (
            !canPrepare() ||
            document.querySelector("dialog[open], input[name=q]:focus")
          )
            return stop();
          const target = document.elementFromPoint(
            innerWidth / 4,
            innerHeight * 0.45,
          );
          const tile = target?.closest<HTMLElement>("[data-short-id]");
          const likely =
            !tile && !inline ? likelyPreview(direction()) : undefined;
          if (
            selected &&
            (tile === selected || likely === selected) &&
            !document.querySelector(".feedPlayback")
          )
            return;
          stop();
          if (
            tile?.dataset.shortId &&
            !document.querySelector(".feedPlayback")
          ) {
            selected = tile;
            release = prepareAdjacent(tile.dataset.shortId);
          } else if (!inline) {
            const id = likely?.dataset.preview;
            if (!id) return;
            if (allowMedia() && (cached(id) || Date.now() >= nextFeedRequest)) {
              selected = likely;
              nextFeedRequest = Date.now() + 6000;
              release = prepareAdjacent(id, true, true);
            } else prepareSelection(id, true);
          }
        },
        inline ? 650 : allowMedia() ? 200 : 350,
      );
    }
    const resize = new ResizeObserver(schedule);
    observeFeedSize(resize);
    const controller = new AbortController();
    const options = { signal: controller.signal, passive: true };
    schedule();
    feedScroller().addEventListener("scroll", schedule, options);
    window.addEventListener("itube-power", schedule, options);
    window.addEventListener("pagehide", stop, options);
    window.addEventListener("pageshow", schedule, options);
    window.addEventListener("offline", stop, options);
    window.addEventListener("online", schedule, options);
    connection?.addEventListener(
      "change",
      () => {
        stop();
        schedule();
      },
      options,
    );
    document.addEventListener("visibilitychange", schedule, options);
    return () => {
      stop();
      resize.disconnect();
      controller.abort();
    };
  }, [enabled, inline]);
}
// Do not compete with foreground playback on a congested link.
let reducedUntil = 0;
function constrained() {
  return (
    (connection?.downlink ?? Infinity) < 1.5 ||
    (connection?.rtt ?? 0) > 600 ||
    Date.now() < reducedUntil
  );
}
function allowMedia(metadataOnly = false) {
  return (
    canPrepare() &&
    !limitedPreload() &&
    (metadataOnly || !constrained()) &&
    networkProfile() !== "Cellular" &&
    connection?.effectiveType !== "3g" &&
    qualityPreference() !== "save"
  );
}
// Resolve the next stream early. Only a healthy playing native stream may warm a decoder.
export function useNextLookup(media: MediaRef, id?: string, startup = 0) {
  useEffect(() => {
    const el = media.current;
    if (!el || !id) return;
    let attempted = false;
    let dispose: (() => void) | undefined;
    function clear() {
      attempted = false;
      dispose?.();
      dispose = undefined;
    }
    function check() {
      if (
        !el ||
        el.paused ||
        el.seeking ||
        !allowMedia(true) ||
        !Number.isFinite(el.duration) ||
        el.duration <= 0 ||
        (el.readyState > 0 && el.readyState < 3) ||
        (el.duration - el.currentTime) / Math.max(0.25, el.playbackRate || 1) >
          Math.min(35, 20 + startup / 500) ||
        el.currentTime < el.duration * 0.7
      )
        return;
      const left =
        (el.duration - el.currentTime) / Math.max(0.25, el.playbackRate || 1);
      if (
        !dispose &&
        left < Math.min(9, 5 + startup / 1000) &&
        allowMedia() &&
        el instanceof HTMLVideoElement &&
        el.readyState >= 3 &&
        supportsMedia(el)
      )
        dispose = prepareAdjacent(id!, true);
      else if (!dispose && !attempted) {
        attempted = true;
        prepareSelection(id!);
      }
    }
    el.addEventListener("timeupdate", check);
    check();
    const abort = new AbortController();
    const opts = { signal: abort.signal };
    document.addEventListener("visibilitychange", clear, opts);
    window.addEventListener("offline", clear, opts);
    connection?.addEventListener("change", clear, opts);
    el.addEventListener("seeking", clear, opts);
    el.addEventListener(
      "waiting",
      () => {
        if (el.currentTime > 0) reducedUntil = Date.now() + 15000;
        clear();
      },
      opts,
    );
    return () => {
      abort.abort();
      clear();
      el.removeEventListener("timeupdate", check);
    };
  }, [media, id, startup]);
}
// Record committed steps only. A feed tap or a long pause resets momentum.
let stepAt = -Infinity,
  rapid = 0;
export function clipLookahead(hasToken: boolean) {
  if (!allowMedia()) return hasToken ? 2 : 1;
  // Only sequence metadata is fetched deeper in a fast forward run.
  return performance.now() - stepAt < 1200 && rapid > 0 ? 4 : hasToken ? 3 : 2;
}
export function shortStep(direction: number) {
  const now = performance.now();
  rapid = direction && (now - stepAt < 850 || direction < 0) ? direction : 0;
  stepAt = direction ? now : -Infinity;
}
export function usePreload(
  video: RefObject<HTMLVideoElement | null>,
  next?: string,
  previous?: string,
) {
  useEffect(() => {
    if (!next && !previous) return;
    const current = video.current!;
    let timer = 0,
      backTimer = 0;
    const releases = new Map<string, () => void>();
    let scheduled = false;
    function stop() {
      scheduled = false;
      clearTimeout(timer);
      clearTimeout(backTimer);
      for (const dispose of releases.values()) dispose();
      releases.clear();
    }
    function warm(id: string) {
      if (!canPrepare() || current.paused || releases.has(id)) return;
      if (constrained()) {
        prepareSelection(id);
        return;
      }
      const image = new Image();
      image.src = thumbnails(id, true)[0];
      releases.set(id, prepareAdjacent(id));
    }
    function schedule() {
      stop();
      if (!canPrepare() || current.paused) return;
      scheduled = true;
      // Give the forward swipe first access to the connection. During a
      // run of quick flicks, don't fetch the back buffer on every clip.
      const fast = performance.now() - stepAt < 1200 ? rapid : 0;
      const reverse = fast < 0 && !!previous;
      const ahead = reverse ? previous : next,
        behind = reverse ? next : previous;
      if (ahead)
        timer = window.setTimeout(
          () => warm(ahead),
          fast ? (limitedPreload() ? 220 : 100) : limitedPreload() ? 120 : 40,
        );
      if (behind && behind !== ahead && allowMedia() && !lowPower())
        backTimer = window.setTimeout(
          () => warm(behind),
          fast ? 2000 : ahead ? 1000 : 160,
        );
    }
    const controller = new AbortController();
    const options = { signal: controller.signal };
    current.addEventListener(
      "playing",
      () => {
        if (!scheduled) schedule();
      },
      options,
    );
    current.addEventListener("pause", stop, options);
    current.addEventListener("seeking", stop, options);
    current.addEventListener(
      "seeked",
      () => {
        if (!scheduled) schedule();
      },
      options,
    );
    current.addEventListener(
      "waiting",
      () => {
        if (current.currentTime > 0) reducedUntil = Date.now() + 15000;
        stop();
      },
      options,
    );
    window.addEventListener("itube-power", schedule, options);
    window.addEventListener("pagehide", stop, options);
    window.addEventListener("pageshow", schedule, options);
    document.addEventListener("visibilitychange", schedule, options);
    window.addEventListener("offline", stop, options);
    window.addEventListener("online", schedule, options);
    connection?.addEventListener("change", schedule, options);
    schedule();
    return () => {
      controller.abort();
      stop();
    };
  }, [video, next, previous]);
}

// Let the shell paint before asking WebKit about native HLS. No source,
// playback, network request or AudioContext is needed for this query.
let probed = false;
export function warmFormats() {
  if (
    probed ||
    !/AppleWebKit/.test(navigator.userAgent) ||
    /Chrome|Chromium/.test(navigator.userAgent)
  )
    return;
  let idle: number | undefined;
  const probe = () => {
    if (!canPrepare() || probed) return;
    probed = true;
    controller.abort();
    const probe = document.createElement("video");
    if (!supportsMedia(probe)) supportsMedia(probe, 'video/webm; codecs="vp9"');
  };
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    if (idle !== undefined) cancelIdleCallback(idle);
    idle = undefined;
  };
  // The probe is synchronous. Keep it away from scrolling and taps.
  const schedule = () => {
    stop();
    if (probed || document.hidden) return;
    timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function")
        idle = requestIdleCallback(probe);
      else probe();
    }, 350);
  };
  const controller = new AbortController();
  for (const name of ["scroll", "pointerdown", "visibilitychange"])
    document.addEventListener(name, schedule, {
      capture: true,
      passive: true,
      signal: controller.signal,
    });
  schedule();
  return () => {
    stop();
    controller.abort();
  };
}
