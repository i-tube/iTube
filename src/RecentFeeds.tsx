import { useState, useContext } from "react";
import { createPortal } from "react-dom";
import { History, Trash2 } from "lucide-react";
import { Context, Sheet, Thumbnail, progress } from "./library";
import type { Page, Video } from "./browser";
import { tr } from "./locale";
import "./recentFeeds.css";

type Props = {
  current: Page;
  archive: Page[];
  busy: boolean;
  visible: (video: Video) => boolean;
  restore: (page: Page) => void;
  clear: () => void;
};
export function RecentFeeds(props: Props) {
  const [open, show] = useState(false);
  return (
    <>
      <button onClick={() => show(true)}>
        <History size={16} /> {tr("Recent feeds")}
      </button>
      {open &&
        createPortal(
          <Review {...props} close={() => show(false)} />,
          document.body,
        )}
    </>
  );
}

function Review({
  current,
  archive,
  visible,
  busy,
  restore,
  clear,
  close,
}: Props & { close: () => void }) {
  const { play, batch } = useContext(Context);
  const [unwatched, watch] = useState(false);
  const [frequent, sort] = useState(false);
  const [index, pick] = useState(0);
  const [query, search] = useState("");
  const [mode, filter] = useState(0);
  const [limit, more] = useState(20);
  const [selection, select] = useState(new Set<string>());
  const prior = archive[index] ?? archive[0];
  function uploads(p: Page) {
    return new Map(
      p.items
        .filter((v) => !v.short && !v.live && !v.upcoming && visible(v))
        .map((v) => [v.id, v]),
    );
  }
  const all = index === -1;
  const now = uploads(current);
  const earlier = archive.map(uploads);
  const counts = new Map<string, number>();
  const union = new Map<string, Video>();
  for (const feed of earlier) {
    for (const [id, v] of feed) {
      counts.set(id, (counts.get(id) || 0) + 1);
      if (!union.has(id)) union.set(id, v);
    }
  }
  const then = all ? union : (earlier[index] ?? earlier[0]);
  const groups = [
    [...then.values()].filter((v) => !now.has(v.id)),
    [...now.values()].filter((v) => !then.has(v.id)),
    [...now.values()].filter((v) => then.has(v.id)),
  ];
  const normalize = (text: string) =>
    text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = normalize(query).trim().split(/\s+/);
  const matches = groups[mode].filter(
    (v) =>
      (!unwatched || !progress(v)) &&
      words.every((w) => normalize(v.title + " " + v.by).includes(w)),
  );
  const appearances = (v: Video) =>
    (counts.get(v.id) || 0) + Number(now.has(v.id));
  if (frequent) matches.sort((a, b) => appearances(b) - appearances(a));
  const selected = matches.filter((v) => selection.has(v.id));
  const reset = () => {
    select(new Set());
    more(20);
  };
  return (
    <Sheet title="Recent feeds" close={close}>
      <section className="feedReview">
        <details>
          <summary>{tr("How comparison works")}</summary>
          <p>
            {tr(
              "Compare regular videos from this Home visit. Older feeds disappear when you leave Home.",
            )}
          </p>
        </details>
        <div className="chips">
          <button
            aria-pressed={all}
            onClick={() => {
              pick(-1);
              reset();
            }}
          >
            {tr("All earlier feeds")}
          </button>
          {archive.map((p, i) => (
            <button
              key={i}
              aria-pressed={i === index}
              onClick={() => {
                pick(i);
                reset();
              }}
            >
              {tr("Earlier feed")} {i + 1}{" "}
              {p.fetchedAt &&
                new Date(p.fetchedAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
            </button>
          ))}
        </div>
        <div className="chips">
          {(all
            ? ["Earlier only", "New to feed", "Repeated"]
            : ["Gone", "Added", "In both"]
          ).map((name, i) => (
            <button
              key={name}
              aria-pressed={mode === i}
              onClick={() => {
                filter(i);
                reset();
              }}
            >
              {tr(name)} · {groups[i].length}
            </button>
          ))}
        </div>
        <div className="chips">
          <button
            aria-pressed={unwatched}
            onClick={() => {
              watch(!unwatched);
              reset();
            }}
          >
            {tr("Unwatched only")}
          </button>
          <button
            aria-pressed={frequent}
            onClick={() => {
              sort(!frequent);
              reset();
            }}
          >
            {tr("Most appearances")}
          </button>
        </div>
        <input
          type="search"
          aria-label={tr("Find a video or channel")}
          placeholder={tr("Find a video or channel")}
          value={query}
          onChange={(e) => {
            search(e.target.value);
            reset();
          }}
        />
        <div className="reviewActions">
          {matches.length > 0 &&
            selected.length < Math.min(limit, matches.length) && (
              <button
                onClick={() =>
                  select(new Set(matches.slice(0, limit).map((v) => v.id)))
                }
              >
                {tr("Select displayed")}
              </button>
            )}
          {selected.length ? (
            <>
              <button
                onClick={() => {
                  batch("append", selected);
                  close();
                }}
              >
                {tr("Add to queue")} · {selected.length}
              </button>
              <button
                onClick={() => {
                  batch("save", selected);
                  close();
                }}
              >
                {tr("Save")} · {selected.length}
              </button>
              <button onClick={() => select(new Set())}>
                {tr("Deselect all")}
              </button>
            </>
          ) : (
            <>
              {!all && (
                <button
                  disabled={busy}
                  onClick={() => {
                    restore(prior);
                    close();
                  }}
                >
                  {tr("Restore feed")}
                </button>
              )}
              <button
                aria-label={tr("Clear recent feeds")}
                title={tr("Clear recent feeds")}
                onClick={() => {
                  clear();
                  close();
                }}
              >
                <Trash2 size={18} />
              </button>
            </>
          )}
        </div>
        {!matches.length && (
          <p role="status">{tr("No videos in this comparison.")}</p>
        )}
        {matches.slice(0, limit).map((v) => (
          <div key={v.id} className="reviewVideo">
            <button
              onClick={() => {
                close();
                play(v);
              }}
            >
              <Thumbnail id={v.id} />
              <span>
                {v.title}
                <small>{[v.by, v.duration].filter(Boolean).join(" · ")}</small>
                <small>
                  {tr("Feed appearances")} · {appearances(v)} /{" "}
                  {archive.length + 1}
                </small>
              </span>
            </button>
            <label>
              <input
                type="checkbox"
                aria-label={tr("Select") + " " + v.title}
                checked={selection.has(v.id)}
                onChange={() => {
                  const s = new Set(selection);
                  if (!s.delete(v.id)) s.add(v.id);
                  select(s);
                }}
              />
            </label>
          </div>
        ))}
        {matches.length > limit && (
          <button onClick={() => more(limit + 20)}>{tr("Load more")}</button>
        )}
      </section>
    </Sheet>
  );
}
