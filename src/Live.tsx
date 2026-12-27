import { tr } from "./locale";
import { useEffect, useState, type RefObject } from "react";
import { browse, type Video, field, type Client } from "./browser";
import { calendar, eventFile, downloadCalendar } from "./calendar";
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
function useScheduleClock() {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    let timer: number | undefined;
    function refresh() {
      window.clearInterval(timer);
      if (document.hidden) return;
      tick(Date.now());
      timer = window.setInterval(() => tick(Date.now()), 1000);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);
  return now;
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
  const now = useScheduleClock();
  const [query, search] = useState(""),
    [scope, filter] = useState("All");
  const [picked, select] = useState(new Set<string>());
  const [alert, remind] = useState(10),
    [duration, reserve] = useState(60);
  const [message, tell] = useState("");
  const upcoming = list
    .filter((v) => v.upcoming && v.upcoming > now && !v.live)
    .sort((a, b) => a.upcoming! - b.upcoming!);
  const followed = new Set(
    [
      ...subscriptions.map((v) => v.channel),
      ...read<{ id: string }[]>("following", []).map((x) => x.id),
    ].filter(Boolean),
  );
  const fromChannels = (v: Video) =>
    followed.has(v.channel) || subscriptions.some((s) => s.id === v.id);
  const locale = document.documentElement.lang;
  const date = new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const matches = upcoming.filter(
    (v) =>
      (v.title + " " + v.by)
        .toLocaleLowerCase()
        .includes(query.trim().toLocaleLowerCase()) &&
      (scope === "All" ||
        (scope === "My channels" && fromChannels(v)) ||
        (scope === "Next 24 hours" && v.upcoming! <= now + 86400000) ||
        (scope === "Selected" && picked.has(v.id))),
  );
  const selected = upcoming.filter((v) => picked.has(v.id));
  const overlap = selected.some(
    (v, i) =>
      i > 0 && selected[i - 1].upcoming! + duration * 60000 > v.upcoming!,
  );
  function toggle(rows: Video[], on: boolean) {
    const next = new Set(picked);
    for (const v of rows)
      if (on) next.add(v.id);
      else next.delete(v.id);
    select(next);
    tell("");
  }
  async function exportEvents(share: boolean) {
    const file = eventFile(selected, alert, duration);
    if (!file) {
      tell(tr("No future events selected"));
      return;
    }
    if (!share) {
      downloadCalendar(file);
      tell(tr("Import the file and check the alerts in your calendar."));
      return;
    }
    try {
      if (!navigator.canShare?.({ files: [file] })) throw Error();
      await navigator.share({ files: [file] });
      tell("");
    } catch (e) {
      if ((e as Error)?.name !== "AbortError")
        tell(tr("File sharing unavailable. Use Download calendar."));
    }
  }
  return (
    <section className="lab liveAgenda">
      <h2>
        {tr("Live now · ")}
        {list.filter((v) => v.live).length}
      </h2>
      <small>
        {loading
          ? tr(loading)
          : list.filter((v) => v.live && fromChannels(v)).length +
            " " +
            tr("from your channels")}
      </small>
      {!!upcoming.length && (
        <>
          <h3>{tr("Starting soon")}</h3>
          <small>{time.resolvedOptions().timeZone}</small>
          <input
            type="search"
            aria-label={tr("Find scheduled streams")}
            placeholder={tr("Title or channel")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label={tr("Filter schedule")}
            value={scope}
            onChange={(e) => filter(e.target.value)}
          >
            {["All", "My channels", "Next 24 hours", "Selected"].map((x) => (
              <option key={x} value={x}>
                {tr(x)}
              </option>
            ))}
          </select>
          <div className="labRow">
            <button
              disabled={!matches.length}
              onClick={() => toggle(matches, true)}
            >
              {tr("Select matches")}
            </button>
            <button
              disabled={!selected.length}
              onClick={() => toggle(selected, false)}
            >
              {tr("Deselect all")}
            </button>
          </div>
          {!matches.length && <small>{tr("No matches")}</small>}
          {matches.map((v, i) => (
            <div key={v.id}>
              {(!i ||
                new Date(v.upcoming!).toDateString() !==
                  new Date(matches[i - 1].upcoming!).toDateString()) && (
                <h4>{date.format(v.upcoming)}</h4>
              )}
              <div className="eventRow">
                <label>
                  <input
                    type="checkbox"
                    aria-label={tr("Select stream") + " " + v.title}
                    checked={picked.has(v.id)}
                    onChange={(e) => toggle([v], e.target.checked)}
                  />
                </label>
                <button onClick={() => calendar(v)}>
                  <small>
                    {time.format(v.upcoming)}
                    {v.by && " · " + v.by}
                  </small>
                  <span>
                    {v.title} · {clock((v.upcoming! - now) / 1000)}
                    {tr(" · Add to calendar")}
                  </span>
                </button>
              </div>
            </div>
          ))}
          {selected.length > 0 && (
            <div className="eventExport">
              <strong>
                {tr("Selected")} · {selected.length}
              </strong>
              <label>
                {tr("Calendar alert")}
                <select
                  value={alert}
                  onChange={(e) => {
                    remind(+e.target.value);
                    tell("");
                  }}
                >
                  {[-1, 0, 5, 10, 15, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n < 0
                        ? tr("None")
                        : n === 0
                          ? tr("At start")
                          : n + " min " + tr("before")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr("Reserve time")}
                <select
                  value={duration}
                  onChange={(e) => {
                    reserve(+e.target.value);
                    tell("");
                  }}
                >
                  {[15, 30, 60, 90, 120, 180].map((n) => (
                    <option key={n} value={n}>
                      {n} min
                    </option>
                  ))}
                </select>
              </label>
              {overlap && <small>{tr("Selected time slots overlap.")}</small>}
              {alert > 0 && selected[0].upcoming! <= now + alert * 60000 && (
                <small>{tr("An alert time has already passed.")}</small>
              )}
              <button onClick={() => exportEvents(false)}>
                {tr("Download calendar")}
              </button>
              {typeof navigator.share === "function" && (
                <button onClick={() => exportEvents(true)}>
                  {tr("Share calendar file")}
                </button>
              )}
              <small role="status">{message}</small>
            </div>
          )}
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
