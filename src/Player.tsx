import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Activity, Play, RotateCw, X } from "lucide-react";
import { get, local, ratio, type Clip, type Stream } from "./api";
import { Card, back } from "./main";

type Stat = {
  event: string;
  mode: string;
  elapsed: number;
  position: number;
  buffer: number;
  ready: number;
  drops: number;
  frames: number;
  error: number;
};
const position = (n: number) =>
  Number.isFinite(n) ? Math.round(n * 10) / 10 : 0;
export function Player({ id, initial }: { id: string; initial?: Clip }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [clip, setClip] = useState<Clip | undefined>(initial);
  const [related, setRelated] = useState<Clip[]>([]);
  const [error, setError] = useState("");
  const [state, setState] = useState("Finding stream…");
  const [attempt, retry] = useState(0);
  const [stats, setStats] = useState<Stat[]>([]);
  const [open, show] = useState(false);
  useEffect(() => {
    window.scrollTo(0, 0);
    const v = ref.current!,
      controller = new AbortController(),
      { signal } = controller;
    let mode = "loading",
      seq = 0,
      stopped = false,
      started = false,
      token = "",
      live = false,
      restored = false;
    let engine: import("hls.js").default | undefined;
    let stallTimer = 0,
      loadTimer = 0,
      lastSave = 0,
      lastTrack = 0,
      lastSend = 0,
      count = 0,
      requests = 0;
    const start = performance.now();
    setError("");
    setState("Finding stream…");
    function note(event: string, send = true) {
      if (stopped) return;
      const quality = v.getVideoPlaybackQuality?.();
      let buffer = 0;
      for (let i = 0; i < v.buffered.length; i++)
        if (
          v.buffered.start(i) <= v.currentTime &&
          v.buffered.end(i) > v.currentTime
        )
          buffer = v.buffered.end(i) - v.currentTime;
      const row = {
        event,
        mode,
        elapsed: Math.round(performance.now() - start),
        position: position(v.currentTime),
        buffer: position(buffer),
        ready: v.readyState,
        drops: quality?.droppedVideoFrames || 0,
        frames: quality?.totalVideoFrames || 0,
        error: v.error?.code || 0,
      };
      setStats((prev) => [row, ...prev].slice(0, 40));
      // Only numeric fields and fixed labels. No URLs, identifiers, titles, or raw exceptions.
      if (
        send &&
        count < 60 &&
        (count < 8 || performance.now() - lastSend > 750 || event === "error")
      ) {
        count++;
        lastSend = performance.now();
        void fetch("/api/log", {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: "itube " + JSON.stringify(row),
          redirect: "error",
          keepalive: true,
        }).catch(() => {});
      }
    }
    function save(force = false) {
      const t = v.currentTime,
        d = v.duration,
        now = Date.now();
      if (live || !started || !isFinite(d) || !d || !t) return;
      if (force || now - lastSave >= 5000) {
        lastSave = now;
        try {
          localStorage.setItem("pos:" + id, JSON.stringify({ t, d }));
        } catch {}
      }
      if (
        token &&
        (force || now - lastTrack > 30000) &&
        (t > 10 || v.ended) &&
        now - lastTrack > 3000
      ) {
        lastTrack = now;
        const params = new URLSearchParams({
          tok: token,
          t: String(Math.round(t)),
          d: String(Math.round(d)),
          done: v.ended ? "1" : "0",
        });
        void fetch("/api/track?" + params, {
          keepalive: true,
          redirect: "error",
        })
          .then((r) => r.json())
          .then((data) => {
            if (!data.ok) note("progress-sync-failed", false);
          })
          .catch(() => {});
      }
    }
    function reset() {
      clearTimeout(stallTimer);
      clearTimeout(loadTimer);
      engine?.destroy();
      engine = undefined;
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
    function fail(reason: string) {
      if (stopped) return;
      note(reason);
      if (mode !== "mp4" && !live) {
        save(true);
        restored = false;
        void resolve(true);
        return;
      }
      stopped = true;
      seq++;
      reset();
      setState("");
      setError("Playback failed. Try again or reload to refresh your session.");
    }
    function play() {
      const current = seq;
      void v.play().catch((e) => {
        if (current !== seq || stopped || e.name === "AbortError") return;
        if (e.name === "NotAllowedError") {
          note("tap-required");
          setState("Play");
          clearTimeout(loadTimer);
        } else if (!v.error) fail("play-failed");
      });
    }
    async function resolve(fallback = false) {
      const current = ++seq;
      reset();
      mode = fallback ? "mp4" : "loading";
      setState(fallback ? "Trying MP4…" : "Finding stream…");
      loadTimer = window.setTimeout(
        () => {
          if (current === seq) fail("startup-timeout");
        },
        fallback ? 50000 : 24000,
      );
      try {
        const data = await get<Stream>(
          "/api/play?id=" + id + (fallback ? "&muxed=1" : "&hls=1"),
          signal,
        );
        if (current !== seq || stopped) return;
        setClip((prev) => ({ ...prev, ...data, id }));
        live = !!data.live;
        token = data.track || "";
        const url = data.hls || (!data.audio && data.video);
        if (!url || !/^\/api\/(hls[?\/]|media\/)/.test(url))
          return fail("no-compatible-stream");
        const pos = local(id) ?? data.resume;
        v.onloadedmetadata = () => {
          if (current !== seq) return;
          if (!live && !restored && isFinite(v.duration)) {
            const t = pos?.t || ratio(pos) * v.duration;
            if (t >= 10 && t < v.duration - 10) v.currentTime = t;
            restored = true;
          }
          note("metadata", false);
        };
        setState("Starting…");
        if (!data.hls) {
          mode = "mp4";
          v.src = url;
        } else if (
          (navigator.vendor === "Apple Computer, Inc." ||
            !window.MediaSource) &&
          (v.canPlayType("application/vnd.apple.mpegurl") ||
            v.canPlayType("application/x-mpegURL"))
        ) {
          mode = "native-hls";
          v.src = url;
        } else {
          const { default: Hls } = await import("hls.js");
          if (stopped || current !== seq) return;
          if (!Hls.isSupported()) return fail("hls-unsupported");
          mode = "hls.js";
          engine = new Hls({ maxBufferLength: 30, backBufferLength: 30 });
          engine.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal && current === seq) fail("hls-fatal");
          });
          engine.attachMedia(v);
          engine.loadSource(url);
        }
        note("attached");
        play();
      } catch {
        if (!stopped && current === seq) fail("resolve-failed");
      }
    }
    function listen(name: string, fn: () => void) {
      v.addEventListener(name, fn, { signal });
    }
    listen("error", () => {
      if (v.error && !stopped) fail("error");
    });
    listen("playing", () => {
      if (stopped) return;
      clearTimeout(loadTimer);
      clearTimeout(stallTimer);
      setState("");
      note("playing");
      if (!started) {
        started = true;
        lastTrack = Date.now();
        void get<{ videos: Clip[] }>("/api/related?id=" + id, signal)
          .then((data) => setRelated(data.videos.filter((c) => c.id !== id)))
          .catch(() => {});
      }
    });
    listen("pause", () => {
      if (!stopped && started && !v.ended) {
        clearTimeout(stallTimer);
        setState("");
        note("pause");
        save(true);
      }
    });
    listen("waiting", () => {
      if (v.paused || stopped) return;
      note("waiting");
      setState("Buffering…");
      clearTimeout(stallTimer);
      stallTimer = window.setTimeout(() => {
        if (!v.paused && v.readyState < 3) fail("buffer-timeout");
      }, 15000);
    });
    for (const name of ["seeking", "seeked", "stalled", "ended", "ratechange"])
      listen(name, () => {
        note(name);
        if (name === "ended") {
          save(true);
          setState("");
        }
      });
    listen("timeupdate", () => save());
    window.addEventListener("pagehide", () => save(true), { signal });
    const timer = setInterval(() => {
      if (!started || v.paused || document.hidden || stopped) return;
      note("sample", ++requests % 4 === 0);
    }, 3000);
    void resolve();
    return () => {
      save(true);
      stopped = true;
      seq++;
      controller.abort();
      clearInterval(timer);
      v.onloadedmetadata = null;
      reset();
    };
  }, [id, attempt]);
  const s = stats[0];
  return (
    <main className="watch">
      <header>
        <button aria-label="Back" onClick={back}>
          <ChevronLeft />
        </button>
        <strong>Now playing</strong>
        <button aria-label="Diagnostics" onClick={() => show(!open)}>
          <Activity />
        </button>
      </header>
      <div className="stage">
        <video ref={ref} controls playsInline preload="auto" />
        {state === "Play" ? (
          <button
            className="tap"
            onClick={() => ref.current?.play().catch(() => setState("Play"))}
          >
            <Play fill="currentColor" /> Play
          </button>
        ) : (
          state && (
            <span className="status" role="status">
              {state}
            </span>
          )
        )}
        {error && (
          <div className="failure" role="alert">
            {error}
            <button onClick={() => retry((i) => i + 1)}>
              <RotateCw size={17} /> Retry
            </button>
          </div>
        )}
      </div>
      {open && (
        <section className="panel">
          <div className="row">
            <strong>Playback diagnostics</strong>
            <button aria-label="Close diagnostics" onClick={() => show(false)}>
              <X />
            </button>
          </div>
          <p>
            {s?.mode} · {s?.buffer ?? 0}s buffered · {s?.drops ?? 0} of{" "}
            {s?.frames ?? 0} frames dropped
          </p>
          <div className="events">
            {stats.map((e, i) => (
              <div key={i}>
                {(e.elapsed / 1000).toFixed(1)}s · {e.event} · {e.position}s ·
                ready {e.ready}
                {e.error ? " · error " + e.error : ""}
              </div>
            ))}
          </div>
          <small>
            Playback metrics go to this server without video titles, IDs or
            stream URLs.
          </small>
        </section>
      )}
      <section className="details">
        <h1>{clip?.title || "Loading video…"}</h1>
        {clip?.channelId ? (
          <a href={"#channel/" + clip.channelId}>{clip.channel}</a>
        ) : (
          clip?.channel
        )}
      </section>
      {related.length > 0 && (
        <>
          <h2>Up next</h2>
          <div className="grid">
            {related.map((c) => (
              <Card key={c.id} clip={c} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}
