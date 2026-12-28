import { Context } from "./library";
import { tr } from "./locale";
import { supportsMedia } from "./directMedia";
import {
  feedScroller,
  approach,
  likelyPreview,
  score,
  viewport,
  observeFeedSize,
} from "./feedScroll";
import { pairAudio } from "./directMedia";
import {
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Pause, Play, Volume2, VolumeX, Captions } from "lucide-react";
import { offer } from "./handoff";
import { clock } from "./chapters";
import { audioController } from "./audio";
import {
  canLoadAhead,
  connection,
  streamFor,
  discardPrepared,
  mediaDeadline,
  prepareSelection,
} from "./playback";
import { qualityOptions } from "./quality";
import { watchHistory } from "./watchHistory";
import type { Video, Page, Client } from "./browser";

// Only measure the active thumbnail while scrolling. Wait until scrolling has
// stopped before choosing a new one, excluding the sticky header and tab bar.
export function usePreviewTarget(
  enabled: boolean,
  page: Page | undefined,
  filter: string,
) {
  const {
    previewPrefs: { delay },
  } = useContext(Context);
  const [id, select] = useState<string>();
  useLayoutEffect(() => {
    if (!enabled || !page) {
      select(undefined);
      return;
    }
    const controller = new AbortController();
    const opts = { signal: controller.signal, passive: true };
    let lookup = 0,
      timer = 0,
      frame = 0;
    let active: HTMLElement | undefined;
    function stop() {
      clearTimeout(lookup);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      frame = 0;
      // Pause synchronously before iOS can suspend the page and React.
      active?.closest("article")?.querySelector("video")?.pause();
      active = undefined;
      select(undefined);
    }
    function allowed() {
      return (
        canLoadAhead() &&
        !document.querySelector("dialog[open],input[name=q]:focus")
      );
    }
    const direction = approach();
    let hovered: HTMLElement | undefined;
    function choose(prepareOnly = false) {
      if (!allowed()) return stop();
      const candidate =
        hovered?.isConnected && Number.isFinite(score(hovered, viewport()))
          ? hovered
          : likelyPreview(direction());
      if (prepareOnly) {
        if (candidate?.dataset.preview)
          prepareSelection(candidate.dataset.preview, true);
        return;
      }
      active = candidate;
      select(active?.dataset.preview);
    }
    function schedule() {
      direction();
      clearTimeout(lookup);
      clearTimeout(timer);
      if (!allowed()) return stop();
      if (!frame && active)
        frame = requestAnimationFrame(() => {
          frame = 0;
          if (
            active &&
            (!active.isConnected || !Number.isFinite(score(active, viewport())))
          ) {
            active = undefined;
            select(undefined);
          }
        });
      // Resolve the same card the preview will use, without starting media
      // until the scroll has settled. A tap can join this request.
      lookup = window.setTimeout(
        () => choose(true),
        Math.max(100, delay - 390),
      );
      timer = window.setTimeout(() => choose(), delay);
    }
    document.addEventListener(
      "pointerover",
      (e) => {
        if (e.pointerType !== "mouse" || innerWidth < 768) return;
        const tile =
          (e.target as Element).closest<HTMLElement>(
            "main .grid [data-preview]",
          ) ?? undefined;
        if (tile === hovered) return;
        hovered = tile;
        schedule();
      },
      opts,
    );
    const resize = new ResizeObserver(schedule);
    observeFeedSize(resize);
    // Card comments are opened locally, outside the top-level sheet state.
    const dialogs = new MutationObserver((records) => {
      if (
        records.some(
          (r) =>
            r.target instanceof HTMLDialogElement ||
            [...r.addedNodes, ...r.removedNodes].some(
              (n) => n instanceof HTMLDialogElement,
            ),
        )
      )
        schedule();
    });
    dialogs.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    feedScroller().addEventListener("scroll", schedule, opts);
    window.addEventListener("resize", schedule, opts);
    window.addEventListener("pagehide", stop, opts);
    window.addEventListener("pageshow", schedule, opts);
    window.addEventListener("offline", stop, opts);
    window.addEventListener("online", schedule, opts);
    connection?.addEventListener("change", schedule, opts);
    window.addEventListener("itube-power", schedule, opts);
    document.addEventListener("visibilitychange", schedule, opts);
    const search = document.querySelector("input[name=q]");
    search?.addEventListener("focus", stop, opts);
    search?.addEventListener("blur", schedule, opts);
    schedule();
    return () => {
      clearTimeout(lookup);
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      controller.abort();
      resize.disconnect();
      dialogs.disconnect();
    };
  }, [enabled, page, filter, delay]);
  return enabled ? id : undefined;
}

// Streams remain anonymous. Only a separate, opted-in tracker uses the account.
function trackPreview(
  user: Client,
  id: string,
  video: HTMLVideoElement,
  signal: AbortSignal,
) {
  let last = video.currentTime,
    watched = 0,
    sent = 0,
    busy = false,
    playing = false;
  const tracker = watchHistory(user, id);
  video.addEventListener(
    "playing",
    () => {
      playing = true;
      last = video.currentTime;
    },
    { signal },
  );
  for (const event of ["pause", "waiting", "seeking"])
    video.addEventListener(
      event,
      () => {
        playing = false;
      },
      { signal },
    );
  video.addEventListener(
    "timeupdate",
    async () => {
      const t = video.currentTime,
        dt = t - last;
      last = t;
      if (
        !playing ||
        document.hidden ||
        video.paused ||
        video.seeking ||
        dt <= 0 ||
        dt > 2
      )
        return;
      watched += dt;
      if (busy || watched < 10 || (sent && watched - sent < 30)) return;
      busy = true;
      sent = watched;
      try {
        await tracker(t, () => !signal.aborted && !document.hidden);
      } finally {
        busy = false;
      }
    },
    { signal },
  );
}
export function FeedPlayback({
  item,
  historyUser,
  progress,
  media,
}: {
  item: Video;
  historyUser?: Client;
  progress: number;
  media: RefObject<HTMLVideoElement | null>;
}) {
  const { previewPrefs: prefs } = useContext(Context);
  const [blocked, block] = useState(false);
  const [ready, reveal] = useState(false);
  const [failed, fail] = useState(false);
  const [muted, mute] = useState(true);
  const [paused, pause] = useState(false);
  const [track, caption] = useState<TextTrack>();
  const [cc, showCC] = useState(prefs.captions);
  const captions = useRef(prefs.captions);
  const [duration, setLength] = useState(0);
  const [time, tick] = useState(0);
  const start = useRef(progress);
  useLayoutEffect(() => {
    if (failed) return;
    const video = media.current!;
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    const controller = new AbortController();
    const { signal } = controller;
    if (historyUser) trackPreview(historyUser, item.id, video, signal);
    let hls: import("hls.js").default | undefined;
    let release: (() => void) | undefined;
    let timer = 0;
    const fallback = () => {
      if (!signal.aborted) fail(true);
    };
    function clearGuard() {
      clearTimeout(timer);
      timer = 0;
    }
    function guard() {
      if (timer) return;
      timer = window.setTimeout(fallback, 10000);
    }
    video.addEventListener("play", guard, { signal });
    function tracks() {
      const available = Array.from(video.textTracks).filter(
        (t) => t.kind === "captions" || t.kind === "subtitles",
      );
      const device = navigator.language.toLowerCase().split("-")[0];
      const byLanguage = (lang: string) =>
        available.find((t) => t.language?.toLowerCase().split("-")[0] === lang);
      const selected =
        byLanguage(prefs.language === "auto" ? device : prefs.language) ??
        byLanguage(device) ??
        available[0];
      for (const t of available)
        t.mode = t === selected && captions.current ? "showing" : "disabled";
      caption(selected);
    }
    for (const name of ["addtrack", "removetrack"])
      video.textTracks.addEventListener(name, tracks, { signal });
    const setDuration = () => {
      if (video.duration > 0 && Number.isFinite(video.duration))
        setLength(video.duration);
    };
    video.addEventListener("durationchange", setDuration, { signal });
    video.addEventListener(
      "loadedmetadata",
      () => {
        tracks();
        setDuration();
        if (Number.isFinite(video.duration)) {
          const t = (start.current * video.duration) / 100;
          if (t >= 10 && t < video.duration - 10) video.currentTime = t;
        }
      },
      { signal },
    );
    let played = 0,
      previous = video.currentTime,
      capped = false,
      started = false;
    video.addEventListener(
      "seeked",
      () => {
        previous = video.currentTime;
      },
      { signal },
    );
    video.addEventListener(
      "timeupdate",
      () => {
        const delta = video.currentTime - previous;
        previous = video.currentTime;
        if (
          !started ||
          video.paused ||
          video.seeking ||
          document.hidden ||
          delta <= 0
        )
          return;
        clearGuard();
        if (capped || !prefs.limit || delta > 2) return;
        played += delta;
        if (played >= prefs.limit) {
          capped = true;
          video.pause();
          pause(true);
        }
      },
      { signal },
    );
    video.addEventListener(
      "playing",
      () => {
        previous = video.currentTime;
        started = true;
        block(false);
        clearGuard();
        tracks();
        reveal(true);
        pause(false);
      },
      { signal },
    );
    video.addEventListener(
      "pause",
      () => {
        if (started) clearGuard();
        pause(true);
      },
      { signal },
    );
    video.addEventListener(
      "waiting",
      () => {
        if (!video.paused) guard();
      },
      { signal },
    );
    const rejected = () => {
      if (signal.aborted) return;
      discardPrepared(item.id);
      fallback();
    };
    video.addEventListener("error", rejected, { signal });
    video.addEventListener("ended", fallback, { signal });
    guard();
    async function load() {
      const stream = await streamFor(item.id);
      const { url, language } = stream;
      if (signal.aborted || !canLoadAhead()) return fallback();
      const audio = audioController({ current: null }, () => {}, language);
      if (stream.file) {
        video.src = url;
        if (!stream.file.selected.combined) {
          const track = stream.file.tracks[0];
          const attach = () => {
            if (!video.muted) {
              video.removeEventListener("volumechange", attach);
              pairAudio(video, track.url, signal, rejected);
            }
          };
          video.addEventListener("volumechange", attach, { signal });
          attach();
        }
      } else if (supportsMedia(video)) {
        audio.native(video, signal);
        video.src = url;
      } else {
        const { default: Hls } = await import("hls.js");
        if (signal.aborted) return;
        if (!Hls.isSupported()) return fallback();
        hls = new Hls({
          maxBufferLength: 6,
          maxMaxBufferLength: 12,
          backBufferLength: 2,
          capLevelToPlayerSize: true,
        });
        const saveData = () => {
          if (hls) qualityOptions(hls).select("save");
        };
        const tracksReady = () => {
          if (hls) audio.hls(hls);
        };
        const error = (_: unknown, data: { fatal: boolean }) => {
          if (data.fatal) rejected();
        };
        hls.on(Hls.Events.MANIFEST_PARSED, saveData);
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, tracksReady);
        hls.on(Hls.Events.ERROR, error);
        signal.addEventListener(
          "abort",
          () => {
            hls?.off(Hls.Events.MANIFEST_PARSED, saveData);
            hls?.off(Hls.Events.AUDIO_TRACKS_UPDATED, tracksReady);
            hls?.off(Hls.Events.ERROR, error);
          },
          { once: true },
        );
        hls.attachMedia(video);
        hls.loadSource(url);
      }
      // Tapping during initial buffering must transfer the in-flight loader too.
      release = offer(item.id, {
        video,
        hls,
        stream,
        deadline: mediaDeadline(stream),
        kind: "preview",
      });
      try {
        await video.play();
      } catch (error) {
        if (signal.aborted) return;
        if ((error as Error)?.name === "NotAllowedError") {
          clearGuard();
          block(true);
        } else fallback();
      }
    }
    void load().catch(fallback);
    return () => {
      controller.abort();
      clearTimeout(timer);
      if (release) {
        queueMicrotask(release);
        return;
      }
      video.pause();
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [item.id, failed, media, historyUser, prefs]);
  if (failed) return null;
  function toggleSound() {
    const video = media.current!;
    video.muted = !video.muted;
    mute(video.muted);
    if (!video.muted && video.paused)
      void video.play().catch(() => {
        video.muted = true;
        mute(true);
        pause(true);
      });
  }
  return (
    <div
      className={
        "feedPlayback" + (ready ? " ready" : blocked ? " blocked" : "")
      }
    >
      {blocked && !ready && (
        <button
          className="startPreview"
          onClick={() => {
            const video = media.current!;
            void video.play().catch(() => {
              if (media.current === video) fail(true);
            });
          }}
        >
          <Play size={16} />
          {tr("Play preview")}
        </button>
      )}
      <video
        ref={media}
        muted={muted}
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        aria-hidden="true"
        onTimeUpdate={(e) => tick(e.currentTarget.currentTime)}
      />
      {ready && (
        <>
          <div className="previewButtons">
            <button
              aria-label={paused ? tr("Resume preview") : tr("Pause preview")}
              onClick={() => {
                const v = media.current!;
                if (v.paused) void v.play().catch(() => fail(true));
                else v.pause();
              }}
            >
              {paused ? <Play /> : <Pause />}
            </button>
            {track && (
              <button
                aria-label={tr("Preview captions")}
                aria-pressed={cc}
                onClick={() => {
                  captions.current = !cc;
                  track.mode = cc ? "disabled" : "showing";
                  showCC(!cc);
                }}
              >
                <Captions />
              </button>
            )}
            <button
              aria-label={muted ? tr("Unmute preview") : tr("Mute preview")}
              onClick={toggleSound}
            >
              {muted ? <VolumeX /> : <Volume2 />}
            </button>
          </div>
          {duration > 0 && (
            <>
              <span className="previewTime">
                {clock(time)} / {clock(duration)}
              </span>
              <span className="previewRail" aria-hidden>
                <span style={{ width: (time / duration) * 100 + "%" }} />
                <i
                  style={{
                    left:
                      "clamp(5px," + (time / duration) * 100 + "%,100% - 5px)",
                  }}
                />
              </span>
              <input
                aria-label={tr("Seek preview")}
                aria-valuetext={clock(time)}
                type="range"
                min={0}
                max={duration}
                step="any"
                value={time}
                onChange={(e) => {
                  const t = e.target.valueAsNumber;
                  media.current!.currentTime = t;
                  tick(t);
                }}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
