import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  History,
  GalleryVerticalEnd,
  ChevronLeft,
  Search,
  Activity,
  RotateCw,
  LogOut,
  Play,
} from "lucide-react";
import { browse, connect, direct, type Video, type feeds } from "./browser";
import "./style.css";
type Client = Awaited<ReturnType<typeof connect>>;
type Tab = keyof typeof feeds;
const tabs = { Home: House, Subscriptions: GalleryVerticalEnd, History };
const sample: Video = {
  id: "aqz-KE-bpKQ",
  title: "Big Buck Bunny",
  by: "Blender Foundation",
  duration: "10:34",
  progress: 0,
};
const playback = connect();
const account = connect();
void account.catch(() => {});
void playback.catch(() => {});
const credentials = "itube-session";
function remember(yt: Client) {
  try {
    sessionStorage.setItem(
      credentials,
      JSON.stringify(yt.session.oauth.oauth2_tokens),
    );
  } catch {}
}
function Player({
  item,
  user,
  exit,
}: {
  item: Video;
  user?: Client;
  exit: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [status, set] = useState("Requesting HLS…");
  const [sync, history] = useState(
    user ? "Checking previous history…" : "Signed-out playback test",
  );
  const [seconds, time] = useState(0);
  const [stalls, stall] = useState(0);
  const [ready, enable] = useState(false);
  const [retry, again] = useState(0);
  const check = useRef(() => {});
  useEffect(() => {
    let active = true,
      started = false,
      adding = false,
      written = false,
      checking = false,
      last = 0,
      watched = 0;
    const v = ref.current!;
    time(0);
    stall(0);
    enable(false);
    set("Requesting HLS…");
    if (!v.canPlayType("application/vnd.apple.mpegurl")) {
      set("Native HLS unavailable. Open in Safari.");
      return;
    }
    const prior = user
      ? browse(user, "History").catch(() => undefined)
      : undefined;
    const info = user
      ?.getBasicInfo(item.id, { client: "TV" })
      .catch(() => undefined);
    prior?.then((list) => {
      if (active)
        history(
          !list
            ? "History read failed"
            : list.some((c) => c.id === item.id)
              ? "Already in recent history"
              : "Absent from recent history",
        );
    });
    check.current = async () => {
      if (!user || checking || !active) return;
      checking = true;
      try {
        const before = await prior;
        const after = await browse(user, "History");
        if (!active) return;
        const now = after.find((c) => c.id === item.id),
          old = before?.find((c) => c.id === item.id);
        history(
          !now
            ? "Not in recent history yet. Check again."
            : !before?.length
              ? "Present now. Baseline unavailable."
              : !old
                ? "Confirmed new history entry"
                : now.progress > old.progress
                  ? "Confirmed progress increased"
                  : after[0] === now && before[0] !== old
                    ? "Confirmed move to top of history"
                    : "Already present. No change verified.",
        );
      } catch {
        if (active) history("History read failed. Check again.");
      } finally {
        checking = false;
      }
    };
    v.onplaying = () => {
      started = true;
      set("Playing directly from Google CDN");
    };
    v.onwaiting = () => {
      if (started && !v.seeking) {
        stall((n) => n + 1);
        set("Buffering…");
      }
    };
    v.onerror = () =>
      set("Safari media error " + v.error?.code + ". Direct stream failed.");
    v.ontimeupdate = async () => {
      const delta = v.currentTime - last;
      last = v.currentTime;
      if (!started || v.seeking || delta <= 0 || delta > 2) return;
      watched += delta;
      time(Math.floor(watched));
      if (!user || adding || written || watched < 10) return;
      adding = true;
      try {
        const tracker = await info;
        if (!active) return;
        if (!tracker) throw Error();
        await tracker.addToWatchHistory();
        if (!active) return;
        await tracker.updateWatchTime(v.currentTime);
        written = true;
        if (active) history("Tracking sent. Checking YouTube…");
      } catch {
        if (active) history("Tracking failed. Check history manually.");
      }
      if (active)
        window.setTimeout(() => {
          if (active) check.current();
        }, 5000);
    };
    void playback
      .then((yt) => direct(yt, item.id))
      .then((url) => {
        if (!active) return;
        v.src = url;
        enable(true);
        set("Tap play to test direct HLS");
      })
      .catch(() => {
        if (active) set("No direct HLS playlist returned. Try another video.");
      });
    return () => {
      active = false;
      v.onerror = v.onwaiting = v.onplaying = v.ontimeupdate = null;
      v.pause();
      v.removeAttribute("src");
      v.load();
    };
  }, [item, user, retry]);
  return (
    <main className="watch">
      <header>
        <button aria-label="Back" onClick={exit}>
          <ChevronLeft />
        </button>
        <strong>Now playing</strong>
        <button aria-label="Retry" onClick={() => again((n) => n + 1)}>
          <RotateCw />
        </button>
      </header>
      <div className="stage">
        <video
          controls
          playsInline
          preload="metadata"
          ref={ref}
          poster={"https://i.ytimg.com/vi/" + item.id + "/hqdefault.jpg"}
        />
      </div>
      <section className="details">
        <h1>{item.title}</h1>
        {item.by}
      </section>
      <section className="panel">
        <div className="row">
          <strong>Direct playback test</strong>
          <Activity />
        </div>
        <p>{status}</p>
        <p>
          {seconds}s played · {stalls} waits ·{" "}
          {seconds >= 15 ? "15s playback verified" : "Play for at least 15s"}
        </p>
        <p>{sync}</p>
        {user && (
          <>
            <small>
              After 10 seconds, iTube sends this watch to your YouTube account.
              For a clear result choose a video you haven’t watched.
            </small>
            <button
              className="more"
              disabled={!ready}
              onClick={() => check.current()}
            >
              Check history again
            </button>
          </>
        )}
      </section>
    </main>
  );
}
type Activation = Awaited<
  ReturnType<Client["session"]["oauth"]["getDeviceAndUserCode"]>
>;
const pendingKey = "itube-activation";
function restore(): Activation | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(pendingKey) || "null");
    if (saved?.expires > Date.now()) return saved.request;
  } catch {}
  sessionStorage.removeItem(pendingKey);
}
function ActivationCard({ request }: { request: Activation }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const url = new URL(request.verification_url);
  if (
    url.protocol !== "https:" ||
    ![
      "www.google.com",
      "accounts.google.com",
      "www.youtube.com",
      "youtube.com",
      "google.com",
    ].includes(url.hostname)
  )
    return <p>Unrecognized activation address. Reload to try again.</p>;
  async function activate() {
    try {
      await navigator.clipboard.writeText(request.user_code);
    } catch {
      setManual(true);
      return;
    }
    // Keep iTube alive to poll the device grant. Safari may require a
    // separate tap to open a tab after the clipboard promise resolves.
    setCopied(true);
    window.open(request.verification_url, "_blank", "noopener,noreferrer");
  }
  return (
    <>
      <strong className="code">{request.user_code}</strong>
      <p>
        {manual ? "Press and hold the code to copy it. " : ""}Paste the code on
        Google’s page and approve. Close the Google tab to return here. iTube
        will finish signing in automatically.
      </p>
      {manual || copied ? (
        <a
          href={request.verification_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {copied ? "Code copied · Open Google" : "Continue to Google"}
        </a>
      ) : (
        <button className="connect" onClick={activate}>
          Copy code and open Google
        </button>
      )}
      <small>{request.verification_url}</small>
    </>
  );
}
function App() {
  const [user, login] = useState<Client>();
  const [code, prompt] = useState<Activation>();
  const [busy, wait] = useState(false);
  const [tab, select] = useState<Tab>("Home");
  const [query, search] = useState("");
  const [showSearch, toggle] = useState(false);
  const [message, say] = useState("");
  const [items, fill] = useState<Video[]>([]);
  const [item, open] = useState<Video>();
  const [version, refresh] = useState(0);
  const [personal, confirm] = useState(false);
  const [details, expand] = useState(false);
  const pageY = useRef(0);

  async function signIn(saved?: string) {
    wait(true);
    say("Connecting to YouTube…");
    try {
      const yt = await account;
      yt.session.on("update-credentials", () => remember(yt));
      const pending = !saved && restore();
      if (pending) {
        prompt(pending);
        say("Checking approval…");
        // A browser may discard the original page during device approval.
        // Resume polling the same device grant instead of creating a new code.
        const oauth = yt.session.oauth;
        oauth.client_id = await oauth.getClientID();
        await new Promise<void>((resolve, reject) => {
          yt.session.once("auth-error", reject);
          yt.session.once("auth", () => {
            yt.session.logged_in = true;
            resolve();
          });
          oauth.pollForAccessToken(pending);
        });
      } else {
        if (!saved)
          yt.session.once("auth-pending", (request) => {
            sessionStorage.setItem(
              pendingKey,
              JSON.stringify({
                request,
                expires: Date.now() + request.expires_in * 1000,
              }),
            );
            prompt(request);
            say("");
          });
        await yt.session.signIn(saved ? JSON.parse(saved) : undefined);
      }
      remember(yt);
      login(yt);
      say("");
    } catch {
      sessionStorage.removeItem(credentials);
      say("Could not sign in. Reload and try again.");
    } finally {
      sessionStorage.removeItem(pendingKey);
      prompt(undefined);
      wait(false);
    }
  }
  useEffect(() => {
    const saved = sessionStorage.getItem(credentials);
    if (saved || restore()) void signIn(saved || undefined);
    const back = () => {
      open(undefined);
      requestAnimationFrame(() => window.scrollTo(0, pageY.current));
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    if (!user) return;
    let active = true;
    fill([]);
    say("Loading…");
    void browse(user, tab, query)
      .then((list) => {
        if (!active) return;
        fill(list);
        say(
          list.length
            ? ""
            : "No videos returned. Check your account and try again.",
        );
      })
      .catch(() => {
        if (active)
          say("Feed unavailable. Try refreshing or signing in again.");
      });
    return () => {
      active = false;
    };
  }, [user, query, tab, version]);
  function play(v: Video) {
    pageY.current = scrollY;
    history.pushState({}, "");
    open(v);
    window.scrollTo(0, 0);
  }
  if (item)
    return <Player item={item} user={user} exit={() => history.back()} />;
  return (
    <main>
      <div className="top">
        <header>
          {showSearch ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                search(String(new FormData(e.currentTarget).get("q")).trim());
                toggle(false);
              }}
            >
              <button
                type="button"
                aria-label="Back"
                onClick={() => toggle(false)}
              >
                <ChevronLeft />
              </button>
              <input
                name="q"
                type="search"
                placeholder="Search YouTube"
                aria-label="Search"
                autoFocus
              />
              <button aria-label="Submit">
                <Search />
              </button>
            </form>
          ) : (
            <>
              <span className="brand">
                <img src="/icon.svg" alt="" />
                iTube
              </span>
              <div className="actions">
                {user && (
                  <>
                    <button
                      aria-label="Refresh"
                      onClick={() => refresh((n) => n + 1)}
                    >
                      <RotateCw size={19} />
                    </button>
                    <button aria-label="Search" onClick={() => toggle(true)}>
                      <Search />
                    </button>
                  </>
                )}
                <button
                  aria-label="Test details"
                  onClick={() => expand(!details)}
                >
                  <Activity />
                </button>
              </div>
            </>
          )}
        </header>
        {user && (
          <div className="chips">
            <button aria-pressed="true" onClick={() => search("")}>
              {query || tab}
            </button>
            {!query && tab === "Home" && items.length > 0 && (
              <button
                aria-pressed={personal}
                onClick={() => confirm(!personal)}
              >
                {personal ? "✓ Recognized my feed" : "I recognize my feed"}
              </button>
            )}
          </div>
        )}
      </div>
      {details && (
        <section className="panel">
          <strong>Browser trial</strong>
          <p>
            {user ? "YouTube session active" : "Signed out"} ·{" "}
            {personal ? "Home confirmed by you" : "Home unconfirmed"}
          </p>
          <small>
            Compare Home, subscriptions and watch history with YouTube. The
            proxy handles account requests. Video plays directly from Google. No
            automatic fallback.
          </small>
          {user && (
            <button
              onClick={() => {
                sessionStorage.removeItem(credentials);
                location.reload();
              }}
            >
              <LogOut size={18} />
              Forget this session
            </button>
          )}
        </section>
      )}
      {!user && (
        <section className="intro">
          <h1>Find your next watch</h1>
          <p>
            Connect YouTube to see your recommendations, subscriptions and
            history.
          </p>
          {code && <ActivationCard request={code} />}
          {!busy && (
            <button className="connect" onClick={() => signIn()}>
              Sign in to YouTube
            </button>
          )}
          <small>
            Credentials pass through your server and stay in this tab’s session
            storage. Only approve the device code shown here.
          </small>
        </section>
      )}
      {message && (
        <p role="status" className="empty">
          {message}
        </p>
      )}
      {!user && <h2>Try direct playback</h2>}
      <div className="grid">
        {(user ? items : [sample]).map((c) => (
          <article key={c.id}>
            <button className="card" onClick={() => play(c)}>
              <div className="thumb">
                <img
                  loading="lazy"
                  decoding="async"
                  alt=""
                  src={"https://i.ytimg.com/vi/" + c.id + "/hqdefault.jpg"}
                />
                {c.duration && <b>{c.duration}</b>}
                {!!c.progress && <i style={{ width: c.progress + "%" }} />}
              </div>
              <div className="caption">
                <div
                  className="avatar"
                  style={{
                    background:
                      "hsl(" +
                      (((c.by.charCodeAt(0) || 0) * 43) % 360) +
                      " 45% 39%)",
                  }}
                >
                  {c.by[0] || <Play />}
                </div>
                <div>
                  <strong>{c.title}</strong>
                  <small>{c.by}</small>
                </div>
              </div>
            </button>
          </article>
        ))}
      </div>
      {user && (
        <nav>
          {(Object.keys(tabs) as Tab[]).map((t) => {
            const Icon = tabs[t];
            return (
              <button
                key={t}
                aria-current={tab === t && !query ? "page" : undefined}
                onClick={() => {
                  select(t);
                  search("");
                  window.scrollTo(0, 0);
                }}
              >
                <Icon />
                {t}
              </button>
            );
          })}
        </nav>
      )}
    </main>
  );
}
history.scrollRestoration = "manual";
createRoot(document.getElementById("root")!).render(<App />);
