import { cachedLogo, loadLogo } from "./logos";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { EllipsisVertical, Play, X } from "lucide-react";
import type { Video, Client } from "./browser";
import type { SkipMode } from "./sponsor";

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
export function thumbnail(id: string) {
  return "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
}
export const Context = createContext<{
  user: Client;
  play: (v: Video) => void;
  menu: (v: Video) => void;
  channel: (v: Video) => void;
  saved: Video[];
  save: (v: Video) => void;
  share: (v: Video) => void;
  notify: (message: string) => void;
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
  const { play, menu, channel } = useContext(Context);
  const [quality, set] = useState("hqdefault");
  const pct = progress(v);
  const card = useRef<HTMLElement>(null);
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
          {quality ? (
            <img
              src={thumbnail(v.id).replace("hqdefault", quality)}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => set(quality === "hqdefault" ? "mqdefault" : "")}
            />
          ) : (
            <Play />
          )}
          {(v.live || v.duration) && (
            <b className={v.live ? "live" : ""}>
              {v.live ? "LIVE" : v.duration}
            </b>
          )}
          {pct > 0 && <i style={{ width: pct + "%" }} />}
        </div>
        <div className="caption">
          <strong>{v.title}</strong>
          <small>{[v.by, v.stats].filter(Boolean).join(" · ")}</small>
        </div>
      </button>
      <div className="meta">
        <button
          aria-label={"Channel " + v.by}
          disabled={!v.channel && !v.by}
          onClick={() => channel(v)}
        >
          <Avatar name={v.by} url={v.avatar || logo} />
        </button>
        <button aria-label="Video options" onClick={() => menu(v)}>
          <EllipsisVertical size={19} />
        </button>
      </div>
    </article>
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
