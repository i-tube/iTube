import { useEffect, useState, type RefObject } from "react";
import { field, type Client } from "./browser";
import { Sheet } from "./library";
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
          <span>−{clock(Math.max(0, end - (drag ?? now)))}</span>
          <input
            aria-label="Live DVR"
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
        {end - now >= 3 ? "Go live" : "● LIVE"}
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
        if (!closed) notice("Chat unavailable here.");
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
        Live chat
      </button>
      {open && (
        <Sheet title="Live chat" close={() => toggle(false)}>
          <div className="list">
            <a
              href={"https://www.youtube.com/watch?v=" + id}
              target="_blank"
              rel="noreferrer"
            >
              Join chat on YouTube ↗
            </a>
            <small>Read only · Latest first</small>
            {status && <p>{status}</p>}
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
