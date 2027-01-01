import { tr } from "./locale";
import { FeedStats } from "./FeedStats";
import { localStats } from "./locale";
import { signal } from "./DiscoveryLab";
import { ChevronLeft } from "lucide-react";
import { isGuest } from "./guest";
import { profileKey } from "./profileStorage";
import { reportError } from "./diagnostics";
import { rateVideo, useRating } from "./ratings";
import { FeedPlayback } from "./FeedPlayback";
import { fromCard } from "./motion";
import { anticipate } from "./lookahead";
import { calendar } from "./calendar";
import { prepareSelection } from "./playback";
import { Thumbnail } from "./thumbnails";
export { Thumbnail };
import { useSheetGesture } from "./sheetGesture";
import { Discussion } from "./Discussion";
import { imageStats } from "./imageStats";
import { cachedLogo, loadLogo, type Logo } from "./logos";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useId,
  useState,
  type ReactNode,
} from "react";
import {
  Ellipsis,
  ThumbsUp,
  MessageSquareText,
  Bookmark,
  BookmarkCheck,
  Play,
  X,
} from "lucide-react";
import type { Video, Client, Page } from "./browser";
import {
  categories,
  type Rules,
  type Category,
  type SkipMode,
} from "./sponsor";
import { useBranding, type Branding } from "./branding";

export function read<T>(key: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem(profileKey(key)) || "null") ?? fallback
    );
  } catch {
    return fallback;
  }
}
let lastPosition = "";
function prunePositions(key: string) {
  const full = profileKey(key);
  if (lastPosition === full) return;
  const prefix = profileKey("pos:");
  const existing = Object.keys(localStorage).filter(
    (k) => k.startsWith(prefix) && k !== full,
  );
  if (existing.length >= 500) {
    const stamp = (k: string) => {
      try {
        return (
          Number(JSON.parse(localStorage.getItem(k) || "null")?.updated) || 0
        );
      } catch {
        return 0;
      }
    };
    const sorted = existing
      .map((k) => ({ k, t: stamp(k) }))
      .sort((a, b) => a.t - b.t);
    for (const { k } of sorted.slice(0, existing.length - 499))
      localStorage.removeItem(k);
  }
  lastPosition = full;
}
export function store(key: string, value: unknown) {
  try {
    if (key.startsWith("pos:")) {
      if (!value) {
        localStorage.removeItem(profileKey(key));
        return;
      }
      prunePositions(key);
      if (typeof value === "object") value = { ...value, updated: Date.now() };
    }
    localStorage.setItem(profileKey(key), JSON.stringify(value));
  } catch {}
}
export type Position = { time: number; length: number };
export function progress(v: Video) {
  const pos = read<Position | null>("pos:" + v.id, null);
  return pos?.length
    ? Math.min(100, (pos.time * 100) / pos.length)
    : v.progress;
}
export const Context = createContext<{
  user: Client;
  previewHistory: boolean;
  previewPrefs: typeof import("./PreviewOptions").defaults;
  play: (v: Video, list?: Page, previewTime?: number) => void;
  menu: (v: Video) => void;
  channel: (v: Video) => void;
  batch: (
    action: "save" | "queue" | "remove" | "append",
    rows: Video[],
  ) => void;
  saved: Video[];
  save: (v: Video) => void;
  share: (v: Video, time?: number) => void;
  notify: (message: string) => void;
  branding: Branding;
  rules: Rules;
  setRules: (r: Rules) => void;
  seek: number;
  originals: Set<string>;
  flip: (id: string) => void;
  mode: SkipMode;
  setMode: (mode: SkipMode) => void;
}>(null!);
export function Avatar({ name, url }: { name: string; url?: Logo }) {
  const [broken, set] = useState<string>();
  if (Array.isArray(url)) {
    const extra = url.length > 4 ? url.length - 3 : 0;
    return (
      <span aria-hidden className="avatarStack" data-count={url.length}>
        {url.slice(0, extra ? 3 : 4).map((src) => (
          <Avatar key={src} name={name} url={src} />
        ))}
        {extra > 0 && <span className="avatar">+{extra}</span>}
      </span>
    );
  }
  return (
    <span
      aria-hidden
      className="avatar"
      style={{
        background:
          url && broken !== url
            ? "transparent"
            : "hsl(" + (((name.charCodeAt(0) || 0) * 43) % 360) + " 43% 38%)",
      }}
    >
      {url && broken !== url ? (
        <img alt="" decoding="sync" src={url} onError={() => set(url)} />
      ) : (
        Array.from(name)[0] || <Play size={16} />
      )}
    </span>
  );
}
export function Card({
  onStart,
  video: v,
  preview,
  compact = false,
  reason,
}: {
  compact?: boolean;
  onStart?: (video: Video, time?: number) => void;
  reason?: string;
  video: Video;
  preview?: boolean;
}) {
  const media = useRef<HTMLVideoElement>(null);
  const {
    play,
    menu,
    channel,
    branding,
    originals,
    user,
    previewHistory,
    save,
    saved,
    notify,
  } = useContext(Context);

  const { rating, pending: busy } = useRating(user, v.id),
    liked = rating === "LIKE";

  const [discussion, discuss] = useState(false);
  const scheduled = !!v.upcoming && v.upcoming > Date.now();
  const marked = saved.some((x) => x.id === v.id);
  async function rate() {
    if (busy) return;
    try {
      await rateVideo(user, v.id, liked ? "INDIFFERENT" : "LIKE");
      signal(v, liked ? "clear" : "like");
      notify(liked ? "Like removed" : "Liked on YouTube");
    } catch {
      reportError("action");
      notify(tr("Couldn’t update your rating."));
    }
  }
  const statsId = useId();
  const pct = progress(v);
  const card = useRef<HTMLElement>(null);
  const alt = useBranding(v.id, originals.has(v.id) ? "Off" : branding, card);

  const [logo, showLogo] = useState(() => cachedLogo(v));
  useEffect(() => {
    if (v.avatar) return;
    if (logo) imageStats.avatarHits++;
    else imageStats.avatarMisses++;
  }, [v.id]);
  useEffect(() => {
    if (logo || v.avatar) return anticipate(card.current!, () => {});
    let visible = false,
      active = true,
      inFlight = false;
    const load = () => {
      if (!visible || !active || inFlight || document.hidden) return;
      inFlight = true;
      loadLogo(v, () => active && visible).then((src) => {
        inFlight = false;
        if (active && src) showLogo(src);
      });
    };
    const stop = anticipate(card.current!, (near) => {
      visible = near;
      load();
    });
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      stop();
      document.removeEventListener("visibilitychange", load);
    };
  }, [v, logo]);
  return (
    <article ref={card} className={compact ? "compact" : undefined}>
      <button
        className="card"
        data-prepare={scheduled ? undefined : v.id}
        onPointerUp={(e) => {
          if (e.isPrimary && e.pointerType === "touch")
            if (!scheduled) prepareSelection(v.id);
        }}
        onPointerDown={(e) => {
          if (e.isPrimary && e.button === 0 && e.pointerType !== "touch")
            if (!scheduled) prepareSelection(v.id);
        }}
        onFocus={(e) => {
          if (e.currentTarget.matches(":focus-visible"))
            if (!scheduled) prepareSelection(v.id);
        }}
        onClick={(e) => {
          fromCard(v.id, e.currentTarget);
          const time = media.current?.closest(".ready")
            ? media.current.currentTime
            : undefined;
          const selected = !v.avatar && logo ? { ...v, avatar: logo } : v;
          if (onStart) onStart(selected, time);
          else play(selected, undefined, time);
        }}
      >
        <div
          className="thumb"
          data-preview={!scheduled && !v.short && !v.live ? v.id : undefined}
        >
          <Thumbnail id={v.id} short={v.short} alternative={alt.image} />
          {v.short && <b className="shortTag">{tr("Shorts")}</b>}
          {(v.live || v.duration) && (
            <b className={v.live ? "live" : ""}>
              {v.live ? tr("LIVE") : v.duration}
            </b>
          )}
          {pct > 0 && <i style={{ width: pct + "%" }} />}
        </div>
        <div className="caption">
          <strong>{alt.title || v.title}</strong>
        </div>
      </button>
      {reason && (
        <details className="why">
          <summary>{tr("Why this video?")}</summary>
          {reason}
          <div className="labRow">
            {(["More like this", "Less like this"] as const).map((label, i) => (
              <button
                key={label}
                onClick={() => {
                  signal(v, i ? "dismiss" : "like");
                  notify(
                    (i ? "Lower" : "Higher") +
                      " priority for this creator on your next refresh",
                  );
                }}
              >
                {tr(label)}
              </button>
            ))}
          </div>
        </details>
      )}
      {scheduled && (
        <button className="calendar" onClick={() => calendar(v)}>
          {tr("Add reminder · ")}
          {new Date(v.upcoming!).toLocaleString(document.documentElement.lang)}
        </button>
      )}
      {preview && (
        <FeedPlayback
          historyUser={previewHistory ? user : undefined}
          item={v}
          media={media}
          progress={pct}
        />
      )}
      <div className="meta">
        <button
          aria-label={"Channel " + v.by}
          aria-describedby={!compact && v.stats ? statsId : undefined}
          disabled={!v.channel && !v.by}
          onClick={() => channel(v)}
        >
          <Avatar name={v.by} url={v.avatar || logo} />
          <span className="byline">
            <span>{v.by}</span>
            {compact ? (
              <span>{localStats(v.stats)}</span>
            ) : (
              <FeedStats stats={v.stats} id={statsId} />
            )}
          </span>
        </button>
        {!compact && (
          <>
            {!isGuest(user) && (
              <button
                aria-label={tr("Like video")}
                aria-pressed={rating === undefined ? undefined : liked}
                disabled={busy}
                onClick={rate}
              >
                <ThumbsUp />
              </button>
            )}
            <button
              aria-label={tr("Open comments")}
              onClick={() => discuss(true)}
            >
              <MessageSquareText />
            </button>
            <button
              aria-label={marked ? tr("Manage saved video") : tr("Save video")}
              onClick={() => save(v)}
            >
              {marked ? <BookmarkCheck /> : <Bookmark />}
            </button>
          </>
        )}
        <button aria-label={tr("Video options")} onClick={() => menu(v)}>
          <Ellipsis />
        </button>
      </div>
      {discussion && (
        <Discussion
          id={v.id}
          user={user}
          jump={(t) => {
            discuss(false);
            play(v, undefined, t);
          }}
          close={() => discuss(false)}
        />
      )}
    </article>
  );
}
export function Sheet({
  back,
  title,
  close,
  children,
}: {
  back?: () => void;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useSheetGesture(ref, close);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const viewport = window.visualViewport;
    function fit() {
      const focused =
        dialog.contains(document.activeElement) &&
        document.activeElement?.matches(
          "textarea,input:not([type=range],[type=checkbox])",
        );
      if (
        focused &&
        viewport &&
        viewport.scale === 1 &&
        innerHeight - viewport.height > 110
      ) {
        dialog.style.maxHeight = Math.max(120, viewport.height - 16) + "px";
        dialog.style.bottom =
          Math.max(0, innerHeight - viewport.height - viewport.offsetTop) +
          "px";
      } else {
        dialog.style.removeProperty("max-height");
        dialog.style.removeProperty("bottom");
      }
    }
    viewport?.addEventListener("resize", fit);
    dialog.addEventListener("focusin", fit);
    dialog.addEventListener("focusout", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      dialog.removeEventListener("focusin", fit);
      dialog.removeEventListener("focusout", fit);
      dialog.close();
    };
  }, []);
  return (
    <dialog
      aria-label={tr(title)}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <header>
          {back && (
            <button aria-label={tr("Back to settings")} onClick={back}>
              <ChevronLeft />
            </button>
          )}
          <strong tabIndex={-1} autoFocus>
            {tr(title)}
          </strong>
          <button aria-label={tr("Close")} onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function SkipPreferences() {
  const { mode, setMode, rules, setRules } = useContext(Context);
  return (
    <>
      <label data-setting="sponsor" className="row">
        {tr("SponsorBlock")}
        <select
          aria-label={tr("SponsorBlock")}
          value={mode}
          onChange={(e) => setMode(e.target.value as SkipMode)}
        >
          <option value="Auto">{tr("Custom")}</option>
          <option value="Ask">{tr("Ask for all")}</option>
          <option value="Off">{tr("Off")}</option>
        </select>
      </label>
      {mode !== "Off" && (
        <details className="rules">
          <summary>{tr("Categories & highlights")}</summary>
          {mode === "Ask" && (
            <small>
              {tr(
                "Ask for all overrides automatic skips. Off categories stay off.",
              )}
            </small>
          )}
          {(Object.keys(categories) as Category[]).map((k) => (
            <label key={k} className="row">
              <span>
                <i style={{ background: categories[k][1] }} />
                {tr(categories[k][0])}
              </span>
              <select
                value={rules[k]}
                onChange={(e) => setRules({ ...rules, [k]: e.target.value })}
              >
                {["Auto", "Ask", "Off"].map((m) => (
                  <option key={m} value={m}>
                    {tr(m)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="row">
            {tr("Jump to highlight")}
            <input
              type="checkbox"
              role="switch"
              checked={rules.highlight}
              onChange={(e) =>
                setRules({ ...rules, highlight: e.target.checked })
              }
            />
          </label>
        </details>
      )}
    </>
  );
}
