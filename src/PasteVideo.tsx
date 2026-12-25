import { tr } from "./locale";
import { ClipboardPaste, ListPlus, Play } from "lucide-react";
import { pasteDetails } from "./logos";
import { useEffect, useRef, useState } from "react";
import type { Video } from "./browser";
import { clock } from "./chapters";
import { Sheet, Thumbnail } from "./library";
import { cache } from "./navigation";
import { fromSharedText } from "./Preferences";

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
      return { ...link, video: { ...item, short: link.video.short } };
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
  async function readClipboard(event: React.MouseEvent<HTMLButtonElement>) {
    if (pending.current) return;
    const button = event.currentTarget;
    pending.current = true;
    try {
      // WebKit requires this call directly in the user's tap handler.
      const text = await navigator.clipboard.readText();
      if (button.isConnected) set(preview(text));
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
    data?.links.map((l) => ({
      ...l,
      video: details.get(l.video.id) ?? l.video,
    })) ?? [];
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
                <button className="queueAll" onClick={() => queue(links)}>
                  {tr("Queue all ")}
                  {links.length}
                  {tr(" videos")}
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
                        {link.time
                          ? "Start at " + clock(link.time)
                          : "youtu.be/" + link.video.id}
                      </small>
                    </div>
                  </div>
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
                  set(preview(e.clipboardData.getData("text/plain")));
                }}
                onChange={(e) => set(preview(e.currentTarget.value))}
              />
            </>
          )}
        </div>
      </Sheet>
    ),
  };
}
