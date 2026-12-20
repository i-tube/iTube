import { useGestures } from "./gestures";
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  Activity,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  Pause,
  Play,
  RotateCw,
  Share2,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import {
  comments,
  connect,
  direct,
  watch,
  type Details,
  type Video,
} from "./browser";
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

function Comments({ token }: { token: string }) {
  const { user } = useContext(Context);
  const [rows, set] = useState<Awaited<ReturnType<typeof comments>>["items"]>(
    [],
  );
  const [next, more] = useState(token);
  const [loading, busy] = useState(false);
  const [error, fail] = useState(false);
  async function load() {
    busy(true);
    fail(false);
    try {
      const page = await comments(user, next);
      set((prev) => prev.concat(page.items));
      more(page.token === next ? "" : page.token);
    } catch {
      fail(true);
    } finally {
      busy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <div className="comments">
      {rows.map((r, i) => (
        <div key={i}>
          <Avatar name={r.author} url={r.avatar} />
          <div>
            <small>
              {r.author} · {r.age}
            </small>
            <p>{r.body}</p>
          </div>
        </div>
      ))}
      {next ? (
        <button disabled={loading} className="more" onClick={load}>
          {loading ? "Loading…" : error ? "Try again" : "More comments"}
        </button>
      ) : (
        !rows.length && <p>No comments available</p>
      )}
    </div>
  );
}
type Props = {
  item: Video;
  mini: boolean;
  minimize: () => void;
  close: () => void;
  expand: () => void;
};
export function Player({ item, mini, minimize, close, expand }: Props) {
  const {
    user,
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

  const media = useRef<HTMLVideoElement>(null);
  const { dock, edge, fast } = useGestures(
    media,
    mini,
    minimize,
    expand,
    notify,
  );
  const [details, set] = useState<Details>();
  const [sheet, show] = useState("");
  const [busy, wait] = useState(false);
  const [paused, pause] = useState(true);
  const [error, fail] = useState("");
  const [status, say] = useState("Loading…");
  const [retry, again] = useState(0);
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
      const q = video.getVideoPlaybackQuality?.();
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
      const pos = read<Position | null>("pos:" + id, null);
      const t = pos?.time ?? (item.progress * video.duration) / 100;
      if (
        !item.live &&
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
      const yt = await connect();
      if (!alive) return;
      const url = await direct(yt, id);
      if (!alive) return;
      if (video.canPlayType("application/vnd.apple.mpegurl")) video.src = url;
      else {
        const { default: Hls } = await import("hls.js");
        if (!alive) return;
        if (!Hls.isSupported()) return broken();
        engine = "hls.js";
        hls = new Hls({ backBufferLength: 30 });
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) broken();
        });
        hls.attachMedia(video);
        hls.loadSource(url);
      }
      video.playbackRate = speed;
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
  }, [id, user, retry]);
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
  }, [mode, rules, id, retry]);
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
  return (
    <div className={mini ? "mini" : "watch"}>
      <div ref={dock} className={"dock" + (mini && edge ? " tucked" : "")}>
        {!mini && (
          <header className="handle">
            <button aria-label="Minimize" onClick={minimize}>
              <ChevronDown />
            </button>
            <strong>Now playing</strong>
            <button
              aria-label="Playback settings"
              onClick={() => show("Playback")}
            >
              <Activity />
            </button>
          </header>
        )}
        <div className={item.short && !mini ? "stage vertical" : "stage"}>
          <video
            ref={media}
            controls={!mini}
            playsInline
            preload="auto"
            poster={poster}
          />
          {!mini && seek > 0 && !error && (
            <SeekZones media={media} step={seek} />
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
          ) : status === "Play" ? (
            <button className="tap" onClick={toggle}>
              <Play fill="currentColor" />
              Play
            </button>
          ) : status ? (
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
      {!mini && (
        <>
          <section className="details">
            <button className="title" onClick={() => show("Description")}>
              <h1>{v.title}</h1>
              <small>
                {details?.stats || v.stats} <b>…more</b>
              </small>
            </button>
            <div className="row">
              <button
                className="author"
                disabled={!v.by}
                onClick={() => channel(v)}
              >
                <Avatar name={v.by} url={v.avatar} />
                <span>
                  {v.by}
                  <small>{details?.subscribers}</small>
                </span>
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
            </div>
            <div className="tools">
              {details && (
                <>
                  <button
                    disabled={busy}
                    aria-label="Like"
                    aria-pressed={details.rating === "LIKE"}
                    onClick={() => interact("LIKE")}
                  >
                    <ThumbsUp />
                    {details.likes || "Like"}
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
              <button onClick={() => share(v)}>
                <Share2 />
                Share
              </button>
              <button
                onClick={() =>
                  save({ ...v, title: details?.title || item.title })
                }
              >
                {marked ? <BookmarkCheck /> : <Bookmark />}
                {marked ? "Saved" : "Save"}
              </button>
              <button onClick={() => show("Playback")}>
                <ShieldCheck />
                SponsorBlock
              </button>
            </div>
            {(details?.comments || details?.comment) && (
              <button className="preview" onClick={() => show("Comments")}>
                <strong>Comments {details.count}</strong>
                <span>{details.comment}</span>
              </button>
            )}
          </section>
          {!!details?.related.length && (
            <div className="grid">
              {details.related.map((c) => (
                <Card key={c.id} video={c} />
              ))}
            </div>
          )}
        </>
      )}
      {sheet && (
        <Sheet title={sheet} close={() => show("")}>
          {sheet === "Chapters" ? (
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
          ) : sheet === "Comments" ? (
            details?.comments ? (
              <Comments token={details.comments} />
            ) : (
              <p>{details?.comment}</p>
            )
          ) : (
            <div className="list">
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
