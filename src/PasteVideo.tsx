import { tr } from "./locale";
import { ClipboardPaste, ListPlus, Play } from "lucide-react";
import { pasteDetails } from "./logos";
import { useEffect, useRef, useState } from "react";
import type { Video } from "./browser";
import { clock } from "./chapters";
import { Sheet, Thumbnail } from "./library";
import { cache } from "./navigation";
import { fromSharedText, linkTime } from "./sharedLinks";

type Action = (video: Video, time?: number) => void;
type Link = NonNullable<ReturnType<typeof fromSharedText>>;
type Paste = { links: Link[]; lists: string[] } | "manual" | "invalid";

function preview(text: string): Paste {
  const links = new Map<string, Link>(),
    lists = new Set<string>();
  for (const token of text
    .slice(0, 4096)
    .replace(/(^|\s)[<("'“]+/g, "$1")
    .split(/\s+/)) {
    const link = fromSharedText(token);
    if (link) {
      if (!links.has(link.video.id)) links.set(link.video.id, resolve(link));
    } else if (/^https?:\/\//i.test(token)) {
      try {
        const u = new URL(token.replace(/[>"'”.,!?)]+$/g, "")),
          id = u.searchParams.get("list");
        if (
          [
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
          ].includes(u.hostname) &&
          !u.port &&
          !u.username &&
          !u.password &&
          u.pathname === "/playlist" &&
          id &&
          /^[\w-]{2,100}$/.test(id)
        )
          lists.add(id);
      } catch {}
    }
  }
  return links.size || lists.size
    ? { links: [...links.values()], lists: [...lists] }
    : "invalid";
}
function resolve(link: Link) {
  // A copied title may contain private message text. Only reuse titles
  // already loaded by this profile, never a search or a clipboard label.
  for (const page of cache.values()) {
    const item = page.items.find(
      (v) => v.id === link.video.id && !!v.short === !!link.video.short,
    );
    if (item?.title)
      return {
        ...link,
        video: {
          ...item,
          queueStart: undefined,
          sectionEnd: link.video.sectionEnd,
          short: link.video.short,
        },
      };
  }
  link.video.title = link.video.short ? "YouTube Short" : "YouTube video";
  return link;
}

export function usePasteVideo(
  play: Action,
  enqueue: (items: Video[]) => void,
  playlist: (id: string) => void,
) {
  const [paste, set] = useState<Paste>();
  const pending = useRef(false);
  const [excluded, omit] = useState(new Set<string>());
  const [timings, edit] = useState(
    new Map<string, { time?: number; end?: number }>(),
  );
  function review(text: string) {
    edit(new Map());
    omit(new Set());
    set(preview(text));
  }
  async function readClipboard(event: React.MouseEvent<HTMLButtonElement>) {
    if (pending.current) return;
    const button = event.currentTarget;
    pending.current = true;
    try {
      // WebKit requires this call directly in the user's tap handler.
      const text = await navigator.clipboard.readText();
      if (button.isConnected) review(text);
    } catch {
      if (button.isConnected) set("manual");
    } finally {
      pending.current = false;
    }
  }
  const data = typeof paste === "object" ? paste : undefined;
  const [details, update] = useState(new Map<string, Video>());
  useEffect(() => {
    update(new Map());
    if (!data) return;
    const controller = new AbortController();
    async function load() {
      for (const { video } of data!.links.slice(0, 10)) {
        if (controller.signal.aborted || document.hidden) return;
        if (video.by) continue;
        try {
          const item = await pasteDetails(video, controller.signal);
          if (!controller.signal.aborted)
            update((prev) => new Map(prev).set(item.id, item));
        } catch {
          /* The ID and thumbnail are still playable. */
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [data]);
  const links =
    data?.links.map((l) => {
      const timing = timings.get(l.video.id);
      return {
        time: timing ? timing.time : l.time,
        video: {
          ...(details.get(l.video.id) ?? l.video),
          sectionEnd: timing ? timing.end : l.video.sectionEnd,
        },
      };
    }) ?? [];
  const selected = links.filter((l) => !excluded.has(l.video.id));
  function queue(entries: Link[]) {
    set(undefined);
    enqueue(
      entries.map(({ video, time }) => ({
        ...video,
        short: false,
        queueStart: time,
      })),
    );
  }
  return {
    review,
    active: !!paste,
    button: (
      <button
        aria-label={tr("Paste YouTube link")}
        title={tr("Paste YouTube link")}
        onClick={readClipboard}
      >
        <ClipboardPaste size={22} />
      </button>
    ),
    sheet: paste && (
      <Sheet title={tr("Paste YouTube link")} close={() => set(undefined)}>
        <div className="pasteVideo">
          {data ? (
            <>
              {links.length > 1 && (
                <button
                  className="queueAll"
                  disabled={!selected.length}
                  onClick={() => queue(selected)}
                >
                  {tr(excluded.size ? "Queue selected " : "Queue all ")}
                  {selected.length}
                  {selected.length === 1 ? tr(" video") : tr(" videos")}
                </button>
              )}
              {data.lists.map((id) => (
                <button
                  key={id}
                  className="queueAll"
                  onClick={() => {
                    set(undefined);
                    playlist(id);
                  }}
                >
                  {tr("Open playlist · ")}
                  {id}
                </button>
              ))}
              {links.map((link) => (
                <section className="pasteEntry" key={link.video.id}>
                  {links.length > 1 && (
                    <label className="row">
                      {tr("Include in queue")}
                      <input
                        type="checkbox"
                        checked={!excluded.has(link.video.id)}
                        onChange={() => {
                          const next = new Set(excluded);
                          if (!next.delete(link.video.id))
                            next.add(link.video.id);
                          omit(next);
                        }}
                      />
                    </label>
                  )}
                  <div className="pastePreview">
                    <div className="thumb">
                      <Thumbnail
                        id={link.video.id}
                        short={link.video.short}
                        priority
                      />
                    </div>
                    <div>
                      <strong>{link.video.title}</strong>
                      {link.video.by && <small>{link.video.by}</small>}
                      <small>
                        {link.time !== undefined
                          ? tr("Start at") +
                            " " +
                            clock(link.time) +
                            (link.video.sectionEnd
                              ? " – " + clock(link.video.sectionEnd)
                              : "")
                          : "youtu.be/" + link.video.id}
                      </small>
                    </div>
                  </div>
                  <LinkOptions
                    link={link}
                    apply={(time, end) => {
                      edit((prev) =>
                        new Map(prev).set(link.video.id, { time, end }),
                      );
                    }}
                  />
                  <div className="pasteChoices">
                    <button
                      onClick={() => {
                        set(undefined);
                        play(link.video, link.time);
                      }}
                    >
                      <Play size={18} fill="currentColor" />
                      {tr("Play now")}
                    </button>
                    <button onClick={() => queue([link])}>
                      <ListPlus size={21} />
                      {tr("Add to queue")}
                    </button>
                  </div>
                  {link.video.short && (
                    <small>
                      {tr("Queued Shorts play once in the regular player.")}
                    </small>
                  )}
                </section>
              ))}{" "}
            </>
          ) : (
            <>
              <p role="status">
                {paste === "manual"
                  ? tr(
                      "Clipboard unavailable. Touch and hold the field to paste a link.",
                    )
                  : tr(
                      "No YouTube link found. Paste a video, Short, live or playlist link below.",
                    )}
              </p>
              <input
                type="url"
                aria-label={tr("YouTube link")}
                placeholder={tr("Paste YouTube link")}
                value=""
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                onPaste={(e) => {
                  e.preventDefault();
                  review(e.clipboardData.getData("text/plain"));
                }}
                onChange={(e) => review(e.currentTarget.value)}
              />
            </>
          )}
        </div>
      </Sheet>
    ),
  };
}

function LinkOptions({
  link,
  apply,
}: {
  link: Link;
  apply: (time?: number, end?: number) => void;
}) {
  const [start, begin] = useState(
    link.time === undefined ? "" : clock(link.time),
  );
  const [end, stop] = useState(
    link.video.sectionEnd ? clock(link.video.sectionEnd) : "",
  );
  const [status, tell] = useState("");
  const ref = useRef<HTMLDetailsElement>(null);
  function save() {
    const a = linkTime(start),
      b = linkTime(end);
    if (
      (start.trim() && a === undefined) ||
      (end.trim() && (b === undefined || b <= (a ?? 0)))
    )
      return tell(tr("Enter valid times with the end after the start."));
    const t = a ?? (b ? 0 : undefined);
    apply(t, b);
    begin(t === undefined ? "" : clock(t));
    stop(b === undefined ? "" : clock(b));
    tell("");
    ref.current!.open = false;
  }
  async function copy() {
    const target = new URL(
      link.video.short
        ? "https://www.youtube.com/shorts/" + link.video.id
        : "https://youtu.be/" + link.video.id,
    );
    if (link.time !== undefined)
      target.searchParams.set("t", String(link.time));
    if (link.video.sectionEnd)
      target.searchParams.set("end", String(link.video.sectionEnd));
    try {
      await navigator.clipboard.writeText(
        location.origin + "/#share=" + encodeURIComponent(target.href),
      );
      tell(tr("Link copied"));
    } catch {
      tell(tr("Clipboard unavailable"));
    }
  }
  const dirty =
    start !== (link.time === undefined ? "" : clock(link.time)) ||
    end !== (link.video.sectionEnd ? clock(link.video.sectionEnd) : "");
  return (
    <details ref={ref} className="linkOptions">
      <summary>{tr("Timing and sharing")}</summary>
      <div>
        <label>
          {tr("Start time")}
          <input
            type="text"
            value={start}
            placeholder="0:00"
            onChange={(e) => {
              begin(e.target.value);
              tell("");
            }}
          />
        </label>
        {!link.video.short && (
          <label>
            {tr("Stop time")}
            <input
              type="text"
              value={end}
              placeholder="–"
              onChange={(e) => {
                stop(e.target.value);
                tell("");
              }}
            />
          </label>
        )}
      </div>
      <small>
        {tr("Use seconds or m:ss. Clear both times to resume normally.")}
      </small>
      <div>
        <button onClick={save}>{tr("Apply timing")}</button>
        <button disabled={dirty} onClick={copy}>
          {tr("Copy iTube link")}
        </button>
      </div>
      {status && <small role="status">{status}</small>}
    </details>
  );
}
