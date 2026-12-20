import { usePip, useRemote, usePreload, streamFor } from "./playback";
import {
  PictureInPicture2,
  Headphones,
  Video as VideoIcon,
  ListVideo,
} from "lucide-react";
import { useProfile } from "./account";
import { Discussion } from "./Discussion";
import { audioController, type AudioMenu } from "./audio";
import { fullscreen, useGestures } from "./gestures";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ChevronLeft,
  Heart,
  MessageSquareText,
  Search,
  Settings,
  Airplay,
  Captions,
  SkipBack,
  SkipForward,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Ellipsis,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  Pause,
  Play,
  RotateCw,
  Share2,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import { watch, type Details, type Video } from "./browser";
import {
  Avatar,
  Card,
  Context,
  read,
  Sheet,
  store,
  thumbnail,
  SkipPreferences,
  Thumbnail,
  type Position,
} from "./library";
import { sponsors, categories, type Marks, type Segment } from "./sponsor";
import { useBranding } from "./branding";
import { clock } from "./chapters";
import { SeekZones, Timeline } from "./Seek";

type Props = {
  queued?: Video;
  advance: (listen: boolean) => void;
  showQueue: () => void;
  nextShort?: Video;
  startListening: boolean;
  stepShort: (step: number) => void;
  search: () => void;
  item: Video;
  mini: boolean;
  minimize: () => void;
  close: () => void;
  expand: () => void;
};
export function Player({
  queued,
  advance,
  showQueue,
  nextShort,
  startListening,
  item,
  mini,
  minimize,
  close,
  expand,
  stepShort,
  search,
}: Props) {
  const {
    user,
    play,
    menu,
    save,
    saved,
    share,
    channel,
    mode,
    rules,
    seek,
    branding,
    originals,
    flip,
    notify,
  } = useContext(Context);

  const [audio, setAudio] = useState<AudioMenu>();
  const audioChoice = useRef<{ name: string; language: string } | null>(null);
  const screen = useRef<HTMLVideoElement>(null),
    sound = useRef<HTMLAudioElement>(null);
  const [listening, listen] = useState(startListening);
  const [source, rememberSource] =
    useState<Awaited<ReturnType<typeof streamFor>>>();
  const switched = useRef<{ time: number; paused: boolean } | null>(null);
  const media = listening ? sound : screen;
  usePreload(screen, item.short ? nextShort?.id : undefined);
  function switchMode() {
    const current = media.current!;
    switched.current = {
      time: current.currentTime,
      paused: current.paused && !error,
    };
    current.pause();
    show("");
    listen(!listening);
  }
  const { dock, edge, fast } = useGestures(
    media,
    mini,
    minimize,
    expand,
    notify,
    item.short ? stepShort : undefined,
  );
  const [details, set] = useState<Details>();
  const [sheet, show] = useState("");
  const profile = useProfile(user, !!details?.comments && !mini && !item.short);
  const [compose, writing] = useState(false);
  useEffect(() => {
    if (mini) show("");
  }, [mini]);
  const [busy, wait] = useState(false);
  const [paused, pause] = useState(true);
  const [error, fail] = useState("");
  const [status, say] = useState("Loading…");
  const [retry, again] = useState(0);
  const pip = usePip(screen, retry, notify);
  useEffect(() => {
    if (!listening) return;
    const session = (
      navigator as Navigator & { audioSession?: { type: string } }
    ).audioSession;
    if (!session) return;
    const before = session.type;
    try {
      session.type = "playback";
    } catch {
      return;
    }
    return () => {
      try {
        session.type = before;
      } catch {}
    };
  }, [listening]);
  const [sync, historyStatus] = useState("Waiting for 10 seconds of playback");
  const [stats, report] = useState({
    buffer: 0,
    stalls: 0,
    dropped: 0,
    frames: 0,
    engine: "",
  });
  const [notice, prompt] = useState<{ segment: Segment; undo: boolean }>();
  const [lookup, lookupStatus] = useState("");
  const ignored = useRef(new Set<string>());
  const [marks, mark] = useState<Marks>({ parts: [] });
  const alt = useBranding(item.id, originals.has(item.id) ? "Off" : branding);
  const [poster, changePoster] = useState(thumbnail(item.id));
  useEffect(() => {
    let active = true;
    const image = new Image();
    const urls = [
      item.short
        ? "https://i.ytimg.com/vi/" + item.id + "/frame0.jpg"
        : undefined,
      alt.image,
      thumbnail(item.id),
      thumbnail(item.id, 1),
      thumbnail(item.id, 2),
      thumbnail(item.id, 3),
    ].filter(Boolean) as string[];
    image.onload = () => {
      if (active) changePoster(image.src);
    };
    image.onerror = () => {
      if (active && urls.length) image.src = urls.shift()!;
    };
    image.src = urls.shift()!;
    return () => {
      active = false;
    };
  }, [item.id, alt.image]);
  const [speed, rate] = useState(1);
  const id = item.id;
  const v = {
    ...item,
    by: details?.by || item.by,
    avatar: details?.avatar || item.avatar,
    channel: details?.channel || item.channel,
    title: alt.title || details?.title || item.title,
  };
  useEffect(() => {
    if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined")
      return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: v.title,
      artist: v.by,
      artwork: [{ src: poster }],
    });
    return () => {
      navigator.mediaSession.metadata = null;
    };
  }, [id, v.title, v.by, poster]);
  const marked = saved.some((x) => x.id === id);
  useLayoutEffect(() => {
    if (!mini) window.scrollTo(0, 0);
  }, [mini]);
  useEffect(() => {
    let active = true;
    void watch(user, id)
      .then((data) => {
        if (active) set(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [id, user]);
  useEffect(() => {
    const video = media.current!;
    const resume = switched.current;
    switched.current = null;
    let alive = true,
      engine = "Native HLS",
      hls: import("hls.js").default | undefined;
    let started = false,
      stalls = 0,
      watched = 0,
      last = 0,
      lastSent = 0,
      lastSave = 0,
      sending = false,
      registered = false;
    let watchdog = 0;
    function guard() {
      clearTimeout(watchdog);
      watchdog = window.setTimeout(() => {
        if (alive && !document.hidden && (!started || !video.paused)) broken();
      }, 30000);
    }
    guard();
    const tracker = user
      .getBasicInfo(id, { client: "TV" })
      .catch(() => undefined);
    const controller = new AbortController();
    const on = (event: string, handler: () => void) =>
      video.addEventListener(event, handler, { signal: controller.signal });
    fail("");
    say("Loading…");
    pause(true);
    function snapshot() {
      const q = screen.current?.getVideoPlaybackQuality?.();
      let ahead = 0;
      for (let i = 0; i < video.buffered.length; i++)
        if (
          video.buffered.start(i) <= video.currentTime &&
          video.currentTime < video.buffered.end(i)
        )
          ahead = video.buffered.end(i) - video.currentTime;
      report({
        buffer: Math.round(ahead),
        stalls,
        frames: q?.totalVideoFrames || 0,
        dropped: q?.droppedVideoFrames || 0,
        engine,
      });
    }
    function savePosition(force = false) {
      if (
        !started ||
        item.live ||
        !Number.isFinite(video.duration) ||
        !video.currentTime
      )
        return;
      const t = video.currentTime;
      if (force || Date.now() - lastSave > 4000) {
        store("pos:" + id, { time: t, length: video.duration });
        lastSave = Date.now();
      }
      if (
        sending ||
        watched < 10 ||
        watched - lastSent < (lastSent ? (force ? 2 : 30) : 0)
      )
        return;
      sending = true;
      lastSent = watched;
      void tracker
        .then(async (info) => {
          if (!info) throw Error();
          if (!registered) {
            await info.addToWatchHistory();
            registered = true;
          }
          await info.updateWatchTime(t);
          if (alive) historyStatus("Progress sent to YouTube");
        })
        .catch(() => {
          if (alive) historyStatus("Could not send progress");
        })
        .finally(() => {
          sending = false;
        });
    }
    function broken() {
      clearTimeout(watchdog);
      if (alive) {
        say("");
        fail("This stream couldn’t play. Retry or open in Safari.");
        pause(true);
      }
    }
    on("loadedmetadata", () => {
      if (resume && Number.isFinite(video.duration)) {
        video.currentTime = Math.min(resume.time, video.duration);
        snapshot();
        return;
      }
      const pos = read<Position | null>("pos:" + id, null);
      const t = pos?.time ?? (item.progress * video.duration) / 100;
      if (
        !item.live &&
        !item.short &&
        Number.isFinite(video.duration) &&
        t >= 10 &&
        t < video.duration - 10
      )
        video.currentTime = t;
      snapshot();
    });
    on("playing", () => {
      clearTimeout(watchdog);
      say("");
      fail("");
      started = true;
      pause(false);
      snapshot();
    });
    on("waiting", () => {
      if (!video.seeking && !video.paused) {
        guard();
        say("Buffering…");
        if (started) stalls++;
        snapshot();
      }
    });
    on("pause", () => {
      clearTimeout(watchdog);
      pause(true);
      say("");
      savePosition(true);
    });
    on("ended", () => {
      pause(true);
      savePosition(true);
    });
    on("error", broken);
    on("timeupdate", () => {
      const dt = video.currentTime - last;
      last = video.currentTime;
      if (started && !video.seeking && dt > 0 && dt < 3) {
        watched += dt;
        savePosition();
      }
    });
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) savePosition(true);
      },
      { signal: controller.signal },
    );
    const timer = setInterval(() => {
      if (!video.paused && !document.hidden) snapshot();
    }, 3000);
    async function start() {
      const stream = resume && source ? source : await streamFor(id);
      const { url, language, audioURL } = stream;
      if (!alive) return;
      rememberSource(stream);
      setAudio(undefined);
      const tracks = audioController(audioChoice, setAudio, language);
      if (listening) {
        if (!audioURL) {
          notify("No direct audio track. Returning to video.");
          listen(false);
          return;
        }
        engine = "Audio only";
        video.src = audioURL;
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        tracks.native(screen.current!, controller.signal);
        video.src = url;
      } else {
        const { default: Hls } = await import("hls.js");
        if (!alive) return;
        if (!Hls.isSupported()) return broken();
        engine = "hls.js";
        hls = new Hls({ backBufferLength: 30 });
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
          if (alive && hls) tracks.hls(hls);
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) broken();
        });
        hls.attachMedia(video);
        hls.loadSource(url);
      }
      video.playbackRate = speed;
      if (resume?.paused) {
        clearTimeout(watchdog);
        say("Play");
        pause(true);
        return;
      }
      try {
        await video.play();
      } catch (e) {
        if (!alive) return;
        if ((e as Error).name === "NotAllowedError") {
          clearTimeout(watchdog);
          say("Play");
        } else if ((e as Error).name !== "AbortError") broken();
      }
    }
    void start().catch(broken);
    return () => {
      savePosition(true);
      alive = false;
      clearTimeout(watchdog);
      controller.abort();
      clearInterval(timer);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [id, user, retry, media]);
  useEffect(() => {
    const video = media.current!;
    prompt(undefined);
    mark({ parts: [] });
    if (mode === "Off" || item.live) {
      lookupStatus(item.live ? "Live video" : "Off");
      return;
    }
    const controller = new AbortController();
    let parts: Segment[] = [],
      timer = 0,
      last: Segment | undefined;
    lookupStatus("Checking…");
    function inspect() {
      if (video.paused || video.seeking || !Number.isFinite(video.duration))
        return;
      const part = parts.find(
        (p) =>
          p.start <= video.currentTime &&
          video.currentTime < p.end &&
          p.end <= video.duration + 1 &&
          !ignored.current.has(p.category + p.start),
      );
      if (!part) {
        if (last && !last.auto) prompt(undefined);
        last = undefined;
        return;
      }
      if (last === part) return;
      last = part;
      clearTimeout(timer);
      if (part.auto) {
        video.currentTime = Math.min(part.end, video.duration);
        prompt({ segment: part, undo: true });
        timer = window.setTimeout(() => prompt(undefined), 7000);
      } else prompt({ segment: part, undo: false });
    }
    void sponsors(id, controller.signal, mode, rules)
      .then((result) => {
        if (controller.signal.aborted) return;
        parts = result.parts;
        mark(result);
        lookupStatus(
          parts.length
            ? parts.length +
                (parts.every((p) => p.category === "sponsor")
                  ? " sponsor segment"
                  : " marked segment") +
                (parts.length === 1 ? "" : "s")
            : "No segments marked",
        );
        inspect();
      })
      .catch(() => {
        if (!controller.signal.aborted)
          lookupStatus("SponsorBlock unavailable");
      });
    video.addEventListener("timeupdate", inspect);
    return () => {
      controller.abort();
      clearTimeout(timer);
      video.removeEventListener("timeupdate", inspect);
    };
  }, [mode, rules, id, retry, media]);
  const [shown, reveal] = useState(true);
  const [activity, wake] = useState(0);
  const [autoplay, auto] = useState(() => read("autoplay", false));
  const [muted, mute] = useState(false);
  const [cc, caption] = useState<TextTrack>();
  const [subtitles, display] = useState(false);
  const miniBar = useRef<HTMLSpanElement>(null);
  const air = media.current as
    (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void }) | null;
  const next = queued || details?.related[0];
  const skipNext = queued
    ? () => advance(listening)
    : next
      ? () => play(next)
      : undefined;
  useRemote(media, item.short ? () => stepShort(1) : skipNext);
  function ended() {
    if (item.short) return;
    if (queued) advance(listening);
    else if (autoplay && next && !mini && !document.hidden) play(next);
  }
  useEffect(() => {
    const video = media.current!;
    function tracks() {
      const available = Array.from(video.textTracks).filter(
        (t) => t.kind === "captions" || t.kind === "subtitles",
      );
      const selected = available.find((t) => t.mode === "showing");
      caption(selected || available[0]);
      display(!!selected);
    }
    tracks();
    const controller = new AbortController();
    for (const name of ["addtrack", "removetrack", "change"])
      video.textTracks.addEventListener(name, tracks, {
        signal: controller.signal,
      });
    return () => controller.abort();
  }, [media]);
  useEffect(() => {
    if (!shown || paused || sheet || mini) return;
    const t = setTimeout(() => reveal(false), 3200);
    return () => clearTimeout(t);
  }, [activity, shown, paused, sheet, mini]);
  useEffect(() => {
    reveal(true);
  }, [paused, mini]);
  function toggle() {
    const el = media.current!;
    if (el.paused)
      void el.play().catch(() => notify("Try opening the player again"));
    else el.pause();
  }
  async function interact(action: "LIKE" | "DISLIKE" | "subscribe") {
    if (!details || busy) return;
    wait(true);
    try {
      if (action === "subscribe") {
        const sub = details.subscribed;
        if (sub && !confirm("Unsubscribe from " + v.by + "?")) return;
        const response = await user.actions.execute(
          sub ? "/subscription/unsubscribe" : "/subscription/subscribe",
          {
            client: "TV",
            channelIds: [v.channel],
            params: sub ? "CgIIAhgA" : "EgIIAhgA",
          },
        );
        if (!response.success || response.data.error) throw Error();
        set({ ...details, subscribed: !sub });
      } else {
        const clear = details.rating === action;
        const result = await (clear
          ? user.interact.removeRating(id)
          : action === "LIKE"
            ? user.interact.like(id)
            : user.interact.dislike(id));
        if (!result.success || result.data.error) throw Error();
        set({ ...details, rating: clear ? "INDIFFERENT" : action });
      }
    } catch {
      notify("YouTube couldn’t update your account.");
    } finally {
      wait(false);
    }
  }
  const [phoneLandscape, setLandscape] = useState(false);
  const [inline, setInline] = useState(false);
  useLayoutEffect(() => {
    const query = matchMedia(
      "(orientation: landscape) and (max-height: 520px)",
    );
    function rotate() {
      setLandscape(query.matches);
      setInline(false);
      reveal(true);
    }
    rotate();
    query.addEventListener("change", rotate);
    return () => query.removeEventListener("change", rotate);
  }, []);
  const wide = phoneLandscape && !inline && !mini && !item.short;
  const actions = (
    <>
      {details && (
        <>
          <button
            disabled={busy}
            aria-label="Like"
            aria-pressed={details.rating === "LIKE"}
            onClick={() => interact("LIKE")}
          >
            <ThumbsUp />
          </button>
          <button
            disabled={busy}
            aria-label="Dislike"
            aria-pressed={details.rating === "DISLIKE"}
            onClick={() => interact("DISLIKE")}
          >
            <ThumbsDown />
          </button>
        </>
      )}
      {wide && details?.comments && (
        <button
          aria-label="Comments"
          onClick={() => {
            writing(false);
            show("Comments");
          }}
        >
          <MessageSquareText />
        </button>
      )}
      <button aria-label="Share" onClick={() => share(v)}>
        <Share2 />
      </button>
      <button
        aria-label={marked ? "Remove from saved" : "Save"}
        onClick={() => save({ ...v, title: details?.title || item.title })}
      >
        {marked ? <BookmarkCheck /> : <Bookmark />}
      </button>
      <button aria-label="More options" onClick={() => menu(v)}>
        <Ellipsis />
      </button>
    </>
  );
  return (
    <div
      className={
        mini
          ? "mini"
          : item.short
            ? "watch reel"
            : wide
              ? "watch cinema"
              : "watch"
      }
    >
      <div
        ref={dock}
        className={
          "dock" +
          (mini && edge ? " tucked" : "") +
          (!mini && !shown && !error ? " quiet" : "")
        }
        onPointerDown={() => wake((n) => n + 1)}
        onPointerMove={(e) => {
          if (e.pointerType === "mouse") {
            reveal(true);
            wake((n) => n + 1);
          }
        }}
        onFocus={(e) => {
          if (e.target.matches(":focus-visible")) reveal(true);
        }}
      >
        <div className={item.short && !mini ? "stage vertical" : "stage"}>
          <audio
            ref={sound}
            loop={!!item.short}
            muted={muted}
            onEnded={ended}
            preload="none"
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (
                miniBar.current &&
                Number.isFinite(el.duration) &&
                el.duration
              )
                miniBar.current.style.width =
                  (100 * el.currentTime) / el.duration + "%";
            }}
          />
          <video
            ref={screen}
            hidden={listening}
            loop={!!item.short}
            muted={muted}
            onEnded={ended}
            onTimeUpdate={(e) => {
              const el = e.currentTarget;
              if (
                miniBar.current &&
                Number.isFinite(el.duration) &&
                el.duration
              )
                miniBar.current.style.width =
                  (100 * el.currentTime) / el.duration + "%";
            }}
            onVolumeChange={(e) => mute(e.currentTarget.muted)}
            onClick={() => (item.short ? toggle() : reveal(!shown))}
            playsInline
            preload="auto"
            poster={poster}
          />
          {listening && (
            <div className="listenPoster" onClick={() => reveal(!shown)}>
              <img src={poster} alt="" />
              <span>
                <Headphones size={14} /> Audio only
              </span>
            </div>
          )}
          {!mini && item.short && (
            <>
              <div className="playerTop">
                <button aria-label="Back to feed" onClick={minimize}>
                  <ChevronLeft />
                </button>
                <button aria-label="Search" onClick={search}>
                  <Search />
                </button>
                <button
                  aria-label="Playback settings"
                  onClick={() => show("Playback")}
                >
                  <Settings />
                </button>
                <button aria-label="More options" onClick={() => menu(v)}>
                  <Ellipsis />
                </button>
              </div>
              {paused && !error && (
                <div className="transport">
                  <button className="resume" aria-label="Play" onClick={toggle}>
                    <Play fill="white" />
                  </button>
                </div>
              )}
              <div className="shortActions">
                {details && (
                  <button
                    aria-label="Like"
                    disabled={busy}
                    aria-pressed={details.rating === "LIKE"}
                    onClick={() => interact("LIKE")}
                  >
                    <Heart />
                    {details.likes || "Like"}
                  </button>
                )}
                {(details?.comments || details?.comment) && (
                  <button
                    aria-label="Comments"
                    onClick={() => show("Comments")}
                  >
                    <MessageSquareText />
                    {details.count || "Comments"}
                  </button>
                )}
                <button onClick={() => save(v)}>
                  {marked ? <BookmarkCheck /> : <Bookmark />}
                  {marked ? "Saved" : "Save"}
                </button>
                <button onClick={() => share(v)}>
                  <Share2 />
                  Share
                </button>
                <button
                  aria-label={muted ? "Unmute" : "Mute"}
                  onClick={() => mute(!muted)}
                >
                  {muted ? <VolumeX /> : <Volume2 />}
                </button>
              </div>
              <div className="shortInfo">
                <div>
                  <button className="author" onClick={() => channel(v)}>
                    <Avatar name={v.by} url={v.avatar} />
                    <span>{v.by}</span>
                  </button>
                  {details?.subscribed !== undefined &&
                    /^UC[\w-]{22}$/.test(v.channel) && (
                      <button
                        className="subscribe"
                        disabled={busy}
                        onClick={() => interact("subscribe")}
                      >
                        {details.subscribed ? "Subscribed" : "Subscribe"}
                      </button>
                    )}
                </div>
                <button
                  className="shortTitle"
                  onClick={() => show("Description")}
                >
                  {v.title}
                </button>
              </div>
            </>
          )}
          {!mini && !item.short && (
            <>
              <div className="playerTop">
                {wide ? (
                  <button
                    className="filmTitle"
                    onClick={() => show("Description")}
                  >
                    <strong>{v.title}</strong>
                    <small>{v.by}</small>
                  </button>
                ) : (
                  <button aria-label="Minimize" onClick={minimize}>
                    <ChevronDown />
                  </button>
                )}
                {!queued && next && (
                  <button
                    aria-label="Autoplay next video"
                    aria-pressed={autoplay}
                    onClick={() => {
                      auto(!autoplay);
                      store("autoplay", !autoplay);
                      notify(autoplay ? "Autoplay off" : "Autoplay on");
                    }}
                  >
                    <span className="autoSwitch">
                      {autoplay ? (
                        <Play size={13} fill="white" />
                      ) : (
                        <Pause size={13} fill="white" />
                      )}
                    </span>
                  </button>
                )}
                <button
                  aria-label={muted ? "Unmute" : "Mute"}
                  onClick={() => mute(!muted)}
                >
                  {muted ? <VolumeX /> : <Volume2 />}
                </button>
                {!listening && pip.supported && (
                  <button
                    aria-label="Picture in Picture"
                    aria-pressed={pip.active}
                    onClick={pip.toggle}
                  >
                    <PictureInPicture2 />
                  </button>
                )}
                {air?.webkitShowPlaybackTargetPicker && (
                  <button
                    aria-label="AirPlay"
                    onClick={() => air.webkitShowPlaybackTargetPicker?.()}
                  >
                    <Airplay />
                  </button>
                )}
                {cc && (
                  <button
                    aria-label="Captions"
                    aria-pressed={subtitles}
                    onClick={() => {
                      cc.mode = subtitles ? "disabled" : "showing";
                      display(!subtitles);
                    }}
                  >
                    <Captions />
                  </button>
                )}
                <button
                  aria-label="Playback settings"
                  onClick={() => show("Playback")}
                >
                  <Settings />
                </button>
              </div>
              {!error && (
                <>
                  <div className="transport">
                    <button
                      aria-label="Restart video"
                      disabled={item.live}
                      onClick={() => {
                        media.current!.currentTime = 0;
                      }}
                    >
                      <SkipBack fill="white" />
                    </button>
                    <button
                      aria-label={paused ? "Play" : "Pause"}
                      onClick={toggle}
                    >
                      {paused ? <Play fill="white" /> : <Pause fill="white" />}
                    </button>
                    <button
                      aria-label="Next video"
                      disabled={!next}
                      onClick={skipNext}
                    >
                      <SkipForward fill="white" />
                    </button>
                  </div>
                  <button
                    className="fullButton"
                    aria-label={
                      listening
                        ? "Return to video"
                        : wide
                          ? "Exit fullscreen"
                          : "Fullscreen"
                    }
                    onClick={() =>
                      listening
                        ? switchMode()
                        : phoneLandscape
                          ? setInline(wide)
                          : fullscreen(screen.current!, notify)
                    }
                  >
                    {listening ? (
                      <VideoIcon size={20} />
                    ) : wide ? (
                      <Minimize2 size={20} />
                    ) : (
                      <Maximize2 size={20} />
                    )}
                  </button>
                </>
              )}
            </>
          )}
          {!mini && !item.short && seek > 0 && !error && (
            <SeekZones
              media={media}
              step={seek}
              single={() => reveal(!shown)}
            />
          )}
          {fast && !mini && <span className="fast">2× ▶▶</span>}
          {mini ? (
            <button
              className="expand"
              onClick={(e) => {
                if (e.detail === 0) expand();
              }}
              aria-label={edge ? "Show player" : "Expand player"}
            />
          ) : error ? (
            <div className="failure" role="alert">
              {error}
              <button onClick={() => again((n) => n + 1)}>
                <RotateCw size={18} />
                Retry
              </button>
            </div>
          ) : status && status !== "Play" ? (
            <span role="status" className="status">
              {status}
            </span>
          ) : null}
        </div>
        {!mini && (
          <Timeline
            media={media}
            chapters={details?.chapters || []}
            marks={marks}
            open={() => show("Chapters")}
          />
        )}
        {mini && (
          <>
            <span ref={miniBar} className="miniBar" />
            {edge ? (
              <span className={edge < 0 ? "edge right" : "edge left"}>
                {edge < 0 ? "›" : "‹"}
              </span>
            ) : (
              <>
                <button
                  className="miniAction left"
                  aria-label={paused ? "Play" : "Pause"}
                  onClick={toggle}
                >
                  {paused ? (
                    <Play size={19} fill="white" />
                  ) : (
                    <Pause size={19} fill="white" />
                  )}
                </button>
                <button
                  className="miniAction right"
                  aria-label="Close player"
                  onClick={close}
                >
                  <X size={21} />
                </button>
              </>
            )}
          </>
        )}
        {wide && (
          <div className="filmFooter" inert={!shown && !error}>
            <div>{actions}</div>
            {next && (
              <button
                onClick={() => (queued ? showQueue() : show("More videos"))}
              >
                <span>{queued ? "Queue" : "More videos"}</span>
                <Thumbnail key={next.id} id={next.id} />
              </button>
            )}
          </div>
        )}
        {notice && !mini && (
          <div className="skip" role="status">
            {categories[notice.segment.category][0]}
            {notice.undo ? " skipped" : ""}
            <button
              onClick={() => {
                const { segment, undo } = notice;
                if (undo) ignored.current.add(segment.category + segment.start);
                media.current!.currentTime = undo ? segment.start : segment.end;
                prompt(undefined);
              }}
            >
              {notice.undo
                ? "Undo"
                : notice.segment.category === "sponsor"
                  ? "Skip sponsor"
                  : "Skip"}
            </button>
          </div>
        )}
      </div>
      {!mini && !item.short && (
        <>
          <section className="details">
            <button className="title" onClick={() => show("Description")}>
              <h1>{v.title}</h1>
              <small>
                <b>{v.by}</b> {details?.stats || v.stats}{" "}
                {details?.likes && " · " + details.likes + " likes"}
              </small>
            </button>
            <div className="tools">
              <button
                className="author"
                aria-label={"Channel " + v.by}
                disabled={!v.by}
                onClick={() => channel(v)}
              >
                <Avatar name={v.by} url={v.avatar} />
              </button>
              {details?.subscribed !== undefined &&
                /^UC[\w-]{22}$/.test(v.channel) && (
                  <button
                    className="subscribe"
                    disabled={busy}
                    aria-pressed={details.subscribed}
                    onClick={() => interact("subscribe")}
                  >
                    {details.subscribed ? "Subscribed" : "Subscribe"}
                  </button>
                )}
              {!wide && actions}
            </div>
            {(details?.comments || details?.comment) && (
              <div className="previews">
                <div className="commentCard">
                  <button
                    className="preview"
                    onClick={() => {
                      writing(false);
                      show("Comments");
                    }}
                  >
                    <strong>Comments</strong> <span>{details.count}</span>
                  </button>
                  <button
                    className="prompt"
                    onClick={() => {
                      writing(true);
                      show("Comments");
                    }}
                  >
                    <Avatar name={profile?.name || "You"} url={profile?.url} />
                    <span>Comment…</span>
                  </button>
                </div>
                {details.comment && (
                  <button
                    className="commentCard excerpt"
                    onClick={() => {
                      writing(false);
                      show("Comments");
                    }}
                  >
                    <strong>Comments</strong> <span>{details.count}</span>
                    <div>
                      {details.commentAvatar && (
                        <img src={details.commentAvatar} alt="" />
                      )}
                      {details.comment}
                    </div>
                  </button>
                )}
              </div>
            )}
          </section>
          {queued && (
            <button className="nextQueued" onClick={showQueue}>
              <ListVideo />
              <span>
                <small>Next in queue</small>
                {queued.title}
              </span>
            </button>
          )}
          {!!details?.related.length && (
            <div className="grid">
              {details.related.map((c) => (
                <Card key={c.id} video={c} />
              ))}
            </div>
          )}
        </>
      )}
      {sheet === "Comments" && !mini && (
        <Discussion
          id={id}
          user={user}
          media={media}
          details={details}
          compose={compose}
          close={() => show("")}
        />
      )}
      {sheet && sheet !== "Comments" && (
        <Sheet title={sheet} close={() => show("")}>
          {sheet === "More videos" ? (
            <div className="list relatedVideos">
              {details?.related.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    show("");
                    play(c);
                  }}
                >
                  <Thumbnail id={c.id} />
                  <strong>{c.title}</strong>
                </button>
              ))}
            </div>
          ) : sheet === "Chapters" ? (
            <div className="list chapters">
              {details?.chapters.map((c) => (
                <button
                  key={c.time}
                  onClick={() => {
                    media.current!.currentTime = c.time;
                    show("");
                  }}
                >
                  <time>{clock(c.time)}</time>
                  {c.title}
                </button>
              ))}
            </div>
          ) : sheet === "Description" ? (
            <section className="copy">
              <h2>{v.title}</h2>
              {branding !== "Off" && (
                <>
                  <div className="original">
                    <Thumbnail id={id} />
                    <div>
                      <small>Original</small>
                      {details?.title || item.title}
                    </div>
                  </div>
                  <button onClick={() => flip(id)}>
                    {originals.has(id) ? "Use DeArrow" : "Show original"}
                  </button>
                </>
              )}
              <p>{details?.stats || v.stats}</p>
              <p>{details?.description || "No description available."}</p>
            </section>
          ) : (
            <div className="list">
              {!item.short && (
                <>
                  {(source?.audioURL || listening) && (
                    <button disabled={pip.active} onClick={switchMode}>
                      {listening ? <VideoIcon /> : <Headphones />}
                      {listening ? "Return to video" : "Listen in background"}
                    </button>
                  )}
                  {!pip.supported && !listening && (
                    <small>
                      System Picture in Picture is unavailable here. Try opening
                      iTube in Safari.
                    </small>
                  )}
                  <button
                    onClick={() => {
                      show("");
                      showQueue();
                    }}
                  >
                    <ListVideo />
                    Queue
                  </button>
                </>
              )}
              {audio && audio.labels.length > 1 && (
                <label className="row">
                  Audio track
                  <select
                    aria-label="Audio track"
                    value={audio.current}
                    onChange={(e) => {
                      try {
                        audio.choose(Number(e.target.value));
                      } catch {
                        notify("Couldn’t switch audio tracks.");
                      }
                    }}
                  >
                    {audio.current < 0 && (
                      <option value={-1} disabled>
                        Stream default
                      </option>
                    )}
                    {audio.labels.map((name, i) => (
                      <option key={i} value={i}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <small>
                Original audio is preferred when available. A different track
                applies only to this video.
              </small>
              <label className="row">
                Playback speed
                <select
                  value={speed}
                  onChange={(e) => {
                    const s = Number(e.target.value);
                    rate(s);
                    media.current!.playbackRate = s;
                  }}
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((s) => (
                    <option key={s} value={s}>
                      {s}×
                    </option>
                  ))}
                </select>
              </label>
              <SkipPreferences />
              <small>{lookup}</small>
              <h2>Playback diagnostics</h2>
              <p>
                {stats.engine} · Direct from Google
                <br />
                {stats.buffer}s buffered · {stats.stalls} waits
                <br />
                {stats.dropped} of {stats.frames} frames dropped
              </p>
              <small>{sync}</small>
              <button
                onClick={() => {
                  again((n) => n + 1);
                  show("");
                }}
              >
                <RotateCw />
                Reload stream
              </button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
