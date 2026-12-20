import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  History,
  Bookmark,
  Search,
  ChevronLeft,
  RotateCw,
  GalleryVerticalEnd,
  BookmarkCheck,
  Play,
} from "lucide-react";
import { loadPage, local, ratio, valid, type Clip, type Page } from "./api";
import { Player } from "./Player";
import "./style.css";

const tabs = [
  ["home", "Home", House],
  ["subs", "Subscriptions", GalleryVerticalEnd],
  ["history", "History", History],
  ["saved", "Saved", Bookmark],
] as const;
const pages = new Map<string, Page>();
const scroll = new Map<string, number>();
const clips = new Map<string, Clip>();
function bookmarks(): Clip[] {
  try {
    return JSON.parse(localStorage.getItem("saved") || "[]");
  } catch {
    return [];
  }
}
export function back() {
  if (history.state?.inside) history.back();
  else location.replace("#home");
}
export function Card({ clip: c }: { clip: Clip }) {
  const [saved, set] = useState(() => bookmarks().some((x) => x.id === c.id));
  const [quality, qualitySet] = useState("sd");
  const progress = ratio(local(c.id));
  function save() {
    const rest = bookmarks().filter((x) => x.id !== c.id);
    try {
      localStorage.setItem(
        "saved",
        JSON.stringify(saved ? rest : [c, ...rest]),
      );
      set(!saved);
      window.dispatchEvent(new Event("saved"));
    } catch {
      alert("Storage is unavailable on this device.");
    }
  }
  const name = c.channel || "";
  return (
    <article>
      <a href={"#watch/" + c.id} onClick={() => clips.set(c.id, c)}>
        <div className="thumb">
          {quality ? (
            <img
              alt=""
              loading="lazy"
              decoding="async"
              src={"/api/thumb?id=" + c.id + "&q=" + quality}
              onError={() => qualitySet(quality === "sd" ? "mqdefault" : "")}
            />
          ) : (
            <Play />
          )}
          {(c.live || c.duration) && (
            <b className={c.live ? "live" : ""}>
              {c.live ? "LIVE" : c.duration}
            </b>
          )}
          {!!progress && (
            <i style={{ width: Math.min(100, progress * 100) + "%" }} />
          )}
        </div>
        <div className="caption">
          <div
            className="avatar"
            aria-hidden
            style={{
              background:
                "hsl(" + (((name.charCodeAt(0) || 0) * 43) % 360) + " 45% 39%)",
            }}
          >
            {Array.from(name)[0] || <Play size={16} />}
          </div>
          <div>
            <strong>{c.title}</strong>
            <small>{[name, c.views].filter(Boolean).join(" · ")}</small>
          </div>
        </div>
      </a>
      <button
        className="save"
        aria-label={saved ? "Remove from saved" : "Save video"}
        aria-pressed={saved}
        onClick={save}
      >
        {saved ? <BookmarkCheck /> : <Bookmark />}
      </button>
    </article>
  );
}
function Feed({
  route,
  arg,
  path,
}: {
  route: string;
  arg: string;
  path: string;
}) {
  const [page, set] = useState(() => pages.get(path));
  const [saved, update] = useState(bookmarks);
  const [error, fail] = useState("");
  const [loading, busy] = useState(false);
  const [manual, more] = useState(false);
  const [filter, choose] = useState("All");
  const [version, refresh] = useState(0);
  const end = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const searchable = route === "search";
  const remote = route !== "saved" && (!searchable || !!arg);
  const title = tabs.find(([id]) => id === route)?.[1] || "Channel";
  async function load(prev?: Page) {
    if (request.current || document.hidden || !remote) return;
    const controller = (request.current = new AbortController());
    busy(true);
    fail("");
    try {
      const next = await loadPage(route, arg, controller.signal, prev);
      if (controller.signal.aborted) return;
      const unique = new Map((prev?.items || []).map((c) => [c.id, c]));
      for (const c of next.items) unique.set(c.id, c);
      if (prev?.token === next.token) next.token = "";
      more(unique.size === (prev?.items.length || 0));
      next.items = [...unique.values()];
      if (pages.size >= 10 && !pages.has(path))
        pages.delete(pages.keys().next().value!);
      pages.set(path, next);
      set(next);
    } catch {
      if (!controller.signal.aborted)
        fail(
          "Couldn’t load videos. Reload the page if your session has expired.",
        );
    } finally {
      if (request.current === controller) {
        request.current = null;
        busy(false);
      }
    }
  }
  useLayoutEffect(() => {
    window.scrollTo(
      0,
      pages.has(path) || route === "saved" ? scroll.get(path) || 0 : 0,
    );
    function stop() {
      request.current?.abort();
      request.current = null;
    }
    function visibility() {
      if (document.hidden) {
        stop();
        busy(false);
      } else refresh((i) => i + 1);
    }
    function changed() {
      if (route === "saved") update(bookmarks());
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("saved", changed);
    return () => {
      scroll.set(path, scrollY);
      stop();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("saved", changed);
    };
  }, []);
  useEffect(() => {
    if (!page) {
      void load();
      return;
    }
    if (!end.current || !page.token || error || manual || filter !== "All")
      return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) void load(page);
    });
    observer.observe(end.current);
    return () => {
      observer.takeRecords();
      observer.disconnect();
    };
  }, [page, version, error, manual, filter]);
  function reload() {
    if (request.current) return;
    window.scrollTo(0, 0);
    choose("All");
    void load();
  }
  const items = route === "saved" ? saved : page?.items || [];
  const visible = items.filter(
    (c) =>
      filter === "All" || (filter === "Live" ? c.live : ratio(local(c.id)) > 0),
  );
  return (
    <main>
      <div className="top">
        <header>
          {searchable || route === "channel" ? (
            <button onClick={back} aria-label="Back">
              <ChevronLeft />
            </button>
          ) : null}
          {searchable ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = String(new FormData(e.currentTarget).get("q")).trim();
                if (q) location.hash = "search/" + encodeURIComponent(q);
              }}
            >
              <input
                aria-label="Search"
                type="search"
                autoFocus={!arg}
                name="q"
                placeholder="Search videos"
                defaultValue={arg}
              />
              <button aria-label="Submit search">
                <Search />
              </button>
            </form>
          ) : (
            <>
              {route === "home" ? (
                <a className="brand" href="#home">
                  <img src="/icon.svg" alt="" />
                  iTube
                </a>
              ) : (
                <strong>{title}</strong>
              )}
              <div className="actions">
                {remote && (
                  <button
                    aria-label="Refresh"
                    disabled={loading}
                    onClick={reload}
                  >
                    <RotateCw size={21} />
                  </button>
                )}
                <a aria-label="Search" href="#search">
                  <Search />
                </a>
              </div>
            </>
          )}
        </header>
        {route === "home" && items.length > 0 && (
          <div className="chips">
            {["All", "In progress", "Live"].map((x) => (
              <button
                key={x}
                aria-pressed={filter === x}
                onClick={() => {
                  choose(x);
                  window.scrollTo(0, 0);
                }}
              >
                {x}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid">
        {visible.map((c) => (
          <Card key={c.id} clip={c} />
        ))}
        {loading &&
          !items.length &&
          [1, 2, 3].map((i) => <div key={i} className="skeleton" />)}
      </div>
      {!visible.length && !loading && !error && (
        <p className="empty">
          {route === "saved"
            ? "Tap the bookmark on a video to save it on this device."
            : filter !== "All"
              ? "No matches in the videos loaded so far."
              : page?.empty}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {(error || page?.token) && (
        <button
          className="more"
          disabled={loading}
          ref={end}
          onClick={() => load(page)}
        >
          {loading ? "Loading…" : error ? "Try again" : "Load more"}
        </button>
      )}
      <nav>
        {tabs.map(([id, label, Icon]) => (
          <a
            key={id}
            href={"#" + id}
            aria-current={route === id ? "page" : undefined}
            onClick={() => {
              if (route === id) window.scrollTo(0, 0);
            }}
          >
            <Icon fill={route === id ? "currentColor" : "none"} />
            {label}
          </a>
        ))}
      </nav>
    </main>
  );
}
function App() {
  const [path, change] = useState(location.hash);
  useEffect(() => {
    const navigate = () => {
      history.replaceState({ inside: true }, "");
      change(location.hash);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  const [route, raw = ""] = path.slice(1).split("/");
  let arg = "";
  try {
    arg = decodeURIComponent(raw);
  } catch {}
  if (route === "watch" && valid(arg))
    return <Player key={arg} id={arg} initial={clips.get(arg)} />;
  const view = [
    "home",
    "subs",
    "saved",
    "history",
    "channel",
    "search",
  ].includes(route)
    ? route
    : "home";
  return (
    <Feed key={view + arg} route={view} arg={arg} path={view + "/" + arg} />
  );
}
history.scrollRestoration = "manual";
createRoot(document.getElementById("root")!).render(<App />);
