import { PlaybackHealth, playbackHealth, bufferWindow } from "./PlaybackHealth";
import { ResumePoints, recordPosition } from "./ResumePoints";
import { SleepTimer } from "./SleepTimer";
import { tr } from "./locale";
import { localStats } from "./locale";
import { keepReel } from "./motion";
import { observeStart, networkPhases } from "./reliability";
import { usePending } from "./pending";
import { accepted } from "./browser";
import { SaveReading } from "./Reading";
import { listenPosition, saveListen, podcastRate } from "./Podcasts";
import { useClipTime, ClipActions, ClipSettings } from "./ClipTools";
import { useSections } from "./Sections";
import { AudioSettings, Listening, listens, useDeck } from "./PlayerDesk";
import { ChapterList } from "./ChapterList";
import { useMemo } from "react";
import { SegmentEditor, channelRules } from "./SegmentEditor";
import { useLearning, signal as learnFeedback } from "./DiscoveryLab";
import { markShort } from "./discovery";
import { supportsMedia } from "./directMedia";
import { MiniControls, MiniProgress } from "./MiniControls";
import { usePlaybackTools } from "./PlaybackTools";
import { SaveMoment } from "./Personal";
import { backgroundTrace } from "./background";
import type { BackgroundStep } from "./diagnostics";
import { LockPlayback } from "./Preferences";
import { defaults, validChannel, saveDefaults } from "./channelDefaults";
import { pairAudio, iosPlayback } from "./directMedia";
import { FollowButton } from "./guestHome";
import { learn } from "./reliability";
import { isGuest } from "./guest";
import { snapshot as localList, saveSnapshot } from "./session";
import { Transcript, useCaptions } from "./Captions";
import { useSpeed } from "./speed";
import { watchHistory } from "./watchHistory";
import { flushSync } from "react-dom";
import { rateVideo, beginRatingRead, useRating } from "./ratings";
import { Ambient } from "./Ambient";
import { openingPoster, useOpening, pageShort } from "./motion";
import { PlaybackMetrics } from "./performance";
import { reportError } from "./diagnostics";
import { version } from "../package.json";
import { imageStats } from "./imageStats";
import { cachedLogo, rememberTitle, watchLogo } from "./logos";
import { Recommendations } from "./Recommendations";
import { thumbnails, placeholder, rememberThumbnail } from "./thumbnails";
import { take, type WarmVideo } from "./handoff";
import {
  qualityOptions,
  networkProfile,
  rememberQuality,
  qualityPreference,
} from "./quality";
import {
  connection,
  usePip,
  useRemote,
  useNextLookup,
  usePreload,
  streamFor,
  discardPrepared,
  mediaDeadline,
} from "./playback";
import {
  PictureInPicture2,
  Headphones,
  Video as VideoIcon,
  ListVideo,
} from "lucide-react";
import { useProfile } from "./account";
import { Body, Discussion } from "./Discussion";
import { audioController, type AudioMenu } from "./audio";
import { fullscreen, useGestures } from "./gestures";
import {
  useContext,
  useCallback,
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
  Context,
  read,
  Sheet,
  store,
  SkipPreferences,
  Thumbnail,
  type Position,
} from "./library";
import { sponsors, categories, type Marks, type Segment } from "./sponsor";
import { useBranding } from "./branding";
import { clock } from "./chapters";
import { ReplayChat, LiveTimeline, LiveChat } from "./Live";
import { progress } from "./library";
import { SeekZones, Timeline } from "./Seek";

type Props = {
  economy: boolean;
  sleep: number;
  setSleep: (deadline: number) => void;
  queued?: Video;
  advance: (listen: boolean, target?: Video) => void;
  showQueue: () => void;
  firstShort: boolean;
  selectedAt: number;
  previewTime?: number;
  previousVideo?: (listen: boolean) => void;
  previousShort?: Video;
  nextShort?: Video;
  locked: boolean;
  lockPlayback: (enabled: boolean) => void;
  startListening: boolean;
  stepShort: (step: number) => void;
  search: (term?: string) => void;
  item: Video;
  mini: boolean;
  minimize: () => void;
  close: () => void;
  expand: () => void;
};
export function Player({
  sleep,
  setSleep,
  queued,
  advance,
  showQueue,
  firstShort,
  selectedAt,
  previewTime,
  previousVideo,
  previousShort,
  nextShort,
  locked,
  economy,
  lockPlayback,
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

  const guest = isGuest(user);
  const [audio, setAudio] = useState<AudioMenu>();
  const audioChoice = useRef<{ name: string; language: string } | null>(null);
  const screen = useRef<HTMLVideoElement>(null),
    sound = useRef<HTMLAudioElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const warm = useRef<WarmVideo | undefined>(undefined);
  useLayoutEffect(() => {
    if (!listening)
      warm.current = take(item.id, item.short ? "short" : "preview");
    const el = (screen.current =
      warm.current?.video ?? document.createElement("video"));
    el.removeAttribute("aria-hidden");
    el.disablePictureInPicture = false;
    el.disableRemotePlayback = false;
    el.defaultMuted = false;
    el.playsInline = true;
    el.preload = "auto";
    host.current!.append(el);
    if (warm.current && el.readyState >= 2) cover(false);
    return () => {
      el.remove();
    };
  }, []);
  const [covered, cover] = useState(true);
  const [listening, listen] = useState(() => startListening || listens(item));
  type Stream = Awaited<ReturnType<typeof streamFor>>;
  const [source, rememberSource] = useState<Stream>();
  const [flash, flashIcon] = useState<{ playing: boolean; at: number }>();
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => flashIcon(undefined), 560);
    return () => clearTimeout(t);
  }, [flash]);
  const [quality, qualityMenu] = useState<ReturnType<typeof qualityOptions>>();
  const [choice, choose] = useState("auto");
  const [height, resolution] = useState(0);
  const remote = useRef<{
    play(): void;
    pause(): void;
    manual(request: number, play: boolean): void;
    cancel(): void;
  } | null>(null);
  const playRequest = useRef(0);
  // WebKit can reset currentTime before dispatching error. The player is keyed by video ID.
  const checkpoint = useRef<number | undefined>(undefined);
  const retryAt = useRef<
    | {
        time?: number;
        paused: boolean;
        replacement?: Stream;
        delay?: number;
        rejectedFormat?: string;
        slowHeight?: number;
        excluded?: Set<string>;
        recovering?: boolean;
      }
    | undefined
  >(undefined);
  const recoveries = useRef(0);
  const retryAllowed = useRef(true);
  const mediaRefreshes = useRef(0);
  const [metrics] = useState(
    () => new PlaybackMetrics(selectedAt, !!item.short),
  );
  useEffect(
    () => () => {
      metrics.sampleFrames(screen.current!);
      metrics.finish();
    },
    [metrics],
  );
  // A pending lookup can resolve after the timer cleared its deadline.
  const stoppedForSleep = useRef(false);
  const sleepDeadline = useRef(sleep);
  sleepDeadline.current = sleep;
  const switched = useRef<{ time: number; paused: boolean } | null>(null);
  const media = listening ? sound : screen;
  usePreload(
    screen,
    item.short ? nextShort?.id : undefined,
    item.short ? previousShort?.id : undefined,
  );
  // An audio stream can fail before metadata arrives, with currentTime still zero.
  const audioStart = useRef<number | undefined>(undefined);
  function switchMode() {
    const current = media.current!;
    switched.current = {
      time:
        current.currentTime ||
        checkpoint.current ||
        (listening ? (audioStart.current ?? 0) : 0),
      paused: current.paused && !error,
    };
    audioStart.current = listening ? undefined : current.currentTime;
    retryAllowed.current = true;
    pauseIntentionally(current);
    // Complete the handoff within the tap that authorizes playback in Safari.
    flushSync(() => {
      show("");
      listen(!listening);
    });
  }
  const { dock, edge, fast, collapse, zoomAction, applyZoom, layout } = useGestures(
    media,
    mini,
    minimize,
    expand,
    close,
    pauseIntentionally,
    notify,
    () =>
      details?.related.length
        ? show("More videos")
        : queued
          ? showQueue()
          : notify(tr("No recommendations available")),
    firstShort,
    item.short ? swipeClip : undefined,
    (forward) => {
      if (item.short && forward && !sheet && !mini && (v.channel || v.by))
        return channel(v);
      if (sheet || mini || listening || !wide) return;
      if (forward) skipNext ? skipNext() : show("More videos");
      else if (previousVideo) previousVideo(false);
      else show("More videos");
    },
  );
  useOpening(item.id);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => metrics.mounted());
    return () => cancelAnimationFrame(frame);
  }, [metrics]);
  const [intensity, setIntensity] = useState(() => read("ambientLevel", 35));
  const [ambient, glow] = useState(() => read("ambient", true));
  const [details, set] = useState<Details>();
  const { rating, pending: ratingPending } = useRating(user, item.id);
  const [feedLogo, setFeedLogo] = useState(() => cachedLogo(item));
  useEffect(() => {
    if (item.short && !feedLogo) return watchLogo(item, setFeedLogo);
  }, [item, feedLogo]);
  const [sheet, show] = useState("");
  const closeDrawer = useCallback(() => {
    show("");
    reveal(true);
  }, []);

  const profile = useProfile(
    user,
    !!details?.comments && !details.comment && !mini && !item.short,
  );
  const [compose, writing] = useState(false);
  useEffect(() => {
    if (mini) show("");
  }, [mini]);
  const [busy, wait] = useState(false);
  const [paused, pause] = useState(true);
  const [disconnected, disconnect] = useState(!navigator.onLine);
  const [error, fail] = useState("");
  const [status, say] = useState<"loading" | "Play" | "">("loading");
  const [retry, again] = useState(0);
  const pip = usePip(screen, retry, () => {
    notify(tr("Picture in Picture unavailable. Try opening iTube in Safari."));
    if (!document.hidden && !mini && !item.short && source?.audioURL)
      show("Playback");
  });
  const wantsPlayback = listening || (locked && !item.short);
  const lockEnabled = useRef(locked);
  lockEnabled.current = locked;
  const lockGraceMs = 850;
  const lockWindow = useRef(0);
  const earlyPause = useRef(0);
  const intentionalPause = useRef(false);
  function pauseIntentionally(el: HTMLMediaElement) {
    intentionalPause.current = true;
    earlyPause.current = lockWindow.current = 0;
    el.pause();
  }
  const lockSession = useRef<{ type: string; state?: string } | undefined>(
    undefined,
  );
  useLayoutEffect(() => {
    if (!wantsPlayback) return;
    const session = (
      navigator as Navigator & {
        audioSession?: { type: string; state?: string };
      }
    ).audioSession;
    if (!session) return;
    const before = session.type;
    try {
      session.type = "playback";
    } catch {
      return;
    }
    if (!listening) lockSession.current = session;
    return () => {
      lockWindow.current = 0;
      earlyPause.current = 0;
      lockSession.current = undefined;
      try {
        session.type = before;
      } catch {}
    };
  }, [wantsPlayback, listening]);
  const [conflict, resolvePosition] = useState<number>();
  const [sync, historyStatus] = useState("Waiting for 10 seconds of playback");
  const [health] = useState(playbackHealth);
  const [stats, report] = useState({
    buffer: 0,
    dropped: 0,
    frames: 0,
    engine: "",
  });
  const [exceptions, except] = useState(() =>
    read<string[]>("sponsorExceptions", []),
  );
  const [upcoming, countdown] = useState<{ part: Segment; seconds: number }>();
  const [notice, prompt] = useState<{ segment: Segment; undo: boolean }>();
  const [lookup, lookupStatus] = useState("");
  const ignored = useRef(new Set<string>());
  const [marks, mark] = useState<Marks>({ parts: [] });
  const alt = useBranding(item.id, originals.has(item.id) ? "Off" : branding);
  const [poster, changePoster] = useState(
    () => openingPoster(item.id) || thumbnails(item.id, item.short)[0],
  );
  useEffect(() => {
    let active = true;
    const image = new Image();
    const urls = thumbnails(item.id, item.short);
    if (alt.image && !item.short) urls.unshift(alt.image);
    function next() {
      if (active && urls.length) image.src = urls.shift()!;
    }
    image.onload = () => {
      if (placeholder(image)) next();
      else if (active) {
        rememberThumbnail(item.id, !!item.short, image.src);
        changePoster(image.src);
      }
    };
    image.onerror = next;
    image.src = urls.shift()!;
    return () => {
      active = false;
    };
  }, [item.id, alt.image]);
  const creator = source?.channel || details?.channel || item.channel || "";
  const [preferences, updatePreferences] = useState(() => defaults(creator));
  useLayoutEffect(() => updatePreferences(defaults(creator)), [creator]);
  function remember(patch: Parameters<typeof saveDefaults>[1]) {
    if (saveDefaults(creator, patch)) updatePreferences(defaults(creator));
    else notify(tr("Couldn’t save channel preferences."));
  }
  const showSpeed = useMemo(() => podcastRate(item.podcast), [item.podcast]);
  const { speed, controls: speedControls } = useSpeed(
    media,
    creator,
    !!item.short,
    !!(source?.live || item.live),
    item.duration,
    !!source &&
      !economy &&
      (listening ||
        (!source.file
          ? navigator.vendor !== "Apple Computer, Inc."
          : source.file.selected.combined)),
    listening ? showSpeed : undefined,
  );
  const id = item.id;
  const learnTime = useLearning(item);
  const subscription = usePending(
    user,
    "subscription:" + (details?.channel || item.channel),
  );
  const subscribed = subscription.value ?? details?.subscribed;
  const v = {
    ...item,
    by: details?.by || item.by,
    // Keep the decoded feed image even if /next supplies a resized URL.
    // Upgrade a single avatar when the watch response reveals collaborators.
    avatar:
      Array.isArray(details?.avatar) &&
      (!Array.isArray(feedLogo) || details.avatar.length > feedLogo.length)
        ? details.avatar
        : feedLogo || details?.avatar,
    channel: details?.channel || item.channel,
    title: alt.title || details?.title || item.title,
  };
  const sections = useSections(media, item, details?.chapters, speed, show);
  const [chapter, setChapter] = useState("");
  const [stopAt, stopChapter] = useState(0);
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    let last: string | undefined;
    let fired = false;
    function sync() {
      if (!el) return;
      const i = sections.chapters.findIndex((c) => c.time > el.currentTime);
      const title =
        sections.chapters[(i < 0 ? sections.chapters.length : i) - 1]?.title ||
        "";
      if (last !== title) {
        setChapter(title);
        last = title;
      }
      if (!fired && stopAt && sleep === -1 && el.currentTime >= stopAt) {
        fired = true;
        stoppedForSleep.current = true;
        pauseIntentionally(el);
        stopChapter(0);
        setSleep(0);
        notify(tr("Sleep timer finished"));
      }
    }
    sync();
    el.addEventListener("timeupdate", sync);
    if (stopAt) {
      el.addEventListener("seeked", sync);
      window.addEventListener("pageshow", sync);
      document.addEventListener("visibilitychange", sync);
    }
    return () => {
      el.removeEventListener("timeupdate", sync);
      el.removeEventListener("seeked", sync);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [sections.chapters, media, sleep, stopAt, id]);
  useEffect(() => {
    const el = media.current;
    if (!listening || !el || item.live) return;
    const session = (
      navigator as Navigator & {
        audioSession?: EventTarget & { state: string };
      }
    ).audioSession;
    let at = 0,
      position = 0,
      interrupted = false,
      active = !el.paused;
    const ctrl = new AbortController(),
      opts = { signal: ctrl.signal };
    el.addEventListener(
      "playing",
      () => {
        active = true;
        interrupted = false;
      },
      opts,
    );
    el.addEventListener(
      "pause",
      () => {
        if (!interrupted && !el.ended) {
          at = Date.now();
          position = el.currentTime;
        }
        if (
          session?.state === "interrupted" &&
          active &&
          !intentionalPause.current
        )
          interrupted = true;
        active = false;
      },
      opts,
    );
    el.addEventListener(
      "seeking",
      () => {
        at = 0;
      },
      opts,
    );
    el.addEventListener(
      "play",
      () => {
        const rewind = read<number>("pauseRewind", 0);
        if (
          at &&
          Date.now() - at >= 60000 &&
          Math.abs(el.currentTime - position) < 1 &&
          [5, 10, 15, 30].includes(rewind)
        )
          el.currentTime = Math.max(0, position - rewind);
        at = 0;
      },
      opts,
    );
    function recover() {
      if (!el || !interrupted || session?.state !== "active" || document.hidden)
        return;
      interrupted = false;
      if (
        el.paused &&
        !el.ended &&
        !el.error &&
        !intentionalPause.current &&
        !(sleepDeadline.current > 0 && Date.now() >= sleepDeadline.current)
      )
        void el.play().catch(() => notify(tr("Tap Play to continue")));
    }
    session?.addEventListener?.(
      "statechange",
      () => {
        if (session.state === "interrupted")
          interrupted = (interrupted || active) && !intentionalPause.current;
        else recover();
      },
      opts,
    );
    document.addEventListener("visibilitychange", recover, opts);
    return () => ctrl.abort();
  }, [id, media, listening, item.live]);
  useEffect(() => {
    if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined")
      return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: v.title,
      artist: v.by,
      album: chapter,
      artwork: [{ src: poster }],
    });
    return () => {
      navigator.mediaSession.metadata = null;
    };
  }, [id, v.title, v.by, poster, chapter]);
  const breakMessage = useClipTime(v, media, pauseIntentionally);

  const tools = usePlaybackTools(
    media,
    v.by,
    !!(source?.live || item.live),
    sections.chapters,
    retry,
    id,
    pauseIntentionally,
    notify,
  );
  const marked = saved.some((x) => x.id === id);
  useLayoutEffect(() => {
    if (!mini) window.scrollTo(0, 0);
  }, [mini, item.short]);
  useEffect(() => {
    const video = media.current!;
    if (!listening) cover(video.readyState < 2);
    const resume = switched.current;
    const retryState = retryAt.current;
    const restoreTime = retryState?.time;
    retryAt.current = undefined;
    qualityMenu(undefined);
    resolution(0);
    choose("auto");
    switched.current = null;
    let alive = true,
      engine = listening ? "Audio only" : "Native HLS",
      hls: import("hls.js").default | undefined;
    let started = false,
      progressed = 0,
      watched = 0,
      last = 0,
      lastSent = 0,
      lastSave = 0,
      sending = false;
    let watchdog = 0,
      foregroundCheck = 0;
    let probeAt: number | undefined,
      probeDue = 0;
    let suspended = false,
      failed = false,
      resuming = false,
      refreshing = false;
    let savedTime = 0,
      wasPaused = false;
    disconnect(!navigator.onLine);
    let offline = !navigator.onLine,
      waiting = false,
      frameHandle: number | undefined;
    let activeStream: Stream | undefined;
    const ios = iosPlayback() && !listening && !item.live;
    const excluded = new Set(retryState?.excluded);
    let companionKey: string | undefined;
    let pendingRecovery = !!retryState?.recovering;
    let pairedProgress = false;
    let recoverySeconds = 0,
      recoverySamples = 0;
    function resetEvidence() {
      recoverySeconds = recoverySamples = 0;
      pairedProgress = false;
    }
    function excludeFailed(companion = false) {
      if (!ios || !activeStream || activeStream.live || !navigator.onLine)
        return;
      const key = companion
        ? companionKey
        : (activeStream.file?.selected.key ?? "hls");
      if (key) excluded.add(key);
    }
    function slowDirect() {
      if (
        !activeStream?.file ||
        listening ||
        !retryAllowed.current ||
        !navigator.onLine ||
        activeStream.live ||
        item.live ||
        video.seeking ||
        refreshing ||
        failed
      )
        return false;
      const { selected } = activeStream.file;
      excludeFailed();
      rejectedFormat = selected.format;
      slowHeight = selected.height;
      discardPrepared(id);
      return true;
    }
    function guard() {
      clearTimeout(watchdog);
      if (suspended || document.hidden) return;
      watchdog = window.setTimeout(
        () => {
          if (
            !alive ||
            document.hidden ||
            suspended ||
            (started && video.paused)
          )
            return;
          if (!started && !ios && slowDirect()) {
            reportError("direct_start", video, resuming, engine);
            metrics.failures++;
            recover();
          } else {
            if (ios && !started && activeStream)
              reportError("direct_start", video, resuming, engine);
            broken("timeout");
          }
        },
        // A range seek may need a new CDN connection and a fresh buffer.
        // Reopening too early restarts that work from scratch.
        started
          ? activeStream?.file && !listening
            ? 20000
            : 8000
          : listening
            ? 10000
            : (activeStream?.file && retryAllowed.current) ||
                (ios && activeStream && !activeStream.live)
              ? 10000
              : 30000,
      );
    }
    guard();
    const tracker = watchHistory(user, id);
    historyStatus(
      guest ? "History on this device" : "Waiting for 10 seconds of playback",
    );
    const controller = new AbortController();
    const trace =
      !listening && !item.short
        ? backgroundTrace(video, () => engine, controller.signal)
        : undefined;
    const on = (event: string, handler: () => void) =>
      video.addEventListener(event, handler, { signal: controller.signal });
    fail("");
    say("loading");
    pause(true);
    for (const [event, name] of [
      ["seeking", "Seek"],
      ["waiting", "Waiting"],
      ["stalled", "Stalled"],
      ["error", "Media error"],
    ] as const)
      on(event, () => health.event(video, name));
    function snapshot() {
      const delta = metrics.sampleFrames(screen.current!);
      const { ahead } = bufferWindow(video);
      health.sample(
        video,
        ahead,
        listening || suspended || document.hidden ? undefined : delta,
      );
      report({
        buffer: Math.round(ahead),
        frames: metrics.frames,
        dropped: metrics.dropped,
        engine,
      });
    }
    let settled = 0;
    let seekingFrom: number | undefined;
    function savePosition(force = false, seekOnly = false) {
      if (
        !started ||
        video.seeking ||
        video.error ||
        failed ||
        video.duration <= 0 ||
        !Number.isFinite(video.currentTime) ||
        video.currentTime < 0 ||
        activeStream?.live ||
        item.live ||
        !Number.isFinite(video.duration) ||
        !video.currentTime
      )
        return;
      const t = video.currentTime;
      if (force || Date.now() - lastSave > 4000) {
        if (listening && item.podcast) saveListen(id, t, video.duration);
        else if (item.short)
          store("pos:" + id, { time: t, length: video.duration });
        else recordPosition(id, t, video.duration, seekingFrom);
        if (!item.short && !(listening && item.podcast) && video.duration > 0) {
          const previous = localList("resume");
          const keep =
            t >= 10 && t < video.duration - 10 && t / video.duration < 0.98;
          if (
            keep ? previous[0]?.id !== id : previous.some((x) => x.id === id)
          ) {
            const rest = previous.filter((x) => x.id !== id);
            saveSnapshot("resume", keep ? [item, ...rest].slice(0, 12) : rest);
          }
        }
        lastSave = Date.now();
      }
      if (
        seekOnly ||
        guest ||
        sending ||
        watched < 10 ||
        watched - lastSent < (lastSent ? (force ? 2 : 30) : 0)
      )
        return;
      sending = true;
      lastSent = watched;
      void tracker(t, () => alive)
        .then((sent) => {
          if (alive && sent !== undefined)
            historyStatus(
              sent ? "Progress sent to YouTube" : "Could not send progress",
            );
        })
        .finally(() => {
          sending = false;
        });
    }
    // A suspended media element may lose both its source and currentTime.
    function position() {
      if (
        (video.seeking || seekingFrom !== undefined || failed) &&
        checkpoint.current
      )
        return checkpoint.current;
      return (
        video.currentTime ||
        checkpoint.current ||
        savedTime ||
        last ||
        (listening ? audioStart.current : 0) ||
        restoreTime ||
        resume?.time ||
        0
      );
    }
    function returnToVideo(message: string) {
      if (!alive || refreshing) return;
      refreshing = true;
      clearTimeout(watchdog);
      cancelProbe();
      switched.current = {
        time: position(),
        paused:
          wasPaused || (!started && (!!resume?.paused || !!retryState?.paused)),
      };
      audioStart.current = undefined;
      retryAllowed.current = true;
      notify(message);
      listen(false);
    }
    let pendingReplacement: number | undefined;
    function cancelReplacement() {
      if (pendingReplacement === undefined) return;
      clearTimeout(pendingReplacement);
      pendingReplacement = undefined;
      refreshing = false;
      failed = false;
      retryAllowed.current = true;
    }
    let rejectedFormat: string | undefined;
    let slowHeight: number | undefined;
    function restart(replacement?: Stream, delay = 0) {
      retryAt.current = {
        delay,
        rejectedFormat,
        slowHeight,
        recovering: true,
        excluded: excluded.size ? excluded : undefined,
        replacement,
        time: position() || checkpoint.current,
        paused:
          wasPaused ||
          (sleepDeadline.current > 0 && Date.now() >= sleepDeadline.current),
      };
      again((n) => n + 1);
    }
    // A native HLS stall does not invalidate the current manifest. Leave the
    // element attached until a replacement is ready in case Safari catches up.
    function replaceStalledStream(previous: Stream) {
      const timer = window.setTimeout(() => finish(), 4500);
      pendingReplacement = timer;
      function finish(next?: Stream) {
        if (!alive || pendingReplacement !== timer) return;
        clearTimeout(timer);
        pendingReplacement = undefined;
        if (
          !next &&
          (video.error || mediaDeadline(previous, listening) <= Date.now())
        ) {
          refreshing = false;
          broken("resolve");
          return;
        }
        restart(next ?? previous);
      }
      void streamFor(id, true).then(finish, () => finish());
    }
    function recover(stalled = false, delay = 0, remotePlay = false) {
      if (
        !alive ||
        refreshing ||
        (!remotePlay && (suspended || document.hidden)) ||
        video.ended
      )
        return;
      if (!navigator.onLine) {
        savePosition(true);
        offline = true;
        failed = true;
        disconnect(true);
        fail(tr("You’re offline. Playback will retry when you reconnect."));
        say("");
        return;
      }
      refreshing = true;
      retryAllowed.current = false;
      clearTimeout(watchdog);
      cancelProbe();
      recoveries.current++;
      health.event(video, "Recovery");
      metrics.retry();
      if (stalled && !remotePlay) excludeFailed();
      if (
        stalled &&
        !excluded.size &&
        started &&
        activeStream &&
        !listening &&
        !(activeStream?.live || item.live) &&
        !hls &&
        !video.error &&
        mediaDeadline(activeStream, listening) > Date.now()
      ) {
        replaceStalledStream(activeStream);
      } else restart(undefined, delay);
    }
    let learned = false;
    function observeFormat(ok: boolean) {
      if (
        !activeStream ||
        listening ||
        activeStream?.live ||
        item.live ||
        !navigator.onLine ||
        suspended ||
        document.hidden
      )
        return;
      learn(activeStream.file?.selected.format ?? engine, ok);
    }
    function broken(
      code: "media" | "timeout" | "hls" | "play" | "resolve" = "media",
      companion?: HTMLAudioElement,
      status?: number,
    ) {
      clearTimeout(watchdog);
      if (alive && !refreshing && !failed) {
        const element = companion ?? video;
        // A network rejection may surface as an opaque code 4. Only label
        // it as HTTP 403 when the browser actually supplies that status.
        const denied =
          status === 403 || /\b403\b/.test(element.error?.message ?? "");
        // WebKit can reject a replacement manifest via play() before (or
        // instead of) firing error. The stall already spent the normal retry.
        const nativeRejection =
          !denied &&
          !!activeStream &&
          engine === "Native HLS" &&
          !activeStream.live &&
          !item.live &&
          (code === "media" || code === "play") &&
          // A fatal decoder error can leave WebKit permanently seeking.
          // Let the existing bounded fallback exclude that manifest too.
          (element.error?.code === 4 || (ios && element.error?.code === 3));
        const directFailure =
          (ios &&
            !!activeStream &&
            !activeStream.live &&
            !video.seeking &&
            (code === "media" || code === "play" || code === "timeout")) ||
          denied ||
          nativeRejection ||
          (!!activeStream?.file &&
            (!!companion ||
              code === "media" ||
              (code === "play" && !!element.error)));
        if (denied) metrics.denials++;
        else if (
          !companion &&
          (code === "media" || code === "hls") &&
          element.error?.code !== 2
        )
          observeFormat(false);
        if (
          directFailure ||
          code === "timeout" ||
          code === "play" ||
          code === "media"
        ) {
          excludeFailed(!!companion);
          if (activeStream && !listening)
            reportError(
              companion
                ? "track_audio"
                : engine === "Direct tracks"
                  ? "track_video"
                  : engine === "Direct file"
                    ? "track_combined"
                    : "track_hls",
              element,
              resuming,
              engine,
            );
        }
        if (directFailure) {
          discardPrepared(id);
          if (!companion && !listening)
            rejectedFormat = activeStream?.file?.selected.format;
        }
        if (
          directFailure ||
          ["resolve", "hls", "timeout"].includes(code) ||
          video.error?.code === 2
        )
          metrics.failures++;
        if (position() > 0) checkpoint.current = position();
        reportError(
          denied ? "cdn_denied" : code,
          element,
          resuming || suspended,
          engine,
        );
        failed = true;
        if (suspended || document.hidden) return;
        // Treat video, audio and play() errors from one source as a
        // single incident. Always ask for fresh metadata after dropping it.
        if (
          directFailure &&
          navigator.onLine &&
          mediaRefreshes.current < (nativeRejection && !ios ? 1 : 2)
        ) {
          const delay =
            mediaRefreshes.current++ === 0
              ? denied && activeStream?.file?.alternate
                ? 0
                : 350
              : 1500;
          return recover(false, delay);
        }
        if (
          (activeStream?.live || item.live) &&
          navigator.onLine &&
          mediaRefreshes.current < 2 &&
          (code === "hls" || code === "timeout" || video.error?.code === 2)
        )
          return recover(false, ++mediaRefreshes.current * 1200);
        const transient =
          !!companion ||
          code === "timeout" ||
          code === "hls" ||
          (code === "media" && [2, 4].includes(video.error?.code || 0));
        if (
          !navigator.onLine ||
          (!directFailure &&
            ((resuming && !listening) || (transient && retryAllowed.current)))
        )
          return recover(code === "timeout");
        if (listening)
          return returnToVideo("Audio couldn’t play. Returning to video.");
        if (pendingRecovery)
          reportError(
            "recovery_failed",
            activeStream ? element : undefined,
            resuming,
            engine,
          );
        metrics.startError = true;
        if (directFailure) video.pause();
        say("");
        fail(
          activeStream?.live || item.live
            ? "Direct live playback failed. The YouTube player shares this site’s origin and may show ads."
            : denied
              ? "The video server refused playback (403). Try again later."
              : code === "resolve"
                ? "Couldn’t load the stream. Retry or open in Safari."
                : "This stream couldn’t play. Retry or open in Safari.",
        );
        pause(true);
      }
    }
    on("resize", () => resolution(screen.current?.videoHeight || 0));
    function metadata() {
      resolution(screen.current?.videoHeight || 0);
      if (
        !(activeStream?.live || item.live) &&
        restoreTime !== undefined &&
        Number.isFinite(video.duration)
      ) {
        video.currentTime = Math.min(restoreTime, video.duration);
        snapshot();
        return;
      }
      if (
        resume &&
        !(activeStream?.live || item.live) &&
        Number.isFinite(video.duration)
      ) {
        video.currentTime = Math.min(resume.time, video.duration);
        snapshot();
        return;
      }
      if (
        previewTime !== undefined &&
        !(activeStream?.live || item.live) &&
        Number.isFinite(video.duration)
      ) {
        if (
          metrics.reused !== "preview" ||
          Math.abs(video.currentTime - previewTime) > 0.5
        )
          video.currentTime = Math.min(previewTime, video.duration);
        snapshot();
        return;
      }
      const podcast = !!item.podcast && listening;
      const pos = podcast
        ? listenPosition(id)
        : read<Position | null>("pos:" + id, null);
      const remote = podcast ? 0 : (item.progress * video.duration) / 100;
      const t = pos?.time ?? remote;
      if (
        !guest &&
        !item.short &&
        !item.live &&
        pos &&
        remote >= 10 &&
        remote < video.duration - 10 &&
        Math.abs(remote - t) > 30
      )
        resolvePosition(remote);
      if (
        !(activeStream?.live || item.live) &&
        !item.short &&
        Number.isFinite(video.duration) &&
        t >= 10 &&
        t < video.duration - 10
      )
        video.currentTime = Math.max(
          0,
          t - (listening ? read<number>("podcastRewind", 0) : 0),
        );
      snapshot();
    }
    on("loadedmetadata", () => {
      if (!listening)
        metrics.metadataMs ??= Math.round(
          performance.now() - metrics.selectedAt,
        );
      metadata();
    });
    let recorded = false;
    let countedShort = false;
    function playing() {
      if (video.paused && intentionalPause.current) return;
      health.event(video, "Playing");
      if (item.short && !countedShort) {
        countedShort = true;
        markShort(id);
      }
      // Restore only a lost automatic category. Never take over an
      // interrupted session or an explicitly selected recording category.
      const session = lockSession.current;
      if (
        session &&
        !document.hidden &&
        session.type === "auto" &&
        session.state !== "interrupted"
      ) {
        try {
          session.type = "playback";
        } catch {
          /* Optional on WebKit. */
        }
      }
      intentionalPause.current = false;
      stoppedForSleep.current = false;
      earlyPause.current = 0;
      trace?.playing();
      if (guest && !recorded) {
        recorded = true;
        store(
          "history",
          [
            item,
            ...read<Video[]>("history", []).filter((v) => v.id !== item.id),
          ].slice(0, 100),
        );
      }

      cancelReplacement();
      failed = false;
      wasPaused = false;
      waiting = false;
      if (
        metrics.firstPlay === undefined &&
        !metrics.prepared &&
        !metrics.reused &&
        !metrics.recoveries &&
        !listening &&
        !activeStream?.live &&
        !item.live &&
        !resume &&
        !retryState
      )
        observeStart(
          activeStream?.file?.selected.format ?? engine,
          performance.now() - metrics.selectedAt,
        );
      metrics.playing();
      clearTimeout(watchdog);
      say("");
      fail("");
      started = true;
      if (video.seeking) guard();
      pause(false);
      snapshot();
    }
    on("playing", playing);
    let gapTimer = 0,
      lastBridge = -Infinity;
    function cancelGap() {
      clearTimeout(gapTimer);
    }
    function checkGap(second = false) {
      if (
        !started ||
        listening ||
        item.live ||
        item.short ||
        activeStream?.live ||
        engine !== "Native HLS" ||
        !Number.isFinite(video.duration)
      )
        return;
      const at = video.currentTime;
      if (at < 1 || Math.abs(at - lastBridge) < 2) return;
      cancelGap();
      gapTimer = window.setTimeout(
        () => {
          if (
            !alive ||
            !waiting ||
            failed ||
            refreshing ||
            suspended ||
            document.hidden ||
            video.paused ||
            video.ended ||
            video.seeking ||
            video.error ||
            video.currentTime !== at ||
            !video.playbackRate
          )
            return;
          const { bridge } = bufferWindow(video);
          if (bridge === undefined) {
            // A segment can finish downloading after the first check. One
            // bounded recheck, with the original watchdog left untouched.
            if (!second) checkGap(true);
            return;
          }
          try {
            video.currentTime = bridge;
            lastBridge = bridge;
            health.event(video, "Gap crossed");
          } catch {
            /* The existing watchdog still owns recovery. */
          }
        },
        second ? 1100 : 900,
      );
    }
    for (const event of ["pause", "seeking", "playing", "ended", "error"])
      on(event, cancelGap);
    on("waiting", () => {
      resetEvidence();
      trace?.add("waiting");
      if (!video.seeking && !video.paused) {
        if (!waiting) {
          guard();
          checkGap();
        }
        waiting = true;
        metrics.wait();
        say("loading");
        snapshot();
      }
    });
    on("seeked", () => {
      if (!video.seeking && !video.error && !failed) pendingPlay?.rebase();
      if (
        !suspended &&
        !failed &&
        !video.error &&
        !video.seeking &&
        video.readyState >= 2
      ) {
        if (!item.short && !(listening && item.podcast))
          savePosition(true, true);
        settled = video.currentTime;
        last = settled;
      }
      seekingFrom = undefined;
      if (
        !failed &&
        !video.error &&
        !suspended &&
        video.readyState >= 1 &&
        Number.isFinite(video.currentTime)
      )
        checkpoint.current = video.currentTime;
      if (
        item.short &&
        video.loop &&
        video.readyState >= 3 &&
        !video.paused &&
        !failed
      ) {
        waiting = false;
        metrics.stopWaiting();
        say("");
      }
      if (listening && !video.seeking) audioStart.current = undefined;
      if (started && !video.paused) {
        if (video.readyState < 3 || waiting) guard();
        else clearTimeout(watchdog);
      }
    });
    on("seeking", () => {
      resetEvidence();
      if (started) cancelProbe();
      if (started && settled >= 10) seekingFrom ??= settled;
      // A native loop can enter waiting before seeked without a new playing event.
      if (
        item.short &&
        video.loop &&
        video.currentTime < 0.25 &&
        !video.paused
      ) {
        waiting = false;
        if (video.readyState >= 2) say("");
      }
      // Restoring the position can stall without a seeked or playing event.
      if (started && !video.paused) guard();
      metrics.stopWaiting();
    });
    function eligibility(allowPaused = false): BackgroundStep {
      if (suspended) return "suspended";
      if (!lockEnabled.current && !listening) return "disabled";
      if (!lockSession.current) return "no_session";
      if (lockSession.current.state === "interrupted") return "interrupted";
      if (!started) return "starting";
      if (
        intentionalPause.current ||
        (!allowPaused && (wasPaused || video.paused))
      )
        return "paused";
      if (video.ended) return "ended";
      if (video.seeking) return "seeking";
      if (waiting) return "waiting";
      if (video.muted || video.volume <= 0) return "silent";
      return "armed";
    }
    let pendingPosition: number | undefined;
    function savePause() {
      clearTimeout(pendingPosition);
      pendingPosition = undefined;
      savePosition(true);
    }
    on("pause", () => {
      // A queued pause event may arrive after a newer Play has succeeded.
      if (pendingPlay && !video.paused && !video.error) return;
      health.event(video, "Pause");
      resetEvidence();
      const pauseAt = performance.now();
      // WebKit can pause inline video before it announces that the page is
      // hidden. Only remember a transition from active playback, never a
      // pause requested by the app, sleep timer or Media Session controls.
      if (
        !wasPaused &&
        video.paused &&
        eligibility(true) === "armed" &&
        !refreshing &&
        !failed &&
        !video.error
      ) {
        earlyPause.current = Date.now() + lockGraceMs;
      }
      const deadline = lockWindow.current;
      lockWindow.current = 0;
      if (!video.error) cancelRemote();
      if (!video.error) cancelReplacement();
      waiting = false;
      metrics.stopWaiting();
      clearTimeout(watchdog);
      if (!video.error && (!suspended || video.readyState >= 2)) {
        wasPaused = true;
        cancelProbe();
      }
      pause(true);
      say("");
      continuePlayback(deadline, pauseAt);
      if (earlyPause.current) {
        clearTimeout(pendingPosition);
        pendingPosition = window.setTimeout(savePause, lockGraceMs);
      } else savePause();
    });
    function continuePlayback(deadline: number, pauseAt?: number) {
      // iOS may pause audible inline video as the screen locks. Only try
      // once, on that transition, without changing the source or position.
      const now = Date.now();
      function decision(): BackgroundStep {
        if (!deadline) return "no_window";
        if (now > deadline) return "late";
        if (!document.hidden) return "visible";
        if (!video.paused) return "not_paused";
        if (lockSession.current?.type !== "playback") return "session_changed";
        if (lockSession.current.state === "interrupted") return "interrupted";
        if (video.ended) return "ended";
        if (video.error) return "media_error";
        if (video.muted || video.volume <= 0) return "silent";
        if (refreshing) return "refreshing";
        if (failed) return "failed";
        if (sleepDeadline.current > 0 && sleepDeadline.current <= now)
          return "sleep";
        return "attempt";
      }
      const result = decision();
      if (pauseAt === undefined) trace?.add(result);
      else trace?.pause(result, pauseAt);
      if (result === "attempt") {
        const request = ++playRequest.current;
        trace?.attempt();
        void video.play().then(
          () => {
            if (alive && request === playRequest.current)
              trace?.add("resolved");
          },
          (error: Error) => {
            if (alive && request === playRequest.current) {
              trace?.cancelAttempt();
              trace?.add(
                error.name === "AbortError"
                  ? "aborted"
                  : error.name === "NotAllowedError"
                    ? "denied"
                    : "rejected",
              );
            }
            if (
              alive &&
              request === playRequest.current &&
              video.paused &&
              error.name !== "AbortError"
            )
              reportError("lock_resume", video, true, engine);
          },
        );
      }
    }
    on("ended", () => {
      trace?.add("ended");
      cancelReplacement();
      metrics.stopWaiting();
      pause(true);
      savePosition(true);
    });
    on("error", () => {
      trace?.add("media_error");
      broken("media");
    });
    on("timeupdate", () => {
      trace?.progress();
      if (
        started &&
        !failed &&
        !video.error &&
        !video.seeking &&
        seekingFrom === undefined
      )
        settled = video.currentTime;
      if (
        !video.seeking &&
        !failed &&
        !video.error &&
        video.currentTime > 0 &&
        Number.isFinite(video.currentTime)
      )
        checkpoint.current = video.currentTime;
      if (!video.seeking && (suspended || resuming) && video.currentTime > 0)
        savedTime = video.currentTime;
      if (listening && started && !video.seeking && video.currentTime > 0)
        audioStart.current = undefined;
      const dt = video.currentTime - last;
      if (started && dt > 0 && dt < 3 && !video.seeking && seekingFrom === undefined &&
          !video.paused && !failed && !video.error && !suspended && !document.hidden)
        health.progress();
      last = video.currentTime;
      if (dt < 0 || dt >= 3 || video.seeking) resetEvidence();
      // Delayed timeupdates can span several seconds. End a wait without
      // counting the missing interval as watched or treating a seek as progress.
      if (
        started &&
        dt >= 3 &&
        !video.seeking &&
        seekingFrom === undefined &&
        !video.paused &&
        !failed &&
        !video.error &&
        !suspended &&
        !document.hidden &&
        video.readyState >= 3 &&
        (waiting || resuming)
      ) {
        waiting = resuming = false;
        metrics.stopWaiting();
        cancelGap();
        cancelProbe();
        clearTimeout(watchdog);
        say("");
        health.event(video, "Progress resumed");
      }
      if (started && !video.seeking && dt > 0 && dt < 3) {
        frozenSince = performance.now();
        if (!video.paused) {
          if (pendingReplacement !== undefined && video.readyState >= 3)
            playing();
          progressed += dt;
          learnTime(dt);
          if (
            pendingRecovery &&
            !waiting &&
            !video.seeking &&
            seekingFrom === undefined &&
            video.readyState >= 2
          ) {
            recoverySeconds += dt;
            recoverySamples++;
          }
          if (
            pendingRecovery &&
            recoverySeconds >= 2 &&
            recoverySamples >= 3 &&
            !failed &&
            !refreshing &&
            !waiting &&
            !video.error &&
            video.readyState >= 2 &&
            (engine !== "Direct tracks" || pairedProgress)
          ) {
            pendingRecovery = false;
            health.event(video, "Recovery confirmed");
            reportError("recovery_playing", video, resuming, engine);
          }
          if (progressed >= 5 && !learned) {
            learned = true;
            observeFormat(true);
          }
          if (progressed >= 20) {
            retryAllowed.current = true;
            mediaRefreshes.current = 0;
            excluded.clear();
          }
          if (!document.hidden) metrics.played += dt;
        }
        if ((resuming || waiting) && !suspended && !video.paused) {
          waiting = false;
          metrics.stopWaiting();
          resuming = false;
          cancelProbe();
          clearTimeout(watchdog);
          say("");
        }
        watched += dt;
        savePosition();
      }
    });
    // A user-initiated Media Session action can arrive while the normal
    // foreground watchdog is suspended. Allow one recovery for that action.
    let remoteTimer: number | undefined;
    let pendingPlay:
      | { due: number; check: () => void; rebase: () => void }
      | undefined;
    function cancelRemote() {
      clearTimeout(remoteTimer);
      remoteTimer = undefined;
      pendingPlay = undefined;
    }
    // A single timeupdate can be a seek or the last buffered frame. Sample
    // the clock a second time before retiring the user's Play request.
    function watchPlay(request: number, system: boolean) {
      let before = video.currentTime;
      let confirming = false;
      // A foreground check may run before WebKit drains expired timers.
      // Only the most recently scheduled observation owns the next decision.
      function schedule(delay: number) {
        clearTimeout(remoteTimer);
        const observation = {
          due: Date.now() + delay,
          check: () => {
            if (pendingPlay !== observation) return;
            clearTimeout(remoteTimer);
            check();
          },
          rebase: () => {
            before = video.currentTime;
            confirming = false;
            resetEvidence();
            schedule(5000);
          },
        };
        pendingPlay = observation;
        remoteTimer = window.setTimeout(observation.check, delay);
      }
      function check() {
        if (
          !alive ||
          refreshing ||
          request !== playRequest.current ||
          video.ended ||
          (!system && (suspended || document.hidden))
        )
          return cancelRemote();
        // The seek watchdog owns an unfinished seek. Restart the Play
        // observations from the confirmed target when seeked arrives.
        if (video.seeking || seekingFrom !== undefined) return;
        if (!video.paused && video.currentTime > before) {
          if (
            confirming &&
            (engine !== "Direct tracks" || pairedProgress || suspended)
          ) {
            health.event(video, "Playback confirmed");
            return cancelRemote();
          }
          if (!confirming) {
            confirming = true;
            pairedProgress = false;
            before = video.currentTime;
            schedule(3000);
            return;
          }
        }
        cancelRemote();
        health.event(video, "Play stalled");
        reportError(
          system ? "remote_stall" : "control_stall",
          video,
          true,
          engine,
        );
        wasPaused = false;
        recover(false, 0, system);
      }
      schedule(5000);
    }
    function checkPause(request: number) {
      if (video.paused) {
        pause(true);
        return;
      }
      remoteTimer = window.setTimeout(() => {
        if (
          !alive ||
          request !== playRequest.current ||
          refreshing ||
          video.ended
        )
          return;
        if (video.paused) {
          pause(true);
          return;
        }
        health.event(video, "Pause failed");
        reportError("control_pause", video, false, engine);
        wasPaused = true;
        recover(false, 0, true);
      }, 350);
    }
    remote.current = {
      cancel: cancelRemote,
      manual(request, play) {
        health.event(video, play ? "In-app Play" : "In-app Pause");
        trace?.cancelAttempt();
        cancelRemote();
        cancelReplacement();
        cancelProbe();
        wasPaused = !play;
        if (play) {
          intentionalPause.current = false;
          resetEvidence();
          watchPlay(request, false);
        } else {
          pauseIntentionally(video);
          checkPause(request);
        }
      },
      pause() {
        trace?.cancelAttempt();
        health.event(video, "System Pause");
        trace?.add("remote_pause");
        lockWindow.current = 0;
        cancelRemote();
        cancelReplacement();
        cancelProbe();
        wasPaused = true;
        const request = ++playRequest.current;
        pauseIntentionally(video);
        checkPause(request);
      },
      play() {
        earlyPause.current = 0;
        health.event(video, "System Play");
        trace?.remotePlay();
        lockWindow.current = 0;
        cancelRemote();
        cancelReplacement();
        cancelProbe();
        resetEvidence();
        wasPaused = false;
        intentionalPause.current = false;
        const request = ++playRequest.current;
        function current() {
          return (
            alive &&
            !refreshing &&
            request === playRequest.current &&
            remoteTimer !== undefined &&
            !video.ended
          );
        }
        function retry(code: "remote_play" | "remote_stall") {
          if (!current()) return;
          cancelRemote();
          reportError(code, video, true, engine);
          recover(false, 0, true);
        }
        watchPlay(request, true);
        if (
          video.error ||
          (started &&
            activeStream &&
            video.readyState < 3 &&
            !(activeStream.live || item.live) &&
            mediaDeadline(activeStream, listening) <= Date.now())
        ) {
          retry("remote_play");
          return;
        }
        // Keep the first call synchronous with the system's Play gesture.
        void video.play().catch((error: Error) => {
          if (!current()) return;
          if (error.name === "NotAllowedError") {
            cancelRemote();
            health.event(video, "Play blocked");
            reportError("remote_denied", video, true, engine);
            pause(true);
            say("Play");
          } else retry("remote_play");
        });
      },
    };
    let hadResource = false;
    function background(earlyDeadline = 0) {
      if (pendingReplacement !== undefined) {
        cancelReplacement();
        failed = true;
      }
      if (suspended) return;
      metrics.stopWaiting();
      hadResource = video.readyState >= 1;
      cancelGap();
      health.event(video, "Background");
      suspended = true;
      resuming = false;
      clearTimeout(watchdog);
      cancelProbe();
      wasPaused =
        video.paused && (started || !!resume?.paused || !!retryState?.paused);
      savedTime = position();
      if (earlyDeadline) continuePlayback(earlyDeadline);
      // A hide followed immediately by pause should checkpoint only once.
      // Let the pause event issue play() before synchronous storage work.
      if (lockWindow.current) {
        clearTimeout(pendingPosition);
        pendingPosition = window.setTimeout(savePause, lockGraceMs);
      } else savePause();
    }
    // A resumed native stream can keep its last frame while fetching indefinitely.
    function starvedResume() {
      return (
        resuming &&
        started &&
        engine === "Native HLS" &&
        !item.live &&
        !activeStream?.live &&
        !video.seeking &&
        video.readyState === 2 &&
        video.networkState === 2 &&
        retryAllowed.current
      );
    }
    function cancelProbe() {
      clearTimeout(foregroundCheck);
      probeAt = undefined;
    }
    function probe(delay = 4000, early = false) {
      // A repeated stall at the same clock reading must not postpone recovery.
      const due = performance.now() + delay;
      if (probeAt === video.currentTime && probeDue <= due) return;
      cancelProbe();
      const before = video.currentTime;
      probeAt = before;
      probeDue = due;
      foregroundCheck = window.setTimeout(() => {
        probeAt = undefined;
        if (
          !alive ||
          document.hidden ||
          suspended ||
          video.ended ||
          (video.paused && started)
        )
          return;
        if (video.currentTime !== before) {
          if (!video.seeking && video.readyState >= 3) {
            clearTimeout(watchdog);
            say("");
          }
          resuming = false;
          return;
        }
        // Keep the normal grace period if the buffer recovered before our check.
        if (early && !starvedResume()) return probe(4000 - delay);
        if (!video.seeking) {
          health.event(video, "Clock stopped");
          reportError("frozen", video, true, engine);
          recover(true);
        } else guard();
      }, delay);
    }
    function foreground() {
      if (!suspended || document.hidden) return;
      health.event(video, "Foreground");
      // Do not attribute suspended time or background rendering to this interval.
      sampled = -1;
      frozenSince = performance.now();
      metrics.sampleFrames(screen.current!);
      trace?.finish();
      suspended = false;
      if (video.ended) return;
      resuming = true;
      if (offline && navigator.onLine) {
        offline = false;
        disconnect(false);
        retryAllowed.current = true;
      }
      // A suspended timer can resume much later than its deadline. Check
      // the media clock now, before rearming the foreground watchdog.
      if (pendingPlay && Date.now() >= pendingPlay.due) {
        pendingPlay.check();
        if (refreshing) return;
      }
      // WebKit can evict a suspended media resource without an error event.
      // Preserve a deliberate pause, including a lock-screen pause.
      if (
        hadResource &&
        video.readyState === 0 &&
        video.networkState === HTMLMediaElement.NETWORK_EMPTY &&
        !video.currentSrc &&
        !video.srcObject &&
        !hls &&
        activeStream
      ) {
        return recover();
      }
      if (failed || video.error) {
        if (video.error) discardPrepared(id);
        return recover(!video.error);
      }
      // A waiting player can spend the entire watchdog interval on expired
      // URLs. Preserve healthy playback, including already buffered frames.
      if (
        activeStream &&
        video.readyState < 3 &&
        !(activeStream?.live || item.live) &&
        mediaDeadline(activeStream, listening) <= Date.now() &&
        retryAllowed.current
      ) {
        discardPrepared(id);
        return recover();
      }
      pause(video.paused);
      if (video.paused && (started || resume?.paused || retryState?.paused)) {
        say("Play");
        return;
      }
      if (video.readyState < 3 || !started) {
        say("loading");
        guard();
      }
      probe();
    }
    on("play", () => {
      if (suspended || document.hidden) return;
      if (listening && !started) guard();
      const manualResume =
        wasPaused &&
        started &&
        !listening &&
        engine === "Native HLS" &&
        !item.live &&
        !activeStream?.live &&
        !video.seeking &&
        !failed &&
        retryAllowed.current;
      wasPaused = false;
      if (starvedResume()) probe(1800, true);
      else if (resuming || manualResume) probe();
    });
    // Safari can switch networks without a NetworkInformation event.
    // Probe a stalled clock before replacing a healthy buffered stream.
    on("stalled", () => {
      if (
        started &&
        !document.hidden &&
        !suspended &&
        !video.paused &&
        !video.seeking &&
        !refreshing &&
        !failed &&
        !waiting &&
        retryAllowed.current &&
        !starvedResume()
      )
        probe();
    });
    function networkChanged() {
      if (!alive || document.hidden || suspended || video.ended) return;
      if (failed || video.error) {
        if (retryAllowed.current) recover();
        return;
      }
      if (intentionalPause.current || video.seeking || refreshing) return;
      // A handoff can strand the first request before metadata. Allow a
      // healthy decoder to finish if data arrives during the grace period.
      if (
        !started &&
        activeStream &&
        !video.readyState &&
        retryAllowed.current
      ) {
        cancelProbe();
        foregroundCheck = window.setTimeout(() => {
          if (
            alive &&
            !started &&
            !video.readyState &&
            !video.ended &&
            !video.seeking &&
            !intentionalPause.current &&
            !document.hidden &&
            !suspended &&
            navigator.onLine &&
            retryAllowed.current
          )
            recover();
        }, 6000);
        return;
      }
      if (started && !video.paused && !video.seeking)
        probe(waiting && video.readyState < 3 ? 1800 : 4000);
    }
    const options = { signal: controller.signal };
    window.addEventListener(
      "offline",
      () => {
        health.event(video, "Offline");
        savePosition(true);
        offline = true;
        disconnect(true);
      },
      options,
    );
    window.addEventListener(
      "online",
      () => {
        if (offline) {
          health.event(video, "Online");
          offline = false;
          disconnect(false);
          // One fresh recovery budget per actual reconnect, even after
          // an earlier automatic retry failed on the old connection.
          retryAllowed.current = true;
          networkChanged();
        }
      },
      options,
    );
    connection?.addEventListener("change", networkChanged, options);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (!document.hidden) {
          earlyPause.current = 0;
          lockWindow.current = 0;
          foreground();
          return;
        }
        const hiddenAt = performance.now();
        const deadline = earlyPause.current;
        earlyPause.current = 0;
        const early = deadline > 0 && video.paused && Date.now() <= deadline;
        const reason = eligibility(early);
        if (reason === "armed" && !early)
          lockWindow.current = Date.now() + lockGraceMs;
        trace?.begin(reason, hiddenAt);
        background(reason === "armed" && early ? deadline : 0);
      },
      { ...options, capture: true },
    );
    window.addEventListener(
      "pagehide",
      () => {
        earlyPause.current = 0;
        if (pendingPosition !== undefined) savePause();
        trace?.pagehide();
        lockWindow.current = 0;
        background();
      },
      options,
    );
    window.addEventListener("pageshow", foreground, options);
    if (document.hidden) background();
    // A media clock can stop without a waiting or error event.
    let sampled = -1,
      frozenSince = 0;
    const timer = setInterval(() => {
      if (!suspended && !video.paused && !document.hidden) snapshot();
      if (
        !started ||
        failed ||
        suspended ||
        refreshing ||
        resuming ||
        (waiting &&
          !(
            activeStream?.file &&
            !listening &&
            bufferWindow(video).ahead >= 3
          )) ||
        video.paused ||
        video.ended ||
        video.seeking ||
        document.hidden ||
        !video.playbackRate ||
        video.currentTime !== sampled
      ) {
        sampled = video.currentTime;
        frozenSince = performance.now();
        return;
      }
      if (
        performance.now() - frozenSince >= 6000 &&
        bufferWindow(video).ahead >= 3 &&
        slowDirect()
      ) {
        health.event(video, "Clock stopped");
        reportError("buffered_freeze", video, resuming, engine);
        recover();
        return;
      }
      if (
        performance.now() - frozenSince >=
        (activeStream?.file && !listening ? 20000 : 9000)
      ) {
        health.event(video, "Clock stopped");
        broken("timeout");
      }
    }, 3000);
    async function start() {
      const reused = warm.current;
      metrics.startFrames(screen.current!);
      warm.current = undefined;
      let stream =
        reused?.stream ??
        retryState?.replacement ??
        (resume && source && mediaDeadline(source, listening) > Date.now()
          ? source
          : await streamFor(
              id,
              !!retryState || !!resume,
              retryState?.excluded,
            ));
      // iOS filters failed tracks in the fresh lookup. Other engines keep
      // their existing same-resolution format fallback.
      const file = stream.file;
      if (
        !ios &&
        file &&
        retryState?.slowHeight === file.selected.height &&
        retryState.rejectedFormat === file.selected.format
      ) {
        // Only use fresh signed URLs. Keep the requested resolution when
        // another decoder is available, otherwise step down for this play.
        const fallback =
          file.alternate ??
          file.variants.filter((v) => v.height < file.selected.height).at(-1);
        if (fallback)
          stream = {
            ...stream,
            url: fallback.url,
            file: { ...file, selected: fallback, alternate: undefined },
          };
      } else if (
        !ios &&
        file?.alternate &&
        file.selected.format === retryState?.rejectedFormat
      ) {
        stream = {
          ...stream,
          url: file.alternate.url,
          file: { ...file, selected: file.alternate, alternate: file.selected },
        };
      }
      const { url, language, audioURL } = stream;
      if (!alive) return;
      if (metrics.apiMs === undefined) {
        metrics.resolved();
        metrics.apiMs = stream.apiMs;
        metrics.prepared = !!reused || stream.prepared;
        metrics.reused = reused?.kind;
      }
      if (!listening) {
        const revealFrame = () => {
          video.removeEventListener("timeupdate", ready);
          cover(false);
        };
        const ready = () => {
          if (alive && video.readyState >= 2) revealFrame();
        };
        // A paused restore may have data but no compositor callback.
        video.addEventListener(
          "loadeddata",
          () => {
            if (!screen.current?.requestVideoFrameCallback || video.paused)
              ready();
          },
          { signal: controller.signal },
        );
        video.addEventListener("timeupdate", ready, {
          signal: controller.signal,
        });
        frameHandle = screen.current?.requestVideoFrameCallback?.(() => {
          if (alive) {
            revealFrame();
            metrics.frame();
            snapshot();
          }
        });
      }
      activeStream = stream;
      rememberSource(stream);
      setAudio(undefined);
      const owner = stream.channel || creator;
      const tracks = audioController(
        audioChoice,
        setAudio,
        language,
        defaults(owner).audio,
      );
      if (listening) {
        if (!audioURL)
          return returnToVideo("No direct audio track. Returning to video.");
        video.src = audioURL;
      } else if (stream.file) {
        const { selected, variants, tracks: available } = stream.file;
        engine = selected.combined ? "Direct file" : "Direct tracks";
        guard();
        if (!reused) video.src = url;
        if (!selected.combined) {
          companionKey = available[0].key;
          const select = pairAudio(
            video,
            available[0].url,
            controller.signal,
            (audio) => {
              broken("media", audio);
              if (!refreshing) video.pause();
            },
            (code, audio) => {
              resetEvidence();
              health.event(
                video,
                code === "audio_drift" ? "Audio drift" : "Audio interrupted",
              );
              if (code !== "audio_drift") pendingRecovery = true;
              reportError(code, audio, resuming, engine);
            },
            () => {
              pairedProgress = true;
            },
            ios && !!item.short,
          );
          tracks.direct(available, (i) => {
            companionKey = available[i].key;
            pairedProgress = false;
            select(available[i].url);
          });
        }
        const preferred = qualityPreference(owner);
        choose(
          Number(preferred) &&
            !variants.some((v) => v.height === Number(preferred))
            ? String(selected.height)
            : preferred,
        );
        qualityMenu({
          heights: variants.map((v) => v.height),
          select() {
            if (!alive) return;
            retryAt.current = { time: position(), paused: video.paused };
            again((n) => n + 1);
          },
        });
      } else if (supportsMedia(video)) {
        tracks.native(screen.current!, controller.signal);
        if (ios) guard();
        if (!reused) video.src = url;
      } else {
        const { default: Hls } = await import("hls.js");
        if (!alive) return;
        if (!Hls.isSupported()) return broken("hls");
        engine = "hls.js";
        hls =
          reused?.hls ??
          new Hls({
            backBufferLength: 30,
            ...(qualityPreference(owner) === "auto"
              ? { startLevel: 0, capLevelToPlayerSize: true }
              : {}),
          });
        if (reused) {
          Object.assign(hls.config, {
            backBufferLength: 30,
            maxBufferLength: 30,
            maxMaxBufferLength: 600,
          });
          hls.capLevelToPlayerSize = false;
          tracks.hls(hls);
        }
        function applyQuality() {
          if (!alive || !hls || !hls.levels.length) return;
          const options = qualityOptions(hls);
          qualityMenu(options);
          const pref = qualityPreference(owner);
          const value =
            ["auto", "save", "high"].includes(pref) ||
            options.heights.includes(Number(pref))
              ? pref
              : "auto";
          choose(value);
          options.select(value);
        }
        hls.on(Hls.Events.MANIFEST_PARSED, applyQuality);
        connection?.addEventListener("change", applyQuality, {
          signal: controller.signal,
        });
        if (reused) applyQuality();
        hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => {
          if (alive && hls) tracks.hls(hls);
        });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) broken("hls", undefined, data.response?.code);
        });
        if (!reused) {
          hls.attachMedia(video);
          hls.loadSource(url);
        }
      }
      if (reused) {
        resolution(screen.current?.videoHeight || 0);
        if (
          reused.kind === "preview" &&
          previewTime === undefined &&
          video.readyState >= 1
        )
          metadata();
        last = video.currentTime;
        snapshot();
      }
      video.defaultPlaybackRate = video.playbackRate = speed.current;
      if (
        stoppedForSleep.current ||
        (sleepDeadline.current > 0 && Date.now() >= sleepDeadline.current) ||
        resume?.paused ||
        retryState?.paused
      ) {
        clearTimeout(watchdog);
        say("Play");
        pause(true);
        return;
      }
      const initialRequest = playRequest.current;
      try {
        // A playing preview already has a decoded frame. Avoid waiting for a
        // redundant play promise, but restart if WebKit paused it on transfer.
        if (!reused || video.paused || video.readyState < 3) await video.play();
        if (alive && reused && !started && !video.paused) playing();
      } catch (e) {
        if (
          !alive ||
          refreshing ||
          failed ||
          initialRequest !== playRequest.current
        )
          return;
        if (["NotAllowedError", "AbortError"].includes((e as Error).name)) {
          clearTimeout(watchdog);
          if (pendingRecovery && (e as Error).name === "NotAllowedError")
            reportError("recovery_gesture", video, resuming, engine);
          say("Play");
        } else if (
          activeStream?.file &&
          (e as Error).name === "NotSupportedError"
        ) {
          broken("media");
        } else broken("play");
      }
    }
    const begin = () => void start().catch(() => broken("resolve"));
    const delayed = retryState?.delay
      ? window.setTimeout(begin, retryState.delay)
      : undefined;
    if (!retryState?.delay) begin();
    return () => {
      savePause();
      alive = false;
      trace?.finish(true);
      earlyPause.current = 0;
      lockWindow.current = 0;
      clearTimeout(delayed);
      cancelReplacement();
      metrics.sampleFrames(screen.current!);
      metrics.stopWaiting();
      if (frameHandle !== undefined)
        (video as HTMLVideoElement).cancelVideoFrameCallback?.(frameHandle);
      cancelRemote();
      remote.current = null;
      playRequest.current++;
      cancelProbe();
      clearTimeout(watchdog);
      controller.abort();
      cancelGap();
      clearInterval(timer);
      hls?.destroy();
      video.pause();
      video.removeAttribute("src");
      video.load();
    };
  }, [id, user, retry, media]);
  useEffect(() => {
    let active = true;
    const requested = performance.now();
    const applyRating = beginRatingRead(user, id);
    void watch(user, id)
      .then((data) => {
        if (active) {
          metrics.detailsMs = Math.round(performance.now() - requested);
          if (item.short && data.title)
            rememberTitle(id, data.title, data.channel, data.by);
          if (data.rating) applyRating(data.rating);
          set(data);
        }
      })
      .catch(() => {
        if (active) {
          metrics.failures++;
          reportError("details");
        }
      });
    return () => {
      active = false;
    };
  }, [id, user]);
  const knownChannel = /^UC[-\w]{22}$/.test(v.channel);
  const exempt = knownChannel && exceptions.includes(v.channel);
  const [overrides, override] = useState(channelRules);
  const effectiveRules = useMemo(
    () =>
      overrides[v.channel] ? { ...rules, ...overrides[v.channel] } : rules,
    [rules, overrides, v.channel],
  );
  const resolvingChannel =
    (exceptions.length > 0 || Object.keys(overrides).length > 0) &&
    !knownChannel &&
    !details;
  useEffect(() => {
    const video = media.current!;
    countdown(undefined);
    prompt(undefined);
    mark({ parts: [] });
    if (
      mode === "Off" ||
      source?.live ||
      item.live ||
      exempt ||
      resolvingChannel
    ) {
      lookupStatus(
        exempt
          ? "Off for this channel"
          : resolvingChannel
            ? "Checking channel…"
            : source?.live || item.live
              ? "Live video"
              : "Off",
      );
      return;
    }
    const controller = new AbortController();
    let parts: Segment[] = [],
      timer = 0,
      manualLoopSkip = false,
      last: Segment | undefined;
    lookupStatus("Checking…");
    function inspect() {
      if (video.paused || video.seeking || !Number.isFinite(video.duration))
        return;
      const soon = parts.find(
        (p) =>
          p.auto &&
          p.start > video.currentTime &&
          p.start - video.currentTime <= 3 &&
          p.end <= video.duration + 1 &&
          !ignored.current.has(p.category + p.start),
      );
      const seconds = soon ? Math.ceil(soon.start - video.currentTime) : 0;
      countdown((prev) =>
        soon
          ? prev?.part === soon && prev.seconds === seconds
            ? prev
            : { part: soon, seconds }
          : undefined,
      );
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
      const manual = part.auto && tools.crossesLoopEnd(part.end);
      if (last === part && manualLoopSkip === manual) return;
      manualLoopSkip = manual;
      last = part;
      clearTimeout(timer);
      if (part.auto && !manual) {
        tools.skipped(
          (Math.min(part.end, video.duration) - video.currentTime) /
            (video.playbackRate || 1),
        );
        video.currentTime = Math.min(part.end, video.duration);
        prompt({ segment: part, undo: true });
        timer = window.setTimeout(() => prompt(undefined), 7000);
      } else prompt({ segment: part, undo: false });
    }
    void sponsors(id, controller.signal, mode, effectiveRules)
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
  }, [
    mode,
    effectiveRules,
    id,
    retry,
    media,
    exempt,
    resolvingChannel,
    !!source?.live,
  ]);
  const [shown, reveal] = useState(true);
  const [activity, wake] = useState(0);
  const [autoplay, auto] = useState(() => read("autoplay", false));
  const [muted, mute] = useState(false);
  const {
    cc,
    subtitles,
    controls: captionOptions,
    translation,
    toggleCaptions,
  } = useCaptions(media, sheet === "Transcript", creator);
  const [automatic, advanceShorts] = useState(() => read("autoShorts", false));
  const shortLoop = !!item.short && !automatic && sleep !== -1;
  const shortTap = useRef(0);
  const [heart, pulse] = useState(false);
  const [origin, at] = useState({ x: 0, y: 0, n: 0 });
  const [expandedClip, expandClip] = useState(false);
  function swipeClip(delta: number) {
    if (screen.current) keepReel(id, screen.current);
    stepShort(delta);
  }
  useEffect(() => () => clearTimeout(shortTap.current), []);
  useEffect(() => {
    if (!heart) return;
    const t = setTimeout(() => pulse(false), 650);
    return () => clearTimeout(t);
  }, [heart]);
  function tapShort() {
    if (shortTap.current) {
      clearTimeout(shortTap.current);
      shortTap.current = 0;
      if (guest) {
        notify(tr("Sign in to like videos"));
        return;
      }
      if (rating === "LIKE") pulse(true);
      else if (details && !busy && !ratingPending) {
        pulse(true);
        void interact("LIKE").then((ok) => {
          if (!ok) pulse(false);
        });
      } else notify(tr("Like unavailable while loading"));
      return;
    }
    // A paused video needs the tap itself to satisfy WebKit's play policy.
    const paused = media.current!.paused;
    if (paused) toggle();
    shortTap.current = window.setTimeout(() => {
      shortTap.current = 0;
      if (!paused) toggle();
    }, 255);
  }
  useLayoutEffect(() => {
    const el = screen.current!;
    el.hidden = listening;
    el.loop = shortLoop;
    el.muted = muted;
    if (el.readyState < 2 && el.getAttribute("poster") !== poster)
      el.poster = poster;
    el.onvolumechange = () => mute(el.muted);
    el.onended = ended;
    return () => {
      el.onvolumechange = el.onended = null;
    };
  });
  const air = media.current as
    | (HTMLVideoElement & { webkitShowPlaybackTargetPicker?: () => void })
    | null;
  const eligible = details?.related.filter(
    (v) => !v.short && !v.live && !v.upcoming && v.id !== item.id,
  );
  const next = queued || eligible?.find((v) => !progress(v)) || eligible?.[0];
  useNextLookup(
    media,
    !source?.live &&
      !item.live &&
      !item.short &&
      (queued || autoplay) &&
      !next?.live &&
      sleep !== -1
      ? next?.id
      : undefined,
    metrics.firstFrame ?? metrics.firstPlay,
  );
  const skipNext = queued
    ? () => advance(listening)
    : next
      ? () => (listening && !next.short ? advance(true, next) : play(next))
      : undefined;
  useRemote(
    media,
    remote,
    item.short ? () => swipeClip(1) : skipNext,
    item.short
      ? previousShort
        ? () => swipeClip(-1)
        : undefined
      : previousVideo
        ? () => previousVideo(listening)
        : undefined,
    !listening && !item.short && pip.supported && !pip.active
      ? pip.toggle
      : undefined,
  );
  useEffect(() => {
    if (sleep <= 0) return;
    const el = media.current!;
    function check() {
      if (Date.now() >= sleep && sleepDeadline.current === sleep) {
        sleepDeadline.current = 0;
        stoppedForSleep.current = true;
        pauseIntentionally(el);
        setSleep(0);
      }
    }
    const timer = setTimeout(check, Math.max(0, sleep - Date.now()));
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    el.addEventListener("timeupdate", check);
    check();
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
      el.removeEventListener("timeupdate", check);
    };
  }, [sleep, media, setSleep]);
  const [endScreen, finish] = useState(false);
  useEffect(() => {
    const el = media.current!;
    function clear() {
      finish(false);
    }
    el.addEventListener("play", clear);
    el.addEventListener("seeking", clear);
    return () => {
      el.removeEventListener("play", clear);
      el.removeEventListener("seeking", clear);
    };
  }, [media]);
  function ended() {
    if (
      item.podcast &&
      listening &&
      sound.current &&
      Number.isFinite(sound.current.duration) &&
      sound.current.duration > 0
    )
      saveListen(id, sound.current.duration, sound.current.duration);
    learnFeedback(item, "finish");
    // A queued ended event can arrive after the deadline reset the selector.
    if (
      stoppedForSleep.current ||
      sleep === -1 ||
      (sleep > 0 && Date.now() >= sleep)
    ) {
      stoppedForSleep.current = true;
      if (tools.plan.active) tools.stopLoop();
      setSleep(0);
      return;
    }
    if (tools.repeatEnd()) return;
    if (item.short) {
      if (
        automatic &&
        !document.hidden &&
        !sheet &&
        !document.querySelector("dialog[open]")
      ) {
        if (
          nextShort &&
          dock.current &&
          screen.current &&
          !matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          pageShort(dock.current, screen.current, -1, 2.4);
        stepShort(1);
      }
      return;
    }
    if (queued) advance(listening);
    else if (
      !item.live &&
      !source?.live &&
      autoplay &&
      next &&
      !mini &&
      !document.hidden
    )
      skipNext?.();
    else if (!mini && !listening && !source?.live && !item.live) finish(true);
  }
  useEffect(() => {
    if (item.short || !shown || paused || sheet || mini) return;
    const t = setTimeout(() => {
      if (!dock.current?.querySelector(".scrub")) reveal(false);
    }, 3200);
    return () => clearTimeout(t);
  }, [activity, shown, paused, sheet, mini, item.short]);
  useEffect(() => {
    reveal(true);
  }, [paused, mini]);
  function reloadStream() {
    refreshMedia(false);
  }
  function refreshMedia(keepPaused: boolean) {
    stoppedForSleep.current = false;
    const el = media.current!;
    mediaRefreshes.current = 0;
    retryAllowed.current = true;
    retryAt.current = {
      time:
        ((error || el.seeking) && checkpoint.current) ||
        el.currentTime ||
        checkpoint.current,
      paused: keepPaused,
    };
    again((n) => n + 1);
  }
  function toggle() {
    earlyPause.current = 0;
    lockWindow.current = 0;
    const el = media.current!;
    const request = ++playRequest.current;
    if (item.short) flashIcon({ playing: el.paused, at: performance.now() });
    if (!el.paused) {
      if (remote.current) remote.current.manual(request, false);
      else pauseIntentionally(el);
      return;
    }
    if (el.error) {
      reloadStream();
      return;
    }
    if (!source) return;
    remote.current?.manual(request, true);
    function attempt(retry: boolean) {
      void el.play().catch((e: Error) => {
        if (
          request !== playRequest.current ||
          !el.isConnected ||
          media.current !== el ||
          !el.paused
        )
          return;
        if (retry && e.name === "AbortError" && !document.hidden) {
          attempt(false);
          return;
        }
        remote.current?.cancel();
        health.event(el, "Play failed");
        reportError("control_play", el);
        if (e.name === "AbortError" || e.name === "NotAllowedError") {
          pause(true);
          say("Play");
          return;
        }
        reloadStream();
      });
    }
    attempt(!!item.short);
  }
  async function interact(action: "LIKE" | "DISLIKE" | "subscribe") {
    if (!details || busy || (action !== "subscribe" && ratingPending)) return;
    wait(true);
    try {
      if (action === "subscribe") {
        const sub = details.subscribed;
        if (sub && !confirm("Unsubscribe from " + v.by + "?")) return;
        const done = subscription.start(!sub);
        if (!done) return;
        try {
          const response = await user.actions.execute(
            sub ? "/subscription/unsubscribe" : "/subscription/subscribe",
            {
              client: "TV",
              channelIds: [v.channel],
              params: sub ? "CgIIAhgA" : "EgIIAhgA",
            },
          );
          if (!accepted(response)) throw Error();
          set({ ...details, subscribed: !sub });
        } finally {
          done();
        }
      } else {
        await rateVideo(user, id, rating === action ? "INDIFFERENT" : action);
        learnFeedback(
          v,
          rating === action ? "clear" : action === "LIKE" ? "like" : "dislike",
        );
        return true;
      }
    } catch {
      reportError("action");
      notify(
        action === "subscribe"
          ? "YouTube couldn’t update your account."
          : "Couldn’t update your rating.",
      );
    } finally {
      wait(false);
    }
  }
  const [phoneLandscape, setLandscape] = useState(false);
  const scrollBeforeCinema = useRef<number | undefined>(undefined);
  const [inline, setInline] = useState(false);
  useLayoutEffect(() => {
    const query = matchMedia(
      "(orientation: landscape) and (max-height: 520px)",
    );
    function rotate() {
      if (query.matches && !item.short && !dock.current?.closest(".mini"))
        scrollBeforeCinema.current = window.scrollY;
      setLandscape(query.matches);
      if (!query.matches) show((old) => (old === "More videos" ? "" : old));
      setInline(false);
    }
    rotate();
    query.addEventListener("change", rotate);
    return () => query.removeEventListener("change", rotate);
  }, []);
  const deck = useDeck(
    media,
    mini || !!item.short || !!item.live || !!source?.live,
    source?.file?.selected.fps,
    toggle,
    skipNext,
    () => {
      if (!listening) fullscreen(screen.current!, notify);
    },
    () => mute(!muted),
  );
  const wide = phoneLandscape && !inline && !mini && !item.short;
  useLayoutEffect(() => {
    if (wide) return;
    if (scrollBeforeCinema.current !== undefined && !mini) {
      const y = scrollBeforeCinema.current;
      scrollBeforeCinema.current = undefined;
      window.scrollTo(0, y);
    }
    if (mini) scrollBeforeCinema.current = undefined;
  }, [wide, mini]);
  const actions = (
    <>
      {!guest && details && (
        <>
          <button
            disabled={busy || ratingPending}
            aria-label={tr("Like")}
            aria-pressed={rating === "LIKE"}
            onClick={() => interact("LIKE")}
          >
            <ThumbsUp />
          </button>
          <button
            disabled={busy || ratingPending}
            aria-label={tr("Dislike")}
            aria-pressed={rating === "DISLIKE"}
            onClick={() => interact("DISLIKE")}
          >
            <ThumbsDown />
          </button>
        </>
      )}
      {wide && details?.comments && (
        <button
          aria-label={tr("Comments")}
          onClick={() => {
            writing(false);
            show("Comments");
          }}
        >
          <MessageSquareText />
        </button>
      )}
      <button
        aria-label={tr("Share")}
        onClick={() => share(v, media.current?.currentTime)}
      >
        <Share2 />
      </button>
      <button
        aria-label={marked ? tr("Manage saved video") : tr("Save")}
        onClick={() => save({ ...v, title: details?.title || item.title })}
      >
        {marked ? <BookmarkCheck /> : <Bookmark />}
      </button>
      <button aria-label={tr("More options")} onClick={() => menu(v)}>
        <Ellipsis />
      </button>
    </>
  );
  return (
    <div
      data-theater={deck.theater || undefined}
      data-audio={listening || undefined}
      style={{ "--player-width": deck.size + "%" } as React.CSSProperties}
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
        inert={wide && sheet === "More videos"}
        className={
          "dock" +
          (mini && edge ? " tucked" : "") +
          (!mini && !item.short && !shown && !error && (!listening || wide)
            ? " quiet"
            : "")
        }
        onPointerUp={() => wake((n) => n + 1)}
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
        {!mini && item.short && (
          <div className="playerTop">
            <button aria-label={tr("Back to feed")} onClick={minimize}>
              <ChevronLeft />
            </button>
            <button aria-label={tr("Search")} onClick={() => search()}>
              <Search />
            </button>
            <button
              aria-label={tr("Playback settings")}
              onClick={() => show("Playback")}
            >
              <Settings />
            </button>
            <button aria-label={tr("More options")} onClick={() => menu(v)}>
              <Ellipsis />
            </button>
          </div>
        )}
        {item.short &&
          !mini &&
          [previousShort, nextShort].map(
            (clip, i) =>
              clip && (
                <div
                  key={clip.id + ":" + i}
                  aria-hidden="true"
                  className={"swipePreview " + (i ? "ahead" : "behind")}
                  data-clip={clip.id}
                  data-poster={thumbnails(clip.id, true)[0]}
                />
              ),
          )}
        <div
          data-clip={item.short ? id : undefined}
          className={item.short && !mini ? "stage vertical" : "stage"}
        >
          <audio
            ref={sound}
            loop={shortLoop}
            muted={muted}
            onEnded={ended}
            preload="none"
          />
          <div
            ref={host}
            style={{ display: "contents" }}
            onClick={item.short ? undefined : () => reveal(!shown)}
          />
          {endScreen && !mini && !sheet && (
            <div className="ending">
              <button
                onClick={() => {
                  finish(false);
                  media.current!.currentTime = 0;
                  if (media.current!.paused) toggle();
                }}
              >
                {tr("Replay")}
              </button>
              {eligible?.slice(0, wide ? 3 : 1).map((r) => (
                <button key={r.id} onClick={() => play(r)}>
                  <Thumbnail id={r.id} />
                  <span>{r.title}</span>
                </button>
              ))}
              <button
                aria-label={tr("Close suggestions")}
                onClick={() => finish(false)}
              >
                ×
              </button>
            </div>
          )}
          {!mini && !listening && translation}
          {covered && !listening && !error && (
            <img className="frameCover" alt="" src={poster} />
          )}
          {listening && (
            <div className="listenPoster" onClick={() => reveal(!shown)}>
              <img src={poster} alt="" />
              <span>
                <Headphones size={14} />
                {tr(" Audio only")}
              </span>
            </div>
          )}
          {!mini && item.short && (
            <>
              <button
                className="shortSurface"
                aria-label={paused ? tr("Play Short") : tr("Pause Short")}
                onClick={(e) => {
                  if (e.detail === 0) return toggle();
                  if (shortTap.current) {
                    const r = e.currentTarget.getBoundingClientRect();
                    at((prev) => ({
                      x: e.clientX - r.left,
                      y: e.clientY - r.top,
                      n: prev.n + 1,
                    }));
                  }
                  tapShort();
                }}
              />
              {breakMessage && (
                <div className="clipPause" role="status">
                  {breakMessage}
                </div>
              )}
              {heart && (
                <div
                  className="shortHeart"
                  key={origin.n}
                  style={{
                    inset: "auto",
                    width: 88,
                    height: 88,
                    left: "clamp(0px," + (origin.x - 44) + "px,100% - 88px)",
                    top: "clamp(0px," + (origin.y - 44) + "px,100% - 88px)",
                  }}
                  aria-hidden="true"
                >
                  <Heart fill="currentColor" size={88} />
                </div>
              )}
              {flash && !error && (!status || status === "Play") && (
                <div className="transport" aria-hidden="true">
                  <span className="tapFlash" key={flash.at}>
                    {flash.playing ? (
                      <Play fill="white" />
                    ) : (
                      <Pause fill="white" />
                    )}
                  </span>
                </div>
              )}
              <div className="shortActions">
                {automatic && (
                  <button
                    aria-label={tr("Stop auto-advance")}
                    onClick={() => {
                      advanceShorts(false);
                      store("autoShorts", false);
                    }}
                  >
                    <SkipForward />
                    {tr("Auto")}
                  </button>
                )}
                {!guest && details && (
                  <button
                    aria-label={tr("Like")}
                    disabled={busy || ratingPending}
                    aria-pressed={rating === "LIKE"}
                    onClick={() => interact("LIKE")}
                  >
                    <Heart />
                    {details.likes || tr("Like")}
                  </button>
                )}
                {(details?.comments || details?.comment) && (
                  <button
                    aria-label={tr("Comments")}
                    onClick={() => show("Comments")}
                  >
                    <MessageSquareText />
                    {details.count || tr("Comments")}
                  </button>
                )}
                <button onClick={() => save(v)}>
                  {marked ? <BookmarkCheck /> : <Bookmark />}
                  {marked ? tr("Saved") : tr("Save")}
                </button>
                <button onClick={() => share(v, media.current?.currentTime)}>
                  <Share2 />
                  {tr("Share")}
                </button>
                <button
                  aria-label={muted ? tr("Unmute") : tr("Mute")}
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
                  {guest && <FollowButton key={v.channel} video={v} />}
                  {!guest &&
                    details?.subscribed !== undefined &&
                    /^UC[\w-]{22}$/.test(v.channel) && (
                      <button
                        className="subscribe"
                        disabled={busy || subscription.value !== undefined}
                        aria-pressed={subscribed}
                        onClick={() => interact("subscribe")}
                      >
                        {subscribed ? tr("Subscribed") : tr("Subscribe")}
                      </button>
                    )}
                </div>
                <button
                  className="shortTitle"
                  aria-expanded={expandedClip}
                  onClick={() => expandClip(!expandedClip)}
                >
                  {v.title}
                </button>
                {expandedClip && (
                  <section className="clipExcerpt">
                    {details?.description && (
                      <p dir="auto">{details.description.slice(0, 320)}</p>
                    )}
                    <button onClick={() => show("Description")}>
                      {tr("Full description")}
                    </button>
                    {(details?.comments || details?.comment) && (
                      <button onClick={() => show("Comments")}>
                        {details.comment?.slice(0, 100) || tr("Comments")} ›
                      </button>
                    )}
                  </section>
                )}
                {details?.music && (
                  <button
                    className="soundtrack"
                    onClick={() => search(details.music)}
                  >
                    ♫ {details.music}
                  </button>
                )}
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
                  <button aria-label={tr("Minimize")} onClick={collapse}>
                    <ChevronDown />
                  </button>
                )}
                {!queued && next && (
                  <button
                    aria-label={tr("Autoplay next video")}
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
                  aria-label={muted ? tr("Unmute") : tr("Mute")}
                  onClick={() => mute(!muted)}
                >
                  {muted ? <VolumeX /> : <Volume2 />}
                </button>
                {!listening && pip.supported && (
                  <button
                    aria-label={tr("Picture in Picture")}
                    aria-pressed={pip.active}
                    onClick={pip.toggle}
                  >
                    <PictureInPicture2 />
                  </button>
                )}
                {air?.webkitShowPlaybackTargetPicker && (
                  <button
                    aria-label={tr("AirPlay")}
                    onClick={() => air.webkitShowPlaybackTargetPicker?.()}
                  >
                    <Airplay />
                  </button>
                )}
                {cc && (
                  <button
                    aria-label={tr("Captions")}
                    aria-pressed={subtitles}
                    onClick={toggleCaptions}
                  >
                    <Captions />
                  </button>
                )}
                <button
                  className="playbackOptions"
                  aria-label={tr("Playback settings")}
                  onClick={() => show("Playback")}
                >
                  <Settings />
                </button>
              </div>
              {!error && (
                <>
                  <div className="transport">
                    <button
                      aria-label={tr("Previous video")}
                      disabled={!previousVideo}
                      onClick={() => previousVideo?.(listening)}
                    >
                      <SkipBack fill="white" />
                    </button>
                    <button
                      aria-label={paused ? tr("Play") : tr("Pause")}
                      onClick={toggle}
                    >
                      {paused ? <Play fill="white" /> : <Pause fill="white" />}
                    </button>
                    <button
                      aria-label={tr("Next video")}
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
                        ? tr("Return to video")
                        : wide
                          ? tr("Exit fullscreen")
                          : tr("Fullscreen")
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
              forward={deck.forward || seek}
              single={() => reveal(!shown)}
            />
          )}
          {disconnected && !mini && !error && (
            <span className="networkBadge" role="status">
              {status === "loading"
                ? tr("Waiting for connection")
                : tr("Offline")}
            </span>
          )}
          {!!fast && !mini && <span className="fast">{fast}× ▶▶</span>}
          {mini ? (
            <button
              className="expand"
              onClick={(e) => {
                if (e.detail !== 0) return;
                if (edge) layout.current?.("Restore");
                else expand();
              }}
              aria-label={edge ? tr("Show player") : tr("Expand player")}
            >
              {!edge && <span className="expandGrip" aria-hidden />}
            </button>
          ) : error ? (
            <div className="failure" role="alert">
              {tr(error)}
              {(source?.live || item.live) && (
                <button
                  onClick={() => {
                    media.current?.pause();
                    show("YouTube live player");
                  }}
                >
                  {tr("Use YouTube player")}
                </button>
              )}
              <button onClick={reloadStream}>
                <RotateCw size={18} />
                {tr("Retry")}
              </button>
            </div>
          ) : status === "Play" && item.short && !flash ? (
            <span className="shortPrompt" role="status">
              {tr("Tap to play")}
            </span>
          ) : status && status !== "Play" ? (
            <span
              role="status"
              aria-label={
                item.short ? tr("Loading Short") : tr("Loading video")
              }
              className="mediaSpinner"
            />
          ) : null}
        </div>
        {!mini &&
          (source?.live || item.live ? (
            !error && <LiveTimeline media={media} />
          ) : (
            <Timeline
              selection={tools.selection}
              short={!!item.short}
              board={source?.board}
              media={media}
              chapters={sections.chapters}
              marks={marks}
              open={() => show("Chapters")}
            />
          ))}
        {mini && (
          <>
            <MiniProgress media={media} live={!!(source?.live || item.live)} />
            {edge ? (
              <span className={edge < 0 ? "edge right" : "edge left"}>
                {edge < 0 ? "›" : "‹"}
              </span>
            ) : (
              <>
                <button
                  className="miniAction left"
                  aria-label={
                    error ? tr("Retry") : paused ? tr("Play") : tr("Pause")
                  }
                  onClick={error ? reloadStream : toggle}
                >
                  {error ? (
                    <RotateCw size={19} />
                  ) : paused ? (
                    <Play size={19} fill="white" />
                  ) : (
                    <Pause size={19} fill="white" />
                  )}
                </button>
                <button
                  className="miniAction miniMenu"
                  aria-label={tr("Mini-player controls")}
                  onClick={() => show("Mini-player controls")}
                >
                  {status === "loading" && !error ? (
                    <span
                      className="miniWaiting"
                      role="status"
                      aria-label={tr("Loading video")}
                    />
                  ) : (
                    <Ellipsis size={19} />
                  )}
                </button>
                <button
                  className="miniAction right"
                  aria-label={tr("Close player")}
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
                <span>{queued ? tr("Queue") : tr("More videos")}</span>
                <Thumbnail key={next.id} id={next.id} short={next.short} />
              </button>
            )}
          </div>
        )}
        {upcoming && !notice && !mini && (
          <div className="skip" role="status">
            {tr("Skipping ")}
            {categories[upcoming.part.category][0]}
            {tr(" in")} {upcoming.seconds}
            <button
              onClick={() => {
                ignored.current.add(
                  upcoming.part.category + upcoming.part.start,
                );
                countdown(undefined);
              }}
            >
              {tr("Keep watching")}
            </button>
          </div>
        )}
        {notice && !mini && (
          <div className="skip" role="status">
            {categories[notice.segment.category][0]}
            {notice.undo ? tr(" skipped") : ""}
            <button
              onClick={() => {
                const { segment, undo } = notice;
                if (undo) ignored.current.add(segment.category + segment.start);
                if (undo) tools.undo();
                else
                  tools.skipped(
                    Math.max(0, segment.end - media.current!.currentTime) /
                      (media.current!.playbackRate || 1),
                  );
                media.current!.currentTime = undo ? segment.start : segment.end;
                prompt(undefined);
              }}
            >
              {notice.undo
                ? tr("Undo")
                : notice.segment.category === "sponsor"
                  ? tr("Skip sponsor")
                  : tr("Skip")}
            </button>
          </div>
        )}
      </div>
      {!mini && !item.short && (
        <>
          <section className="details">
            {conflict !== undefined && (
              <div className="labRow">
                <button
                  onClick={() => {
                    media.current!.currentTime = conflict;
                    resolvePosition(undefined);
                  }}
                >
                  {tr("Use YouTube position · ")}
                  {clock(conflict)}
                </button>
                <button onClick={() => resolvePosition(undefined)}>
                  {tr("Keep local")}
                </button>
              </div>
            )}
            {!wide &&
              (listening ? (
                <Listening
                  chapter={chapter}
                  chapters={() => show("Chapters")}
                  v={v}
                  media={media}
                  poster={poster}
                  toggle={toggle}
                  next={skipNext}
                  paused={paused}
                  queue={showQueue}
                  video={switchMode}
                  jump={deck.jump}
                />
              ) : (
                deck.bar
              ))}
            {ambient && !economy && !wide && !listening && (
              <Ambient screen={screen} poster={poster} intensity={intensity} />
            )}
            <button className="title" onClick={() => show("Description")}>
              <h1>{listening && !wide ? tr("Description") : v.title}</h1>
              <small>
                <b>{v.by}</b> {localStats(details?.stats || v.stats)}{" "}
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
              {guest && <FollowButton key={v.channel} video={v} />}
              {!guest &&
                details?.subscribed !== undefined &&
                /^UC[\w-]{22}$/.test(v.channel) && (
                  <button
                    className="subscribe"
                    disabled={busy || subscription.value !== undefined}
                    aria-pressed={subscribed}
                    onClick={() => interact("subscribe")}
                  >
                    {subscribed ? tr("Subscribed") : tr("Subscribe")}
                  </button>
                )}
              {!wide && actions}
            </div>
            {(details?.comments || details?.comment) && (
              <div className="commentCard">
                <button
                  className="preview"
                  onClick={() => {
                    writing(false);
                    show("Comments");
                  }}
                >
                  <strong>{tr("Comments")}</strong> <span>{details.count}</span>
                  {details.comment && (
                    <span className="excerpt">
                      {details.commentAvatar && (
                        <img
                          key={details.commentAvatar}
                          src={details.commentAvatar}
                          referrerPolicy="no-referrer"
                          alt=""
                          onError={(e) => (e.currentTarget.hidden = true)}
                        />
                      )}
                      <span dir="auto">{details.comment}</span>
                    </span>
                  )}
                </button>
                {!guest && !details.comment && (
                  <button
                    className="prompt"
                    onClick={() => {
                      writing(true);
                      show("Comments");
                    }}
                  >
                    <Avatar name={profile?.name || "You"} url={profile?.url} />
                    <span>{tr("Comment…")}</span>
                  </button>
                )}
              </div>
            )}
          </section>
          {details?.replay && !source?.live && !item.live && (
            <ReplayChat token={details.replay} user={user} media={media} />
          )}
          {(source?.live || item.live) && (
            <LiveChat key={item.id} id={item.id} user={user} />
          )}
          {queued && (
            <button className="nextQueued" onClick={showQueue}>
              <ListVideo />
              <span>
                <small>{tr("Next in queue")}</small>
                {queued.title}
              </span>
            </button>
          )}
          {!!details?.related.length && (
            <Recommendations
              item={v}
              related={details.related}
              landscape={wide}
              open={sheet === "More videos"}
              close={closeDrawer}
            />
          )}
        </>
      )}
      {sheet === "Comments" && !mini && (
        <Discussion
          chapters={sections.chapters}
          board={source?.board}
          id={id}
          user={user}
          media={media}
          details={details}
          compose={compose}
          close={() => show("")}
        />
      )}
      {sheet && sheet !== "Comments" && sheet !== "More videos" && (
        <Sheet title={sheet} close={() => show("")}>
          {sheet === "Mini-player controls" ? (
            <MiniControls
              layout={(action) => {
                layout.current?.(action);
                show("");
              }}
              media={media}
              live={!!(source?.live || item.live)}
              title={v.title}
              author={v.by}
              chapters={sections.chapters}
              paused={paused}
              toggle={toggle}
              error={error}
              retry={reloadStream}
              step={seek || 10}
              previous={
                previousVideo
                  ? () => {
                      show("");
                      previousVideo(listening);
                    }
                  : undefined
              }
              next={
                next
                  ? () => {
                      show("");
                      advance(listening, next);
                    }
                  : undefined
              }
              nextTitle={next?.title}
              queue={() => {
                show("");
                showQueue();
              }}
              inPip={pip.active}
              pip={
                pip.supported && !listening
                  ? () => {
                      show("");
                      void pip.toggle();
                    }
                  : undefined
              }
            />
          ) : sheet === "Segments" ? (
            <SegmentEditor
              key={id}
              id={id}
              creator={v.channel}
              media={media}
              enabled={!exempt && mode !== "Off" && !item.live && !source?.live}
              overrides={overrides}
              change={override}
              heat={details?.heat ?? []}
              marks={marks}
              close={() => show("")}
            />
          ) : sheet === "YouTube live player" ? (
            <>
              <iframe
                title={tr("YouTube live stream")}
                className="liveEmbed"
                referrerPolicy="origin"
                allow="fullscreen; picture-in-picture"
                src={
                  "https://www.youtube-nocookie.com/embed/" +
                  encodeURIComponent(id) +
                  "?playsinline=1"
                }
              />
              <div className="list">
                <a
                  target="_blank"
                  rel="noreferrer"
                  href={"https://www.youtube.com/watch?v=" + id}
                >
                  {tr("Open on YouTube ↗")}
                </a>
              </div>
            </>
          ) : sheet === "Save moment" ? (
            <SaveMoment
              video={v}
              time={media.current?.currentTime || 0}
              done={() => show("")}
            />
          ) : sheet === "Transcript" ? (
            <Transcript
              range={(a, b) => {
                tools.range(a, b);
                show("");
              }}
              suggest={sections.suggest}
              video={v}
              id={id}
              media={media}
              track={cc}
              params={details?.transcript}
            />
          ) : sheet === "Chapters" ? (
            <ChapterList
              chapters={sections.chapters}
              video={v}
              media={media}
              board={source?.board}
              close={() => show("")}
              share={(at) => share(v, at)}
              repeat={tools.range}
              looping={tools.looping}
              plan={tools.plan}
              stop={tools.stopLoop}
              live={!!(source?.live || item.live)}
            />
          ) : sheet === "Description" ? (
            <section className="copy">
              <h2>{v.title}</h2>
              <SaveReading
                v={v}
                chapters={sections.chapters}
                description={details?.description}
              />
              <button onClick={() => show("Transcript")}>
                {tr("Show transcript")}
              </button>
              {branding !== "Off" &&
                (alt.title || alt.image || originals.has(id)) && (
                  <>
                    <div className="original">
                      <Thumbnail id={id} short={item.short} />
                      <div>
                        <small>{tr("Original")}</small>
                        {details?.title || item.title}
                      </div>
                    </div>
                    <button onClick={() => flip(id)}>
                      {originals.has(id)
                        ? tr("Use DeArrow")
                        : tr("Show original")}
                    </button>
                  </>
                )}
              <p>{localStats(details?.stats || v.stats)}</p>
              {!!details?.chapters.length && (
                <>
                  <h3>{tr("Chapters")}</h3>
                  <div className="chapterRail">
                    {details.chapters.map((c) => (
                      <button
                        key={c.time}
                        onClick={() => {
                          media.current!.currentTime = c.time;
                          show("");
                        }}
                      >
                        <time>{clock(c.time)}</time>
                        <strong>{c.title}</strong>
                      </button>
                    ))}
                  </div>
                </>
              )}
              {details?.description && details.description.length > 360 ? (
                <details className="moreCopy">
                  <summary>
                    {details.description.slice(0, 150)}…{" "}
                    <b>{tr("Show more")}</b>
                  </summary>
                  <Body
                    body={details.description}
                    media={media}
                    afterSeek={() => show("")}
                  />
                </details>
              ) : (
                <Body
                  body={details?.description || "No description available."}
                  media={media}
                  afterSeek={() => show("")}
                />
              )}
            </section>
          ) : (
            <div className="list">
              {!item.short && (
                <>
                  {!listening && zoomAction && (
                    <button
                      onClick={() => {
                        applyZoom();
                        show("");
                      }}
                    >
                      {zoomAction === "fill" ? <Maximize2 /> : <Minimize2 />}
                      {zoomAction === "fill"
                        ? tr("Zoom to fill")
                        : tr("Reset video zoom")}
                    </button>
                  )}
                  {!listening && (
                    <LockPlayback enabled={locked} change={lockPlayback} />
                  )}
                  {(source?.audioURL || listening) && (
                    <button disabled={pip.active} onClick={switchMode}>
                      {listening ? <VideoIcon /> : <Headphones />}
                      {listening
                        ? tr("Return to video")
                        : tr("Listen in background")}
                    </button>
                  )}
                  {pip.supported && !listening && (
                    <button
                      onClick={() => {
                        show("");
                        void pip.toggle();
                      }}
                    >
                      <PictureInPicture2 />
                      {pip.active
                        ? tr("Exit Picture in Picture")
                        : tr("Start Picture in Picture")}
                    </button>
                  )}
                  {!pip.supported && !listening && (
                    <small>
                      {tr(
                        "System Picture in Picture is unavailable here. Try opening iTube in Safari.",
                      )}
                    </small>
                  )}
                  <button
                    onClick={() => {
                      show("");
                      showQueue();
                    }}
                  >
                    <ListVideo />
                    {tr("Queue")}
                  </button>
                </>
              )}
              {audio && audio.labels.length > 1 && (
                <label className="row">
                  {tr("Audio track")}
                  <select
                    aria-label={tr("Audio track")}
                    value={audio.current}
                    onChange={(e) => {
                      try {
                        const index = Number(e.target.value);
                        audio.choose(index);
                        if (preferences.audio && audio.languages[index])
                          remember({ audio: audio.languages[index] });
                      } catch {
                        notify(tr("Couldn’t switch audio tracks."));
                      }
                    }}
                  >
                    {audio.current < 0 && (
                      <option value={-1} disabled>
                        {tr("Stream default")}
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
              {validChannel(creator) &&
                audio &&
                (audio.languages[audio.current] || preferences.audio) && (
                  <label className="row">
                    {tr("Remember audio language for this channel")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={!!preferences.audio}
                      onChange={(e) =>
                        remember({
                          audio: e.target.checked
                            ? audio.languages[audio.current]
                            : undefined,
                        })
                      }
                    />
                  </label>
                )}
              <small>
                {tr(
                  "Original audio is preferred unless a saved channel language is available.",
                )}
              </small>
              {validChannel(creator) &&
                !listening &&
                !!quality?.heights.length && (
                  <label className="row">
                    {tr("Remember quality for this channel")}
                    <input
                      type="checkbox"
                      role="switch"
                      checked={!!preferences.quality}
                      onChange={(e) =>
                        remember({
                          quality: e.target.checked
                            ? { [networkProfile()]: choice }
                            : undefined,
                        })
                      }
                    />
                  </label>
                )}
              {!listening &&
                (quality?.heights.length ? (
                  <label className="row">
                    {tr("Quality · ")}
                    {networkProfile()}
                    <select
                      aria-label={tr("Quality")}
                      value={choice}
                      onChange={(e) => {
                        rememberQuality(e.target.value, creator);
                        choose(e.target.value);
                        quality.select(e.target.value);
                      }}
                    >
                      <option value="auto">
                        {tr("Auto")}
                        {height ? " · " + height + "p" : ""}
                      </option>
                      <option value="save">{tr("Data Saver")}</option>
                      <option value="high">{tr("Higher quality")}</option>
                      {quality.heights.map((h) => (
                        <option key={h} value={h}>
                          {h}
                          {tr("p")}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <div className="row">
                    {tr("Quality")}{" "}
                    <span>
                      {tr("Auto")}
                      {height ? " · " + height + "p" : ""}
                      {tr(" (system)")}
                    </span>
                  </div>
                ))}
              <SleepTimer
                sleep={sleep}
                stopAt={stopAt}
                chapters={sections.chapters}
                live={!!(source?.live || item.live)}
                short={!!item.short}
                media={media}
                change={(deadline, boundary) => {
                  stopChapter(boundary);
                  setSleep(deadline);
                }}
              />
              {!item.short && (
                <label className="row">
                  {tr("Ambient mode")}
                  <input
                    type="checkbox"
                    role="switch"
                    disabled={economy}
                    checked={ambient && !economy}
                    onChange={(e) => {
                      glow(e.target.checked);
                      store("ambient", e.target.checked);
                    }}
                  />
                </label>
              )}
              {economy && !item.short && (
                <small>{tr("Battery saver pauses ambient mode.")}</small>
              )}
              {ambient && !economy && !item.short && (
                <label className="row">
                  {tr("Glow intensity")}
                  <input
                    type="range"
                    min="10"
                    max="65"
                    step="5"
                    value={intensity}
                    aria-valuetext={intensity + "%"}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setIntensity(n);
                      store("ambientLevel", n);
                    }}
                  />
                </label>
              )}
              {item.short && (
                <>
                  <ClipActions video={v} related={details?.related || []} />
                  <ClipSettings />
                </>
              )}
              {item.short && (
                <label className="row">
                  {tr("Auto-advance Shorts")}
                  <input
                    type="checkbox"
                    role="switch"
                    checked={automatic}
                    onChange={(e) => {
                      advanceShorts(e.target.checked);
                      store("autoShorts", e.target.checked);
                    }}
                  />
                </label>
              )}
              <button onClick={() => show("Transcript")}>
                {tr("Show transcript")}
              </button>
              {captionOptions}
              {!(source?.live || item.live) && (
                <>
                  <button onClick={() => show("Save moment")}>
                    {tr("Save moment")}
                  </button>
                  {!item.short && !(listening && item.podcast) && (
                    <ResumePoints
                      id={id}
                      length={media.current?.duration || 0}
                      percent={guest ? 0 : item.progress}
                      chapters={sections.chapters}
                      jump={(t) => {
                        if (!media.current) return;
                        tools.stopLoop();
                        resolvePosition(undefined);
                        media.current.currentTime = t;
                        show("");
                      }}
                    />
                  )}
                  {!item.short && tools.controls}
                </>
              )}
              {!item.short && !(source?.live || item.live) && (
                <>
                  <AudioSettings key={creator} v={{ ...v, channel: creator }} />
                  {sections.controls}
                  {deck.controls}
                </>
              )}
              {speedControls}
              <SkipPreferences />
              {!(source?.live || item.live) && (
                <button onClick={() => show("Segments")}>
                  {tr("Segments & most replayed")}
                </button>
              )}
              {knownChannel && (
                <label className="row">
                  {tr("Disable SponsorBlock for this channel")}
                  <input
                    type="checkbox"
                    role="switch"
                    checked={exempt}
                    onChange={(e) => {
                      const next = e.target.checked
                        ? [...exceptions, v.channel]
                        : exceptions.filter((id) => id !== v.channel);
                      store("sponsorExceptions", next);
                      except(next);
                    }}
                  />
                </label>
              )}
              <small>{lookup}</small>
              <h2>{tr("Playback diagnostics")}</h2>
              <PlaybackHealth log={health} version={version} media={() => media.current} />
              <small>
                {tr("iTube ")}
                {version}
              </small>
              <p>
                {stats.engine}
                {tr(" · Direct from Google")}
                <br />
                {metrics.firstFrame !== undefined
                  ? tr("First frame")
                  : tr("Playback start")}{" "}
                · {metrics.firstFrame ?? metrics.firstPlay ?? "—"}
                {tr(" ms")}
                <br />
                {tr("Stream lookup · ")}
                {metrics.apiMs ?? "—"}
                {tr(" ms")} {metrics.prepared ? tr("(prepared)") : ""}
                <br />
                {source && (
                  <>
                    {tr("Format checks · ")}
                    {source.formatMs}
                    {tr(" ms (included in lookup)")}
                    <br />
                  </>
                )}
                {metrics.reused && (
                  <>
                    {tr("Reused ")}
                    {metrics.reused}
                    {tr(" player")}
                    <br />
                  </>
                )}
                {tr("Request or stream failures · ")}
                {metrics.failures}
                <br />
                {tr("CDN refusals · ")}
                {metrics.denials}
                {tr(" · Recovered ")}
                {metrics.recovered} {tr("of ")}
                {metrics.recoveries}
                {tr(" retries")}
                <br />
                {(() => {
                  const phases = networkPhases(metrics.selectedAt);
                  return (
                    <>
                      <br />
                      {tr("DNS / Connect / TTFB · ")}
                      {phases ? phases.join(" / ") + " ms" : tr("Unavailable")}
                      <br />
                      {tr("Metadata · ")}
                      {metrics.metadataMs ?? "—"}
                      {tr(" ms · First play · ")}
                      {metrics.firstPlay ?? "—"}
                      {tr(" ms")}
                      <br />
                    </>
                  );
                })()}
                {tr("Video details · ")}
                {metrics.detailsMs ?? "—"}
                {tr(" ms")}
                <br />
                {stats.buffer}
                {tr("s buffered · ")}
                {metrics.stalls}
                {tr(" waits ·")} {(metrics.waitMs / 1000).toFixed(1)}
                {tr("s waiting")}
                <br />
                {metrics.perMinute}
                {tr(" waits/min")}
                <br />
                {recoveries.current}
                {tr(" automatic stream recoveries")}
                <br />
                {stats.dropped}
                {tr(" of ")}
                {stats.frames}
                {tr(" frames dropped")}
              </p>
              <small>{sync}</small>
              <details>
                <summary>{tr("Image cache · this session")}</summary>
                <p>
                  {tr("Card avatars · ")}
                  {imageStats.avatarHits}
                  {tr(" hits ·")} {imageStats.avatarMisses}
                  {tr(" misses")}
                  <br />
                  {imageStats.shared}
                  {tr(" shared lookups")}
                  <br />
                  {tr("Thumbnail choices · ")}
                  {imageStats.thumbnailHits}
                  {tr(" hits ·")} {imageStats.thumbnailMisses}
                  {tr(" misses")}
                </p>
                <small>
                  {tr(
                    "Image choices are counted separately from browser downloads.",
                  )}
                </small>
              </details>
              <button
                onClick={() => {
                  refreshMedia(!error && !!media.current?.paused);
                  show("");
                }}
              >
                <RotateCw />
                {tr("Reload stream")}
              </button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
