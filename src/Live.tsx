import { tr } from "./locale";
import { useEffect, useState, type RefObject } from "react";
import { browse, type Video, field, type Client } from "./browser";
import { calendar } from "./calendar";
import { read, Sheet } from "./library";
import { clock } from "./chapters";

export function LiveTimeline({
  media,
}: {
  media: RefObject<HTMLMediaElement | null>;
}) {
  const [range, set] = useState<number[]>([]);
  const [drag, seek] = useState<number>();
  useEffect(() => {
    function tick() {
      const v = media.current;
      if (document.hidden || !v) return;
      const r = v.seekable,
        i = r.length - 1;
      set(
        i >= 0 && Number.isFinite(r.end(i))
          ? [r.start(i), r.end(i), v.currentTime]
          : [],
      );
    }
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [media]);
  const [start, end, now] = range;
  function jump(target: number) {
    const v = media.current;
    if (v && v.seekable.length) {
      const i = v.seekable.length - 1;
      v.currentTime = Math.max(
        v.seekable.start(i),
        Math.min(target, v.seekable.end(i) - 0.25),
      );
    }
    seek(undefined);
  }
  return (
    <div className="liveTimeline">
      {end > start + 5 && (
        <>
          <details className="dvrOffsets">
            <summary aria-label={tr("Behind live edge")}>
              −{clock(Math.max(0, end - (drag ?? now)))}
            </summary>
            <div>
              {[30, 60, 300].map((s) => (
                <button
                  key={s}
                  onClick={(e) => {
                    jump(now - s);
                    e.currentTarget.closest("details")!.open = false;
                  }}
                >
                  −{clock(s)}
                </button>
              ))}
            </div>
          </details>
          <input
            aria-label={tr("Live DVR")}
            type="range"
            min={start}
            max={end}
            value={drag ?? now}
            onChange={(e) => {
              const target = +e.currentTarget.value;
              if (e.currentTarget.matches(":active")) seek(target);
              else jump(target);
            }}
            onPointerUp={(e) => jump(+e.currentTarget.value)}
            onPointerCancel={() => seek(undefined)}
          />
        </>
      )}
      <button disabled={!end || end - now < 3} onClick={() => jump(Infinity)}>
        {end - now >= 3 ? tr("Go live") : tr("● LIVE")}
      </button>
    </div>
  );
}

function continuation(data: any) {
  const c = data?.continuations?.[0];
  return (
    c?.timedContinuationData ||
    c?.invalidationContinuationData ||
    c?.reloadContinuationData
  );
}
export function LiveChat({ id, user }: { id: string; user: Client }) {
  const [open, toggle] = useState(false);
  const [lines, set] = useState<string[]>([]);
  const [status, notice] = useState("");
  useEffect(() => {
    if (!open) return;
    let closed = false,
      timer: number,
      loading = false,
      token: string;
    const messages = new Map<string, string>();
    async function poll() {
      if (document.hidden || closed || loading) return;
      loading = true;
      try {
        if (!token) {
          notice("Connecting…");
          const page = await user.actions.execute("/next", {
            client: "WEB",
            videoId: id,
          });
          if (closed) return;
          token = continuation(
            field(page.data, "liveChatRenderer"),
          )?.continuation;
        }
        if (!token) throw Error();
        const result = await user.actions.execute("/live_chat/get_live_chat", {
          client: "WEB",
          continuation: token,
        });
        if (closed) return;
        const chat = result.data?.continuationContents?.liveChatContinuation;
        if (!chat) throw Error();
        for (const a of chat.actions || []) {
          const m = a.addChatItemAction?.item?.liveChatTextMessageRenderer;
          if (m?.id)
            messages.set(
              m.id,
              (m.authorName?.simpleText || "") +
                " · " +
                (m.message?.runs || [])
                  .map((r: any) => r.text || r.emoji?.shortcuts?.[0] || "")
                  .join(""),
            );
          const deleted =
            a.markChatItemAsDeletedAction?.targetItemId ||
            a.removeChatItemAction?.targetItemId;
          if (deleted) messages.delete(deleted);
        }
        while (messages.size > 100)
          messages.delete(messages.keys().next().value!);
        set(Array.from(messages.values()).reverse());
        notice(messages.size ? "" : "Waiting for messages…");
        const next = continuation(chat);
        if (!next?.continuation) throw Error();
        token = next.continuation;
        timer = window.setTimeout(
          poll,
          Math.min(30000, Math.max(4000, Number(next.timeoutMs) || 5000)),
        );
      } catch {
        if (!closed) {
          notice("Chat unavailable here.");
          token = "";
          timer = window.setTimeout(poll, 15000);
        }
      } finally {
        loading = false;
      }
    }
    function visibility() {
      clearTimeout(timer);
      void poll();
    }
    set([]);
    void poll();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      closed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [id, user, open]);
  return (
    <>
      <button className="chatButton" onClick={() => toggle(true)}>
        {tr("Live chat")}
      </button>
      {open && (
        <Sheet title={tr("Live chat")} close={() => toggle(false)}>
          <div className="list">
            <a
              href={"https://www.youtube.com/watch?v=" + id}
              target="_blank"
              rel="noreferrer"
            >
              {tr("Join chat on YouTube ↗")}
            </a>
            <small>{tr("Read only · Latest first")}</small>
            {status && <p>{tr(status)}</p>}
            {lines.map((l, i) => (
              <div key={i} dir="auto">
                {l}
              </div>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

export function useDestinations(user: Client, active: boolean) {
  const [rows, set] = useState<Video[]>([]),
    [loading, wait] = useState("");
  useEffect(() => {
    if (!active) return;
    let alive = true;
    wait("Checking subscriptions…");
    browse(user, "Subscriptions", "").then(
      (p) => {
        if (alive) {
          set(p.items);
          wait("");
        }
      },
      () => {
        if (alive) wait("Subscriptions unavailable");
      },
    );
    return () => {
      alive = false;
    };
  }, [active, user]);
  return { rows, loading };
}
export function LiveGuide({
  list,
  loading,
  subscriptions,
}: {
  list: Video[];
  loading: string;
  subscriptions: Video[];
}) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const upcoming = list
    .filter((v) => v.upcoming && v.upcoming > now)
    .sort((a, b) => a.upcoming! - b.upcoming!);
  const followed = new Set(
    [
      ...subscriptions.map((v) => v.channel),
      ...read<{ id: string }[]>("following", []).map((x) => x.id),
    ].filter(Boolean),
  );
  return (
    <section className="lab">
      <h2>
        {tr("Live now · ")}
        {list.filter((v) => v.live).length}
      </h2>
      <small>
        {loading ||
          list.filter((v) => v.live && followed.has(v.channel)).length +
            " from your channels"}
      </small>
      {!!upcoming.length && (
        <>
          <h3>{tr("Starting soon")}</h3>
          {upcoming.map((v) => (
            <button key={v.id} onClick={() => calendar(v)}>
              {v.title} · {clock((v.upcoming! - now) / 1000)}
              {tr(" · Add to calendar")}
            </button>
          ))}
        </>
      )}
    </section>
  );
}
export function ReplayChat({
  token,
  user,
  media,
}: {
  token: string;
  user: Client;
  media: RefObject<HTMLMediaElement | null>;
}) {
  const [open, toggle] = useState(false),
    [lines, update] = useState<string[]>([]),
    [status, tell] = useState("");
  useEffect(() => {
    if (!open) return;
    let alive = true,
      cursor = token,
      timer = 0,
      last = 0,
      loaded = -1,
      pending = false,
      version = 0;
    const rows = new Map<string, { time: number; text: string }>();
    async function tick() {
      const el = media.current;
      if (!el || document.hidden || !alive) return;
      const now = el.currentTime;
      if (now < last - 2 || now - last > 45) {
        version++;
        cursor = token;
        loaded = -1;
        rows.clear();
        update([]);
      }
      last = now;
      const visible = [...rows.values()]
        .filter((r) => r.time <= now && r.time >= now - 90)
        .slice(-80)
        .reverse()
        .map((r) => r.text);
      update(visible);
      if (pending || !cursor || loaded > now + 5 || Date.now() < timer) return;
      const generation = version;
      pending = true;
      try {
        const res = await user.actions.execute(
          "/live_chat/get_live_chat_replay",
          {
            client: "WEB",
            continuation: cursor,
            currentPlayerState: {
              playerOffsetMs: String(Math.floor(now * 1000)),
            },
          },
        );
        if (!alive || generation !== version) return;
        const chat = res.data?.continuationContents?.liveChatContinuation;
        if (!chat) throw Error();
        for (const a of chat.actions || []) {
          const r = a.replayChatItemAction,
            time = Number(r?.videoOffsetTimeMsec) / 1000;
          if (!Number.isFinite(time)) continue;
          loaded = Math.max(loaded, time);
          for (const x of r.actions || []) {
            const m = x.addChatItemAction?.item?.liveChatTextMessageRenderer;
            if (m?.id)
              rows.set(m.id, {
                time,
                text:
                  clock(time) +
                  " · " +
                  (m.authorName?.simpleText || "") +
                  " · " +
                  (m.message?.runs || [])
                    .map((w: any) => w.text || w.emoji?.shortcuts?.[0] || "")
                    .join(""),
              });
            const del =
              x.markChatItemAsDeletedAction?.targetItemId ||
              x.removeChatItemAction?.targetItemId;
            if (del) rows.delete(del);
          }
        }
        while (rows.size > 500) rows.delete(rows.keys().next().value!);
        const next =
          chat.continuations?.[0]?.liveChatReplayContinuationData?.continuation;
        cursor = next && next !== cursor ? next : "";
        tell("");
      } catch {
        if (alive) {
          cursor = "";
          tell(tr("Replay unavailable here."));
        }
      } finally {
        pending = false;
        timer = Date.now() + 2500;
      }
    }
    update([]);
    void tick();
    const id = setInterval(tick, 500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [open, user, token, media]);
  return (
    <>
      <button className="chatButton" onClick={() => toggle(true)}>
        {tr("Chat replay")}
      </button>
      {open && (
        <Sheet title={tr("Chat replay")} close={() => toggle(false)}>
          <div className="list">
            {status || (!lines.length && "No messages at this point.")}
            {lines.map((l, i) => (
              <p key={i}>{l}</p>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}
