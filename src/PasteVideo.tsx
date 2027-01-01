import { withProtocol } from "./searchPrivacy";
import { tr } from "./locale";
import {
  ClipboardPaste,
  ListPlus,
  Play,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { pasteDetails } from "./logos";
import { useEffect, useRef, useState } from "react";
import type { Video } from "./browser";
import { clock } from "./chapters";
import { Sheet, Thumbnail } from "./library";
import { cache } from "./navigation";
import { fromSharedText, linkTime } from "./sharedLinks";

type Action = (video: Video, time?: number) => void;
type Link = NonNullable<ReturnType<typeof fromSharedText>>;
type Batch = {
  links: Link[];
  lists: Map<string, string | undefined>;
  alternatives: Map<string, Link[]>;
};
type Paste = Batch | "manual" | "invalid";

function preview(text: string, previous?: Batch): Batch | undefined {
  const links = new Map(previous?.links.map((l) => [l.video.id, l])),
    lists = new Map(previous?.lists),
    alternatives = new Map(previous?.alternatives);
  let recognized = false;
  for (const token of withProtocol(text.slice(0, 4096))
    .replace(/(^|\s)[<("'“]+/g, "$1")
    .split(/\s+/)) {
    const link = fromSharedText(token);
    if (link) {
      recognized = true;
      const id = link.video.id;
      // Preserve the single-video action alongside a YouTube-generated Mix.
      if (/^https?:\/\//i.test(token)) {
        const mix = new URL(
          token.replace(/[>"'”.,!?)]+$/g, ""),
        ).searchParams.get("list");
        if (mix && /^RD[\w-]{1,98}$/.test(mix) && !lists.get(mix))
          lists.set(mix, id);
      }
      if (!links.has(id)) links.set(id, resolve(link));
      const variants = alternatives.get(id) ?? [];
      if (
        !variants.some(
          (l) =>
            l.time === link.time &&
            l.video.sectionEnd === link.video.sectionEnd,
        )
      )
        alternatives.set(id, [...variants, link]);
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
        ) {
          if (!lists.has(id)) lists.set(id, undefined);
          recognized = true;
        }
      } catch {}
    }
  }
  return recognized
    ? { links: [...links.values()], lists, alternatives }
    : undefined;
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
  enqueue: (items: Video[], first: boolean) => void,
  playlist: (id: string, seed?: string) => void,
) {
  const [paste, set] = useState<Paste>();
  const pending = useRef(false);
  const [excluded, omit] = useState(new Set<string>());
  const [timings, edit] = useState(
    new Map<string, { time?: number; end?: number }>(),
  );
  const [order, reorder] = useState<string[]>([]);
  const [extra, expand] = useState(false);
  const [notice, notify] = useState("");
  function review(text: string) {
    reorder([]);
    expand(false);
    notify("");
    edit(new Map());
    omit(new Set());
    set(preview(text) ?? "invalid");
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
      if (button.isConnected) {
        review("");
        set("manual");
      }
    } finally {
      pending.current = false;
    }
  }
  const data = typeof paste === "object" ? paste : undefined;
  const [details, update] = useState(new Map<string, Video>());
  useEffect(() => {
    if (!data) {
      update(new Map());
      return;
    }
    const controller = new AbortController();
    async function load() {
      for (const { video } of data!.links.slice(0, 10)) {
        if (controller.signal.aborted || document.hidden) return;
        if (video.by || details.has(video.id)) continue;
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
  const byId = new Map(links.map((l) => [l.video.id, l]));
  const sorted = order.length
    ? order.flatMap((id) => byId.get(id) ?? [])
    : links;
  function move(i: number, d: number) {
    const ids = sorted.map((l) => l.video.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    reorder(ids);
  }
  function append(text: string) {
    const next = preview(text, data);
    if (!next) {
      notify("No additional YouTube links found.");
      return;
    }
    const current = sorted.map((l) => l.video.id);
    reorder([...new Set([...current, ...next.links.map((l) => l.video.id)])]);
    set(next);
    expand(false);
    notify("");
  }
  const selected = sorted.filter((l) => !excluded.has(l.video.id));
  function queue(entries: Link[], first = false) {
    set(undefined);
    enqueue(
      entries.map(({ video, time }) => ({
        ...video,
        short: false,
        queueStart: time,
      })),
      first,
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
              {[...data.lists].map(([id, seed]) => (
                <button
                  key={id}
                  className="queueAll"
                  onClick={() => {
                    set(undefined);
                    playlist(id, seed);
                  }}
                >
                  {tr(id.startsWith("RD") ? "Open Mix · " : "Open playlist · ")}
                  {id}
                </button>
              ))}
              <details className="pasteTools">
                <summary>{tr("Organize and share")}</summary>
                <div>
                  <button
                    onClick={() => {
                      expand(!extra);
                      notify("");
                    }}
                  >
                    {tr("Paste more links")}
                  </button>
                  {links.length > 1 && (
                    <>
                      <button onClick={() => omit(new Set())}>
                        {tr("Select all")}
                      </button>
                      <button
                        onClick={() =>
                          omit(new Set(links.map((l) => l.video.id)))
                        }
                      >
                        {tr("Deselect all")}
                      </button>
                      {links.some((l) => l.video.short) &&
                        links.some((l) => !l.video.short) && (
                          <button
                            onClick={() =>
                              omit(
                                new Set(
                                  links
                                    .filter((l) => l.video.short)
                                    .map((l) => l.video.id),
                                ),
                              )
                            }
                          >
                            {tr("Exclude Shorts")}
                          </button>
                        )}
                    </>
                  )}
                  {!!links.length && (
                    <>
                      <button
                        disabled={!selected.length}
                        onClick={() => queue(selected, true)}
                      >
                        {tr("Queue next")} · {selected.length}
                      </button>
                      <CopyLinks links={selected} />
                    </>
                  )}
                </div>
                {extra && (
                  <input
                    type="text"
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-label={tr("Additional links")}
                    placeholder={tr("Additional links")}
                    value=""
                    onPaste={(e) => {
                      e.preventDefault();
                      append(e.clipboardData.getData("text/plain"));
                    }}
                    onChange={(e) => append(e.currentTarget.value)}
                  />
                )}
                {notice && <small role="status">{tr(notice)}</small>}
              </details>
              {sorted.map((link, i) => (
                <section className="pasteEntry" key={link.video.id}>
                  {links.length > 1 && (
                    <div className="pasteOrder">
                      <button
                        aria-label={tr("Move up")}
                        disabled={!i}
                        onClick={() => move(i, -1)}
                      >
                        <ArrowUp size={18} />
                      </button>
                      <button
                        aria-label={tr("Move down")}
                        disabled={i === sorted.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <ArrowDown size={18} />
                      </button>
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
                    </div>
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
                  {(data.alternatives.get(link.video.id)?.length ?? 0) > 1 && (
                    <div className="timeVariants">
                      {data.alternatives.get(link.video.id)!.map((alt, n) => (
                        <button
                          key={n}
                          aria-pressed={
                            link.time === alt.time &&
                            link.video.sectionEnd === alt.video.sectionEnd
                          }
                          onClick={() =>
                            edit((prev) =>
                              new Map(prev).set(link.video.id, {
                                time: alt.time,
                                end: alt.video.sectionEnd,
                              }),
                            )
                          }
                        >
                          {alt.time === undefined
                            ? tr("Resume")
                            : clock(alt.time) +
                              (alt.video.sectionEnd
                                ? " – " + clock(alt.video.sectionEnd)
                                : "")}
                        </button>
                      ))}
                    </div>
                  )}
                  <LinkOptions
                    key={link.time + "-" + link.video.sectionEnd}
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
    const text =
      location.origin + "/#share=" + encodeURIComponent(cleanLink(link));
    try {
      await navigator.clipboard.writeText(text);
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
      {status === tr("Clipboard unavailable") && (
        <ManualCopy
          text={
            location.origin + "/#share=" + encodeURIComponent(cleanLink(link))
          }
        />
      )}
    </details>
  );
}

function cleanLink(link: Link) {
  const target = new URL(
    link.video.short
      ? "https://www.youtube.com/shorts/" + link.video.id
      : "https://youtu.be/" + link.video.id,
  );
  if (link.time !== undefined) target.searchParams.set("t", String(link.time));
  if (link.video.sectionEnd)
    target.searchParams.set("end", String(link.video.sectionEnd));
  return target.href;
}
function ManualCopy({ text }: { text: string }) {
  return (
    <textarea
      readOnly
      value={text}
      aria-label={tr("Select links to copy")}
      onFocus={(e) => e.currentTarget.select()}
    />
  );
}
function CopyLinks({ links }: { links: Link[] }) {
  const text = links.map(cleanLink).join("\n");
  const [status, tell] = useState<{ value: string; ok: boolean }>();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      tell({ value: text, ok: true });
    } catch {
      tell({ value: text, ok: false });
    }
  }
  return (
    <>
      <button disabled={!text} onClick={copy}>
        {tr("Copy clean YouTube links")}
      </button>
      {!!text &&
        status?.value === text &&
        (status.ok ? (
          <small role="status">{tr("Links copied")}</small>
        ) : (
          <ManualCopy text={text} />
        ))}
    </>
  );
}
