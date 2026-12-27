import { useState, useContext } from "react";
import { createPortal } from "react-dom";
import { History } from "lucide-react";
import { Context, Sheet, Thumbnail } from "./library";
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
  const now = uploads(current),
    then = uploads(prior);
  const groups = [
    [...then.values()].filter((v) => !now.has(v.id)),
    [...now.values()].filter((v) => !then.has(v.id)),
    [...then.values()].filter((v) => now.has(v.id)),
  ];
  const matches = groups[mode].filter((v) =>
    (v.title + " " + v.by).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const selected = matches.filter((v) => selection.has(v.id));
  const reset = () => {
    select(new Set());
    more(20);
  };
  return (
    <Sheet title="Recent feeds" close={close}>
      <section className="feedReview">
        <p>
          {tr(
            "Compare regular videos from this Home visit. Older feeds disappear when you leave Home.",
          )}
        </p>
        <div className="chips">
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
          {["Gone", "Added", "In both"].map((name, i) => (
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
              <button
                disabled={busy}
                onClick={() => {
                  restore(prior);
                  close();
                }}
              >
                {tr("Restore feed")}
              </button>
              <button
                onClick={() => {
                  clear();
                  close();
                }}
              >
                {tr("Clear recent feeds")}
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
