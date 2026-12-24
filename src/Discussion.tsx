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
  const [expanded, toggle] = useState(false);
  const [full, read] = useState(false);
  const [menu, open] = useState(false);
  const url =
    "https://www.youtube.com/watch?v=" +
    props.id +
    "&lc=" +
    encodeURIComponent(row.id);
  const replies = !!(row.replyCount && row.replyToken && !nested);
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
          aria-label="Comment options"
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
                  window.prompt("Copy link", url);
                }
                open(false);
              }}
            >
              Copy link
            </button>
            <a href={url} target="_blank" rel="noreferrer">
              View on YouTube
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
            {row.creator && nested && " · Creator"}
          </span>{" "}
          · {row.age}
        </small>
        <Body
          body={
            full || row.body.length <= 300
              ? row.body
              : row.body.slice(0, 280) + "…"
          }
          media={props.media}
        />
        {row.body.length > 300 && (
          <button className="readMore" onClick={() => read(!full)}>
            {full ? "Show less" : "Read more"}
          </button>
        )}
        {!isGuest(props.user) && (
          <CommentActions row={row} id={props.id} user={props.user} url={url} />
        )}
        {expanded && row.replyToken && (
          <Thread token={row.replyToken} parent={row.id} props={props} />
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
              toggle(!expanded);
            }}
          >
            {expanded
              ? "Hide replies"
              : row.replyCount + (row.replyCount === 1 ? " reply" : " replies")}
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
  const [rows, set] = useState<Row[]>([]);
  const [preview, limit] = useState(!!parent);
  const [next, more] = useState(token);
  const [loading, busy] = useState(true);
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
              if (r.id === parent || ids.has(r.id)) return false;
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
            Parent comment
          </button>
          <button onClick={() => limit(true)}>Collapse replies</button>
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
          More replies <ChevronDown size={16} />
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
            <span role="status" aria-label="Loading" className="activity" />
          ) : error ? (
            "Try again"
          ) : parent ? (
            "More replies"
          ) : (
            "More comments"
          )}
        </button>
      ) : (
        !rows.length && <p>No {parent ? "replies" : "comments"} available</p>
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
    patch({ busy: true, error: false });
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
          Public comment {profile?.name ? "as " + profile.name : "on YouTube"}
        </small>
      )}
      {message && <small role="status">{message}</small>}
      {sent && !error && <p className="sentNote">{sent}</p>}
      <div>
        <textarea
          aria-label="Comment"
          rows={1}
          placeholder="Comment…"
          maxLength={10000}
          disabled={pending}
          ref={input}
          value={draft}
          onChange={(e) => {
            patch({ draft: e.target.value, error: false, sent: undefined });
            e.target.style.height = "auto";
            e.target.style.height = Math.min(e.target.scrollHeight, 112) + "px";
          }}
        />
        {draft.trim() ? (
          <button disabled={pending} onClick={post}>
            {pending ? "Posting…" : "Post"}
          </button>
        ) : (
          <a
            aria-label="Open on YouTube"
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
          aria-label="Search loaded comments"
          type="search"
          placeholder="Search comments and replies"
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
              {name}
            </button>
          ))}
        </div>
        <small>
          Search includes loaded threads. Open replies to include them.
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
              <strong>{label}</strong>
              <span>
                {row.author} · {row.body}
              </span>
            </button>
          ))
        ) : (
          <p>No timestamps found.</p>
        )
      ) : found.length ? (
        found.map(({ row }, i) => (
          <Comment key={row.id || i} row={row} nested props={props} />
        ))
      ) : (
        <p>No matches in loaded comments.</p>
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
  const [sort, select] = useState(0);
  const [search, find] = useState(false);
  const [hits, collect] = useState<Hit[]>([]);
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
    if (!attached) {
      el.showModal();
      return () => el.close();
    }
    el.show();
    function measure() {
      const y = dock!.getBoundingClientRect().bottom;
      el.style.height = Math.max(innerHeight - y, innerHeight * 0.4) + "px";
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(dock);
    window.addEventListener("resize", measure);
    return () => {
      el.close();
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [media]);
  const token = data?.sorts[sort]?.token || data?.comments;
  return (
    <dialog
      ref={dialog}
      className="discussion"
      aria-label="Comments"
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
            Comments
          </strong>
          {token && (
            <button
              aria-label="Find comments"
              aria-pressed={search}
              onClick={() => find(!search)}
            >
              <Search size={21} />
            </button>
          )}
          <button
            aria-label="About comments"
            aria-expanded={info}
            onClick={() => explain(!info)}
          >
            <Info size={22} />
          </button>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {info && (
          <small>
            YouTube supplies the comment order. Comments and replies are public.
            Ratings are sent to YouTube.
          </small>
        )}
      </div>
      {search && (
        <div className="commentList">
          <CommentSearch hits={hits} props={props} />
        </div>
      )}
      <div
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
                    collect([]);
                  }
                  select(i);
                }}
              >
                {s.title}
              </button>
            ))}
          </div>
        )}
        {token ? (
          <Thread token={token} props={{ ...props, loaded }} />
        ) : (
          <p>
            {data?.comment ||
              (!data && !error ? (
                <span role="status" aria-label="Loading" className="activity" />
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
