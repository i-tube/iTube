import { indexDiscussion } from "./Find";
import { tr, german } from "./locale";
import { localStats } from "./locale";
import { Frame } from "./Seek";
import { isGuest } from "./guest";
import { CommentActions } from "./CommentActions";
import { reportError } from "./diagnostics";
import { useSheetGesture } from "./sheetGesture";
import { useProfile } from "./account";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  Search,
  ChevronDown,
  Info,
  Ellipsis,
  ExternalLink,
  Pin,
  X,
} from "lucide-react";
import { useCommentState } from "./commentState";
import {
  accepted,
  comments,
  watch,
  type Client,
  type Details,
} from "./browser";

type Props = {
  board?: Parameters<typeof Frame>[0]["board"];
  ancestors?: string[];
  memory?: ThreadMemory;

  jump?: (seconds: number) => void;
  loaded?: (rows: Row[], reply: boolean) => void;
  user: Client;
  id: string;
  media?: RefObject<HTMLMediaElement | null>;
};
type Row = Awaited<ReturnType<typeof comments>>["items"][number];

export function Body({
  body,
  media,
  afterSeek,
}: {
  body: string;
  media: Props["media"];
  afterSeek?: () => void;
}) {
  return (
    <p>
      {body
        .split(
          /(https?:\/\/[^\s<>]+|(?<![\w@])@[\p{L}\p{M}\p{N}_-]+(?:\.[\p{L}\p{M}\p{N}_-]+)*|\b(?:\d{1,2}:)?\d{1,3}:[0-5]\d\b)/giu,
        )
        .map((part, i) => {
          if (i % 2 === 0) return part;
          if (/^https?:/i.test(part))
            return (
              <a key={i} href={part} target="_blank" rel="noreferrer">
                {part}
              </a>
            );
          if (part.startsWith("@"))
            return (
              <a
                key={i}
                href={
                  "https://www.youtube.com/@" +
                  encodeURIComponent(part.slice(1))
                }
                target="_blank"
                rel="noreferrer"
              >
                {part}
              </a>
            );
          if (!media) return part;
          const seconds = part
            .split(":")
            .reduce((n, t) => n * 60 + Number(t), 0);
          return (
            <button
              className="stamp"
              key={i}
              onClick={() => {
                const v = media.current;
                if (v && seconds <= v.duration) {
                  v.currentTime = seconds;
                  afterSeek?.();
                }
              }}
            >
              {part}
            </button>
          );
        })}
    </p>
  );
}
// Short-lived in-memory views keep YouTube continuation handles out of storage.
type ThreadMemory = {
  positions: Map<number, number>;
  sort: number;
  until: number;
  threads: Map<string, { rows: Row[]; next: string; preview: boolean }>;
  expanded: Set<string>;
  full: Set<string>;
};
const discussions = new WeakMap<Client, Map<string, ThreadMemory>>();
function view(user: Client, id: string) {
  const views = discussions.get(user) ?? new Map<string, ThreadMemory>();
  discussions.set(user, views);
  for (const [key, value] of views)
    if (value.until < Date.now()) views.delete(key);
  const state: ThreadMemory = views.get(id) ?? {
    positions: new Map(),
    sort: 0,
    until: Date.now() + 300000,
    threads: new Map(),
    expanded: new Set(),
    full: new Set(),
  };
  views.delete(id);
  if (views.size >= 6) views.delete(views.keys().next().value!);
  views.set(id, state);
  return state;
}
function Comment({
  row,
  props,
  nested,
}: {
  row: Row;
  props: Props;
  nested: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [expanded, toggle] = useState(!!props.memory?.expanded.has(row.id));
  const [full, read] = useState(!!props.memory?.full.has(row.id));
  const [menu, open] = useState(false);
  const [translated, setTranslation] = useState("");
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState(false);
  const [original, showOriginal] = useState(true);
  const hold = useRef<{ x: number; y: number; timer: number } | undefined>(
    undefined,
  );
  function release() {
    clearTimeout(hold.current?.timer);
    hold.current = undefined;
  }
  useEffect(() => release, []);
  async function translate() {
    open(false);
    if (translated) {
      showOriginal(!original);
      return;
    }
    if (translating) return;
    setTranslating(true);
    setTranslationError(false);
    try {
      const result = await props.user.interact.translate(
        row.body,
        german ? "de" : "en",
        { video_id: props.id, comment_id: row.id },
      );
      const text = result.translated_content;
      if (!result.success || typeof text !== "string" || !text.trim())
        throw Error();
      setTranslation(text);
      showOriginal(false);
    } catch {
      setTranslationError(true);
    } finally {
      setTranslating(false);
    }
  }
  const url =
    "https://www.youtube.com/watch?v=" +
    props.id +
    "&lc=" +
    encodeURIComponent(row.id);
  const ancestors = props.ancestors ?? [];
  const replies = !!(
    row.replyCount &&
    row.replyToken &&
    ancestors.length < 4 &&
    !ancestors.includes(row.id)
  );

  return (
    <div ref={root} className={"comment" + (replies ? " threaded" : "")}>
      <div className="face">
        {row.avatar ? (
          <img loading="lazy" src={row.avatar} alt="" />
        ) : (
          row.author.replace(/^@/, "").slice(0, 1)
        )}
      </div>
      <div>
        <button
          className="commentMenu"
          aria-label={tr("Comment options")}
          aria-expanded={menu}
          onClick={() => open(!menu)}
        >
          <Ellipsis size={17} />
        </button>
        {menu && (
          <div className="commentOptions">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url);
                } catch {
                  window.prompt(tr("Copy link"), url);
                }
                open(false);
              }}
            >
              {tr("Copy link")}
            </button>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(row.body);
                } catch {
                  window.prompt(tr("Copy text"), row.body);
                }
                open(false);
              }}
            >
              {tr("Copy text")}
            </button>
            {!isGuest(props.user) && (
              <button disabled={translating} onClick={translate}>
                {original ? tr("Translate with YouTube") : tr("Show original")}
              </button>
            )}
            <a href={url} target="_blank" rel="noreferrer">
              {tr("View on YouTube")}
            </a>
          </div>
        )}
        {row.pinned && (
          <small>
            <Pin size={12} />
            {row.pinned}
          </small>
        )}
        <small>
          <span className={row.creator ? "creator" : undefined}>
            {row.author}
            {row.creator && tr(" · Creator")}
          </span>{" "}
          {row.age && <>· {localStats(row.age)}</>}{" "}
          {row.heart && (
            <span
              className="creatorHeart"
              aria-label={tr("Hearted by creator")}
            >
              ♥
            </span>
          )}
        </small>
        <div
          className="commentText"
          onPointerDown={(e) => {
            release();
            if (
              e.button !== 0 ||
              !e.isPrimary ||
              (e.target as Element).closest("a,button")
            )
              return;
            hold.current = {
              x: e.clientX,
              y: e.clientY,
              timer: window.setTimeout(() => {
                release();
                open(true);
              }, 480),
            };
          }}
          onPointerMove={(e) => {
            const h = hold.current;
            if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 9)
              release();
          }}
          onPointerCancel={release}
          onPointerLeave={release}
          onPointerUp={release}
          onContextMenu={(e) => {
            if (!(e.target as Element).closest("a,button")) {
              e.preventDefault();
              release();
              open(true);
            }
          }}
        >
          <Body
            body={
              !original
                ? translated
                : full || row.body.length <= 300
                  ? row.body
                  : row.body.slice(0, 280) + "…"
            }
            media={props.media}
          />
        </div>
        {translating && <small role="status">{tr("Translating…")}</small>}
        {translationError && (
          <small role="status">{tr("Translation unavailable")}</small>
        )}
        {translated && (
          <button className="readMore" onClick={() => showOriginal(!original)}>
            {original ? tr("Show translation") : tr("Show original")}
          </button>
        )}
        {original && row.body.length > 300 && (
          <button
            className="readMore"
            onClick={() => {
              if (full) props.memory?.full.delete(row.id);
              else props.memory?.full.add(row.id);
              read(!full);
            }}
          >
            {full ? tr("Show less") : tr("Read more")}
          </button>
        )}
        {!isGuest(props.user) && (
          <CommentActions row={row} id={props.id} user={props.user} url={url} />
        )}
        {replies && expanded && row.replyToken && (
          <Thread
            token={row.replyToken}
            parent={row.id}
            props={{ ...props, ancestors: [...ancestors, row.id] }}
          />
        )}
        {replies && (
          <button
            className="replies"
            aria-expanded={expanded}
            onClick={() => {
              if (expanded && root.current) {
                const list = root.current.closest(".commentList");
                if (
                  list &&
                  root.current.getBoundingClientRect().top <
                    list.getBoundingClientRect().top
                )
                  list.scrollTop +=
                    root.current.getBoundingClientRect().top -
                    list.getBoundingClientRect().top -
                    50;
              }
              if (expanded) props.memory?.expanded.delete(row.id);
              else props.memory?.expanded.add(row.id);
              toggle(!expanded);
            }}
          >
            {expanded
              ? tr("Hide replies")
              : row.replyCount +
                (row.replyCount === 1 ? tr(" reply") : tr(" replies"))}
            <ChevronDown size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
function Thread({
  token,
  parent,
  props,
}: {
  token: string;
  parent?: string;
  props: Props;
}) {
  const key = (props.memory?.sort ?? 0) + ":" + (parent || "root");
  const cached = props.memory?.threads.get(key);
  const [rows, set] = useState<Row[]>(cached?.rows || []);
  const [preview, limit] = useState(cached?.preview ?? !!parent);
  const [next, more] = useState(cached?.next ?? token);
  const [loading, busy] = useState(!cached);
  useEffect(() => {
    if (cached) props.loaded?.(cached.rows, !!parent);
  }, []);
  useLayoutEffect(() => {
    const threads = props.memory?.threads;
    if (!threads || !rows.length) return;
    if (rows.length > 200) {
      threads.delete(key);
      return;
    }
    if (!threads.has(key) && threads.size >= 24) return;
    threads.set(key, { rows, next, preview });
  }, [rows, next, preview]);

  const [error, fail] = useState(false);
  useEffect(() => {
    if (!loading || !next) return;
    let active = true;
    comments(props.user, next)
      .then((page) => {
        if (!active) return;
        props.loaded?.(
          page.items.filter((r) => !parent || r.id !== parent),
          !!parent,
        );
        set((prev) => {
          const ids = new Set(prev.map((r) => r.id));
          return prev.concat(
            page.items.filter((r) => {
              if (!r.id) return true;
              if (props.ancestors?.includes(r.id) || ids.has(r.id))
                return false;
              ids.add(r.id);
              return true;
            }),
          );
        });
        more(next === page.token ? "" : page.token);
      })
      .catch(() => {
        if (active) {
          reportError("comments");
          fail(true);
        }
      })
      .finally(() => {
        if (active) busy(false);
      });
    return () => {
      active = false;
    };
  }, [loading, next, props.user, parent]);
  return (
    <>
      {parent && !preview && rows.length > 1 && (
        <div className="threadTools">
          <button
            onClick={(e) =>
              e.currentTarget
                .closest(".comment")
                ?.scrollIntoView({ block: "start" })
            }
          >
            {tr("Parent comment")}
          </button>
          <button onClick={() => limit(true)}>{tr("Collapse replies")}</button>
        </div>
      )}
      {(preview ? rows.slice(0, 1) : rows).map((r, i) => (
        <Comment
          key={r.id || i}
          row={r}
          props={props}
          nested={parent !== undefined}
        />
      ))}
      {preview && rows.length > 1 ? (
        <button className="replies" onClick={() => limit(false)}>
          {tr("More replies ")}
          <ChevronDown size={16} />
        </button>
      ) : next ? (
        <button
          className="more"
          disabled={loading}
          onClick={() => {
            limit(false);
            fail(false);
            busy(true);
          }}
        >
          {loading ? (
            <span
              role="status"
              aria-label={tr("Loading")}
              className="activity"
            />
          ) : error ? (
            tr("Try again")
          ) : parent ? (
            tr("More replies")
          ) : (
            tr("More comments")
          )}
        </button>
      ) : (
        !rows.length && (
          <p>
            {tr("No ")}
            {parent ? tr("replies") : tr("comments")}
            {tr(" available")}
          </p>
        )
      )}
    </>
  );
}

function Composer({
  user,
  id,
  focus,
}: {
  user: Client;
  id: string;
  focus: boolean;
}) {
  const profile = useProfile(user);
  const [{ draft = "", busy: pending, error, sent }, patch] = useCommentState(
    user,
    id,
  );
  const message = error
    ? "Couldn’t confirm posting. Check YouTube before retrying."
    : sent
      ? "Comment sent to YouTube."
      : "";
  const input = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (focus) input.current?.focus();
  }, [focus]);
  async function post() {
    if (pending || !draft.trim()) return;
    if (!patch({ busy: true, error: false })) return;
    try {
      const response = await user.interact.comment(id, draft.trim());
      if (!accepted(response) || !response.data.actions?.length) throw Error();
      patch({ draft: "", sent: draft.trim() });
      if (input.current) input.current.style.height = "auto";
    } catch {
      reportError("action");
      patch({ error: true });
    } finally {
      patch({ busy: false });
    }
  }
  return (
    <footer>
      {draft.trim() && (
        <small>
          {tr("Public comment ")}
          {profile?.name ? "as " + profile.name : tr("on YouTube")}
        </small>
      )}
      {message && <small role="status">{tr(message)}</small>}
      {pending ? (
        <p className="sentNote" role="status">
          {tr("Sending · ")}
          {draft}
        </p>
      ) : (
        sent && !error && <p className="sentNote">{sent}</p>
      )}
      <div>
        <textarea
          aria-label={tr("Comment")}
          rows={1}
          placeholder={tr("Comment…")}
          maxLength={10000}
          disabled={pending}
          ref={input}
          value={pending ? "" : draft}
          onChange={(e) => {
            patch({ draft: e.target.value, error: false, sent: undefined });
            e.target.style.height = "auto";
            e.target.style.height = Math.min(e.target.scrollHeight, 112) + "px";
          }}
        />
        {draft.trim() ? (
          <button disabled={pending} onClick={post}>
            {pending ? tr("Posting…") : tr("Post")}
          </button>
        ) : (
          <a
            aria-label={tr("Open on YouTube")}
            href={"https://www.youtube.com/watch?v=" + id}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={16} />
          </a>
        )}
      </div>
    </footer>
  );
}

type Hit = { row: Row; reply: boolean };
function CommentSearch({ hits, props }: { hits: Hit[]; props: Props }) {
  const [query, type] = useState("");
  const [filter, pick] = useState("All");
  const words = query.toLowerCase().trim().split(/\s+/);
  const found = hits.filter(
    ({ row: r, reply }) =>
      (filter !== "Creator replies" || (reply && r.creator)) &&
      words.every((word) =>
        (r.author + " " + r.body).toLowerCase().includes(word),
      ),
  );
  const stamps =
    filter === "Timestamps"
      ? found
          .flatMap(({ row }) =>
            Array.from(
              row.body
                .replace(/https?:\/\/\S+/g, "")
                .matchAll(/\b(?:\d{1,2}:)?\d{1,3}:[0-5]\d\b/g),
              ([label]) => ({
                label,
                row,
                time: label.split(":").reduce((n, t) => n * 60 + Number(t), 0),
              }),
            ),
          )
          .sort((a, b) => a.time - b.time)
      : [];
  return (
    <>
      <div className="findComments">
        <input
          autoFocus
          aria-label={tr("Search loaded comments")}
          type="search"
          placeholder={tr("Search comments and replies")}
          value={query}
          onChange={(e) => type(e.target.value)}
        />
        <div className="personalChips">
          {["All", "Creator replies", "Timestamps"].map((name) => (
            <button
              key={name}
              aria-pressed={name === filter}
              onClick={() => pick(name)}
            >
              {tr(name)}
            </button>
          ))}
        </div>
        <small>
          {tr("Search includes loaded threads. Open replies to include them.")}
        </small>
      </div>
      {filter === "Timestamps" ? (
        stamps.length ? (
          stamps.map(({ label, time, row }, i) => (
            <button
              className="stampResult"
              disabled={!props.media && !props.jump}
              key={i}
              onClick={() => {
                const el = props.media?.current;
                if (el && time <= el.duration) el.currentTime = time;
                else if (!el) props.jump?.(time);
              }}
            >
              {i < 12 &&
              props.board &&
              props.media?.current?.duration &&
              time <= props.media.current.duration ? (
                <Frame
                  board={props.board}
                  time={time}
                  length={props.media.current.duration}
                />
              ) : null}
              <strong>{label}</strong>
              <span>
                {row.author} · {row.body}
              </span>
            </button>
          ))
        ) : (
          <p>{tr("No timestamps found.")}</p>
        )
      ) : found.length ? (
        found.map(({ row }, i) => (
          <Comment key={row.id || i} row={row} nested props={props} />
        ))
      ) : (
        <p>{tr("No matches in loaded comments.")}</p>
      )}
    </>
  );
}
export function Discussion({
  details,
  compose = false,
  close,
  ...props
}: Props & { details?: Details; compose?: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useSheetGesture(dialog, close);
  const [data, set] = useState(details);
  const [ready, mounted] = useState(false);
  const [error, fail] = useState(false);
  const [memory] = useState(() => view(props.user, props.id));
  const [sort, select] = useState(memory.sort);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = list.current;
    const top = memory.positions.get(sort);
    if (!ready || !el || !data || !top) return;
    el.scrollTop = top;
    previousScroll.current = el.scrollTop;
  }, [data, sort, memory, ready]);

  const [search, find] = useState(false);
  const [hits, collect] = useState<Hit[]>([]);
  useEffect(() => {
    if (hits.length)
      indexDiscussion(
        props.user,
        props.id,
        data?.title || tr("Comments"),
        hits.map((h) => h.row.author + " · " + h.row.body),
      );
  }, [hits, props.id, props.user, data?.title]);
  function loaded(rows: Row[], reply: boolean) {
    collect((prev) => {
      const unique = new Map(
        prev.map((h) => [h.row.id || h.row.author + " " + h.row.body, h]),
      );
      for (const row of rows)
        unique.set(row.id || row.author + " " + row.body, { row, reply });
      return [...unique.values()];
    });
  }
  const previousScroll = useRef(0);
  const [info, explain] = useState(false);
  const { media, id, user } = props;
  useEffect(() => {
    if (details) return;
    let active = true;
    watch(user, id)
      .then((d) => {
        if (active) set(d);
      })
      .catch(() => {
        if (active) {
          reportError("comments");
          fail(true);
        }
      });
    return () => {
      active = false;
    };
  }, [details, id, user]);
  useLayoutEffect(() => {
    const el = dialog.current!;
    mounted(true);
    const dock = media?.current?.closest(".dock");
    const attached = dock && !dock.closest(".reel");
    if (attached) el.show();
    else el.showModal();
    const viewport = window.visualViewport;
    function measure() {
      if (attached && dock)
        el.style.height =
          Math.max(
            innerHeight - dock.getBoundingClientRect().bottom,
            innerHeight * 0.4,
          ) + "px";
      const field = el.querySelector<HTMLElement>("textarea:focus,input:focus");
      if (
        field &&
        viewport &&
        viewport.scale === 1 &&
        innerHeight - viewport.height > 110
      ) {
        el.style.maxHeight = Math.max(120, viewport.height - 12) + "px";
        el.style.bottom =
          Math.max(0, innerHeight - viewport.height - viewport.offsetTop) +
          "px";
        field.scrollIntoView({ block: "nearest" });
      } else {
        el.style.removeProperty("max-height");
        el.style.removeProperty("bottom");
      }
    }
    measure();
    const observer = new ResizeObserver(measure);
    if (dock) observer.observe(dock);
    const events = new AbortController();
    const opts = { signal: events.signal };
    viewport?.addEventListener("resize", measure, opts);
    viewport?.addEventListener("scroll", measure, opts);
    el.addEventListener("focusin", measure, opts);
    el.addEventListener("focusout", measure, opts);
    window.addEventListener("resize", measure);
    return () => {
      el.close();
      observer.disconnect();
      events.abort();
      window.removeEventListener("resize", measure);
    };
  }, [media]);
  const token = data?.sorts[sort]?.token || data?.comments;
  return (
    <dialog
      ref={dialog}
      className="discussion"
      aria-label={tr("Comments")}
      onCancel={close}
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div className="discussionHead">
        <header>
          <strong tabIndex={-1} autoFocus>
            {tr("Comments")}
          </strong>
          {token && (
            <button
              aria-label={tr("Find comments")}
              aria-pressed={search}
              onClick={() => find(!search)}
            >
              <Search size={21} />
            </button>
          )}
          <button
            aria-label={tr("About comments")}
            aria-expanded={info}
            onClick={() => explain(!info)}
          >
            <Info size={22} />
          </button>
          <button aria-label={tr("Close")} onClick={close}>
            <X />
          </button>
        </header>
        {info && (
          <small>
            {tr(
              "YouTube supplies the comment order. Comments and replies are public. Ratings are sent to YouTube.",
            )}
          </small>
        )}
      </div>
      {search && (
        <div className="commentList">
          <CommentSearch hits={hits} props={props} />
        </div>
      )}
      <div
        ref={list}
        hidden={search}
        className="commentList"
        key={sort}
        onScroll={(e) => {
          const el = e.currentTarget;
          const y = Math.max(
            0,
            Math.min(el.scrollTop, el.scrollHeight - el.clientHeight),
          );
          if (y > 0 && Math.abs(y - previousScroll.current) < 3) return;
          el.classList.toggle("scrollingDown", y > previousScroll.current);
          previousScroll.current = y;
          if (!search) memory.positions.set(sort, y);
        }}
      >
        {data && data.sorts.length > 1 && (
          <div className="commentSort">
            {data.sorts.map((s, i) => (
              <button
                key={i}
                aria-pressed={i === sort}
                onClick={() => {
                  if (sort !== i) {
                    previousScroll.current = 0;
                    memory.sort = i;
                    collect([]);
                  }
                  select(i);
                }}
              >
                {tr(s.title)}
              </button>
            ))}
          </div>
        )}
        {token ? (
          <Thread token={token} props={{ ...props, loaded, memory }} />
        ) : (
          <p>
            {data?.comment ||
              (!data && !error ? (
                <span
                  role="status"
                  aria-label={tr("Loading")}
                  className="activity"
                />
              ) : (
                "Comments unavailable."
              ))}
          </p>
        )}
      </div>
      {!search && !isGuest(user) && ready && token && (
        <Composer id={id} user={user} focus={compose} />
      )}
    </dialog>
  );
}
