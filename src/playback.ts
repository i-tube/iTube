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
  notify: (message: string) => void,
) {
  const [supported, set] = useState(false),
    [active, change] = useState(false);
  const timer = useRef(0);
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
    check();
    return () => {
      controller.abort();
      clearTimeout(timer.current);
    };
  }, [ref, retry]);
  async function toggle() {
    const v = ref.current as SafariVideo;
    const fallback = () => {
      clearTimeout(timer.current);
      notify("Picture in Picture unavailable. Try opening iTube in Safari.");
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

export function useRemote(media: MediaRef, next: (() => void) | undefined) {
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
    bind("play", () => void el.play().catch(() => {}));
    bind("pause", () => el.pause());
    bind("seekto", (e) => seek(e.seekTime ?? el.currentTime));
    bind("seekforward", (e) => seek(el.currentTime + (e.seekOffset ?? 10)));
    bind("seekbackward", (e) => seek(el.currentTime - (e.seekOffset ?? 10)));
    if (hasNext) bind("nexttrack", () => advance.current?.());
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
    ])
      el.addEventListener(event, sync, { signal: controller.signal });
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
  }, [media, hasNext]);
}

type Stream = Awaited<ReturnType<typeof direct>>;
let pending:
  { id: string; expires: number; stream: Promise<Stream> } | undefined;
const resolve = (id: string) => connect().then((yt) => direct(yt, id));
export function streamFor(id: string, fresh = false) {
  if (fresh) return resolve(id);
  const prepared = pending;
  pending = undefined;
  return prepared?.id === id && prepared.expires > Date.now()
    ? prepared.stream.catch(() => resolve(id))
    : resolve(id);
}
export function usePreload(
  video: RefObject<HTMLVideoElement | null>,
  id?: string,
) {
  useEffect(() => {
    if (
      !id ||
      (navigator as Navigator & { connection?: { saveData?: boolean } })
        .connection?.saveData
    )
      return;
    const current = video.current!;
    let warm: HTMLVideoElement | undefined,
      disposed = false,
      timer = 0;
    function start() {
      if (disposed || current.paused || document.hidden || warm) return;
      const image = new Image();
      image.src = thumbnails(id!, true)[0];
      const stream = resolve(id!);
      pending = { id: id!, stream, expires: Date.now() + 90000 };
      void stream
        .then(({ url }) => {
          if (
            disposed ||
            document.hidden ||
            current.paused ||
            !current.canPlayType("application/vnd.apple.mpegurl")
          )
            return;
          warm = document.createElement("video");
          warm.muted = true;
          warm.playsInline = true;
          warm.preload = "metadata";
          warm.src = url;
        })
        .catch(() => {
          if (pending?.stream === stream) pending = undefined;
        });
    }
    function schedule() {
      clearTimeout(timer);
      if (
        !document.hidden &&
        !current.paused &&
        !(pending && pending.id === id && pending.expires > Date.now())
      )
        timer = window.setTimeout(start, 350);
    }
    function stop() {
      if (warm) {
        warm.removeAttribute("src");
        warm.load();
        warm = undefined;
      }
    }
    function visibility() {
      if (document.hidden) stop();
      schedule();
    }
    current.addEventListener("playing", schedule);
    document.addEventListener("visibilitychange", visibility);
    schedule();
    return () => {
      disposed = true;
      clearTimeout(timer);
      stop();
      current.removeEventListener("playing", schedule);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [video, id]);
}
