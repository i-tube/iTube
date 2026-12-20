import { comments, watch } from "./browser";
import { cachedLogo, loadLogo } from "./logos";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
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
      JSON.parse(localStorage.getItem("itube:" + key) || "null") ?? fallback
    );
  } catch {
    return fallback;
  }
}
export function store(key: string, value: unknown) {
  try {
    localStorage.setItem("itube:" + key, JSON.stringify(value));
  } catch {}
}
export type Position = { time: number; length: number };
export function progress(v: Video) {
  const pos = read<Position | null>("pos:" + v.id, null);
  return pos?.length
    ? Math.min(100, (pos.time * 100) / pos.length)
    : v.progress;
}
const variants = [
  "hq720",
  "maxresdefault",
  "sddefault",
  "hqdefault",
  "mqdefault",
];
export function thumbnail(id: string, index = 0) {
  return "https://i.ytimg.com/vi/" + id + "/" + variants[index] + ".jpg";
}
export function Thumbnail({
  id,
  alternative,
}: {
  id: string;
  alternative?: string;
}) {
  const [quality, set] = useState(0);
  const [failed, bad] = useState(false);
  const image = !failed && alternative;
  return image || quality < variants.length ? (
    <img
      src={image || thumbnail(id, quality)}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => (image ? bad(true) : set((q) => q + 1))}
    />
  ) : (
    <Play />
  );
}
export const Context = createContext<{
  user: Client;
  play: (v: Video, list?: Page) => void;
  menu: (v: Video) => void;
  channel: (v: Video) => void;
  saved: Video[];
  save: (v: Video) => void;
  share: (v: Video) => void;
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
export function Avatar({ name, url }: { name: string; url?: string }) {
  const [broken, set] = useState<string>();
  return (
    <span
      aria-hidden
      className="avatar"
      style={{
        background:
          "hsl(" + (((name.charCodeAt(0) || 0) * 43) % 360) + " 43% 38%)",
      }}
    >
      {url && broken !== url ? (
        <img alt="" src={url} onError={() => set(url)} />
      ) : (
        Array.from(name)[0] || <Play size={16} />
      )}
    </span>
  );
}
export function Card({ video: v }: { video: Video }) {
  const {
    play,
    menu,
    channel,
    branding,
    originals,
    user,
    save,
    saved,
    notify,
  } = useContext(Context);

  const [liked, like] = useState(false),
    [busy, wait] = useState(false),
    [discussion, discuss] = useState(false);
  const marked = saved.some((x) => x.id === v.id);
  async function rate() {
    wait(true);
    try {
      const r = await (liked
        ? user.interact.removeRating(v.id)
        : user.interact.like(v.id));
      if (!r.success || r.data.error) throw Error();
      like(!liked);
      notify(liked ? "Like removed" : "Liked on YouTube");
    } catch {
      notify("Couldn’t update your rating.");
    } finally {
      wait(false);
    }
  }
  const pct = progress(v);
  const card = useRef<HTMLElement>(null);
  const alt = useBranding(v.id, originals.has(v.id) ? "Off" : branding, card);

  const [logo, showLogo] = useState(() => cachedLogo(v));
  useEffect(() => {
    if (logo || v.avatar) return;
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
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      load();
    });
    observer.observe(card.current!);
    document.addEventListener("visibilitychange", load);
    return () => {
      active = false;
      observer.disconnect();
      document.removeEventListener("visibilitychange", load);
    };
  }, [v, logo]);
  return (
    <article ref={card}>
      <button className="card" onClick={() => play(v)}>
        <div className="thumb">
          <Thumbnail id={v.id} alternative={alt.image} />
          {v.short && <b className="shortTag">Shorts</b>}
          {(v.live || v.duration) && (
            <b className={v.live ? "live" : ""}>
              {v.live ? "LIVE" : v.duration}
            </b>
          )}
          {pct > 0 && <i style={{ width: pct + "%" }} />}
        </div>
        <div className="caption">
          <strong>{alt.title || v.title}</strong>
        </div>
      </button>
      <div className="meta">
        <button
          aria-label={"Channel " + v.by}
          disabled={!v.channel && !v.by}
          onClick={() => channel(v)}
        >
          <Avatar name={v.by} url={v.avatar || logo} />
          <span className="byline">
            <span>{v.by}</span>
            <span>{v.stats}</span>
          </span>
        </button>
        <button
          aria-label="Like video"
          aria-pressed={liked}
          disabled={busy}
          onClick={rate}
        >
          <ThumbsUp />
        </button>
        <button aria-label="Open comments" onClick={() => discuss(true)}>
          <MessageSquareText />
        </button>
        <button
          aria-label={marked ? "Unsave video" : "Save video"}
          onClick={() => save(v)}
        >
          {marked ? <BookmarkCheck /> : <Bookmark />}
        </button>
        <button aria-label="Video options" onClick={() => menu(v)}>
          <Ellipsis />
        </button>
      </div>
      {discussion && (
        <Sheet title="Comments" close={() => discuss(false)}>
          <Discussion id={v.id} />
        </Sheet>
      )}
    </article>
  );
}
function Discussion({ id }: { id: string }) {
  const { user } = useContext(Context);
  const [token, set] = useState<string>();
  useEffect(() => {
    let active = true;
    watch(user, id)
      .then((d) => {
        if (active) set(d.comments || "");
      })
      .catch(() => {
        if (active) set("");
      });
    return () => {
      active = false;
    };
  }, [id, user]);
  return token ? (
    <Comments token={token} />
  ) : (
    <p>{token === undefined ? "Loading…" : "Comments unavailable."}</p>
  );
}
export function Comments({ token }: { token: string }) {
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
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <header>
          <strong>{title}</strong>
          <button aria-label="Close" onClick={close}>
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
      <label className="row">
        SponsorBlock
        <select
          aria-label="SponsorBlock"
          value={mode}
          onChange={(e) => setMode(e.target.value as SkipMode)}
        >
          <option value="Auto">Custom</option>
          <option value="Ask">Ask for all</option>
          <option value="Off">Off</option>
        </select>
      </label>
      {mode !== "Off" && (
        <details className="rules">
          <summary>Categories &amp; highlights</summary>
          {mode === "Ask" && (
            <small>
              Ask for all overrides automatic skips. Off categories stay off.
            </small>
          )}
          {(Object.keys(categories) as Category[]).map((k) => (
            <label key={k} className="row">
              <span>
                <i style={{ background: categories[k][1] }} />
                {categories[k][0]}
              </span>
              <select
                value={rules[k]}
                onChange={(e) => setRules({ ...rules, [k]: e.target.value })}
              >
                {["Auto", "Ask", "Off"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
          ))}
          <label className="row">
            Jump to highlight
            <input
              type="checkbox"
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
