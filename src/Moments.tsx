import { useState, useContext } from "react";
import { Ellipsis, Bookmark, Search } from "lucide-react";
import { Context, read, store, Thumbnail } from "./library";
import { tr } from "./locale";
import { clock, timestamp } from "./chapters";
import type { Video } from "./browser";
import "./moments.css";
type Moment = { video: Video; time: number; collection?: string; note: string };
export const moments = () => read<Moment[]>("moments", []);
const key = (m: Moment) => m.video.id + ":" + m.time;
function Editor({
  row,
  rows,
  commit,
  cancel,
}: {
  row: Moment;
  rows: Moment[];
  commit: (m: Moment) => void;
  cancel: () => void;
}) {
  const [at, time] = useState(clock(row.time));
  const [note, write] = useState(row.note);
  const [group, change] = useState(row.collection || "");
  const seconds = timestamp(at.trim());
  const duration = timestamp(row.video.duration || "");
  const error =
    seconds === undefined
      ? tr("Use m:ss or h:mm:ss")
      : duration && seconds >= duration && seconds !== row.time
        ? tr("Time outside video")
        : rows.some(
              (x) =>
                x !== row && x.video.id === row.video.id && x.time === seconds,
            )
          ? tr("Moment already saved here")
          : "";
  return (
    <form
      className="momentEdit"
      onSubmit={(e) => {
        e.preventDefault();
        if (!error && seconds !== undefined)
          commit({
            ...row,
            time: seconds,
            note: note.trim(),
            collection: group.trim(),
          });
      }}
    >
      <strong>{row.video.title}</strong>
      <label>
        {tr("Timestamp")}
        <input value={at} onChange={(e) => time(e.target.value)} />
      </label>
      {error && <small role="alert">{error}</small>}
      <label>
        {tr("Moment collection")}
        <input
          value={group}
          maxLength={70}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      <label>
        {tr("Moment note")}
        <textarea
          value={note}
          maxLength={300}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <div className="personalChips">
        <button type="button" onClick={cancel}>
          {tr("Cancel")}
        </button>
        <button disabled={!!error} className="primaryLocal">
          {tr("Save changes")}
        </button>
      </div>
    </form>
  );
}

export function Moments({ close }: { close: () => void }) {
  const { play, batch, share } = useContext(Context);
  const [rows, set] = useState(moments);
  const [undo, remember] = useState<Moment[]>();
  const [group, filter] = useState("");
  const [query, search] = useState("");
  const [timeline, sort] = useState(false);
  const [menu, open] = useState("");
  const [editing, edit] = useState<Moment>();
  const [selection, select] = useState<Set<string>>();
  const [destination, move] = useState("");
  const [message, tell] = useState("");
  const groups = [...new Set(rows.map((m) => m.collection).filter(Boolean))];
  const words = query.toLowerCase().trim().split(/\s+/);
  const matches = rows.filter((m) => {
    const text = [
      m.video.title,
      m.video.by,
      m.note,
      m.collection,
      clock(m.time),
    ]
      .join(" ")
      .toLowerCase();
    return (
      (!group || group === m.collection) && words.every((w) => text.includes(w))
    );
  });
  const videos = new Map<string, Moment[]>();
  for (const m of matches) {
    if (!videos.has(m.video.id)) videos.set(m.video.id, []);
    videos.get(m.video.id)!.push(m);
  }
  const visible = timeline
    ? [...videos.values()].flatMap((list) =>
        list.sort((a, b) => a.time - b.time),
      )
    : matches;
  const selected = visible.filter((m) => selection?.has(key(m)));
  const queue = new Map<string, Video>();
  for (const m of selected)
    if (!m.video.upcoming && !queue.has(m.video.id))
      queue.set(m.video.id, { ...m.video, queueStart: m.time });
  function reset() {
    open("");
    select(undefined);
    edit(undefined);
    move("");
    tell("");
  }
  function commit(next: Moment[], restore = false) {
    if (JSON.stringify(moments()) !== JSON.stringify(rows)) {
      reset();
      set(moments());
      remember(undefined);
      filter("");
      tell(tr("Moments changed. Review the refreshed list."));
      return;
    }
    store("moments", next);
    if (JSON.stringify(moments()) !== JSON.stringify(next)) {
      tell(tr("Not enough storage"));
      return;
    }
    reset();
    remember(restore ? undefined : rows);
    set(next);
    if (!next.some((m) => m.collection === group)) filter("");
    if (restore || editing) {
      search("");
      filter("");
    }
  }
  function toggle(m: Moment) {
    const next = new Set(selection);
    if (!next.delete(key(m))) next.add(key(m));
    select(next);
  }
  return (
    <div className="momentLibrary">
      {message && <p role="alert">{message}</p>}
      {editing ? (
        <Editor
          row={editing}
          rows={rows}
          cancel={reset}
          commit={(m) => commit(rows.map((x) => (x === editing ? m : x)))}
        />
      ) : (
        <>
          {undo && (
            <button className="undoQueue" onClick={() => commit(undo, true)}>
              {tr("Undo last change")}
            </button>
          )}
          {!rows.length ? (
            <p>
              {tr(
                "Open playback settings and tap Save moment to bookmark a timestamp.",
              )}
            </p>
          ) : (
            <>
              {!selection && (
                <>
                  <label className="momentSearch">
                    <Search size={18} />
                    <input
                      aria-label={tr("Find moments")}
                      type="search"
                      value={query}
                      placeholder={tr("Title, channel, note or time")}
                      onChange={(e) => {
                        reset();
                        search(e.target.value);
                      }}
                    />
                  </label>
                  {groups.length > 0 && (
                    <select
                      aria-label={tr("Moment collection")}
                      value={group}
                      onChange={(e) => {
                        reset();
                        filter(e.target.value);
                      }}
                    >
                      <option value="">{tr("All collections")}</option>
                      {groups.map((g) => (
                        <option key={g}>{g}</option>
                      ))}
                    </select>
                  )}
                  <div className="personalChips">
                    <button
                      aria-pressed={!timeline}
                      onClick={() => sort(false)}
                    >
                      {tr("Recent")}
                    </button>
                    <button aria-pressed={timeline} onClick={() => sort(true)}>
                      {tr("By video")}
                    </button>
                    <button
                      disabled={!visible.length}
                      onClick={() => {
                        reset();
                        select(new Set());
                      }}
                    >
                      {tr("Select")}
                    </button>
                  </div>
                </>
              )}
              {selection && (
                <div className="momentBulk">
                  <div className="personalChips">
                    <button onClick={reset}>{tr("Cancel")}</button>
                    {selected.length === visible.length ? (
                      <button onClick={() => select(new Set())}>
                        {tr("Deselect all")}
                      </button>
                    ) : (
                      <button onClick={() => select(new Set(visible.map(key)))}>
                        {tr("Select matches")}
                      </button>
                    )}
                    <strong aria-live="polite">
                      {selected.length} / {visible.length}
                    </strong>
                  </div>
                  {selected.length > 0 && (
                    <>
                      <input
                        aria-label={tr("Destination collection")}
                        maxLength={70}
                        placeholder={tr("Collection (optional)")}
                        value={destination}
                        onChange={(e) => move(e.target.value)}
                      />
                      <div className="personalChips">
                        <button
                          onClick={() =>
                            commit(
                              rows.map((m) =>
                                selection.has(key(m))
                                  ? { ...m, collection: destination.trim() }
                                  : m,
                              ),
                            )
                          }
                        >
                          {tr(
                            destination.trim()
                              ? "Move selected"
                              : "Clear collection",
                          )}
                        </button>
                        <button
                          onClick={() =>
                            commit(rows.filter((m) => !selection.has(key(m))))
                          }
                        >
                          {tr("Remove selected")}
                        </button>
                        {queue.size > 0 && (
                          <button
                            onClick={() => {
                              batch("queue", [...queue.values()]);
                              close();
                            }}
                          >
                            {tr("Add to queue")} · {queue.size}
                          </button>
                        )}
                      </div>
                      <small>
                        {tr(
                          "First selected time per video, in displayed order.",
                        )}
                      </small>
                    </>
                  )}
                </div>
              )}
              {!visible.length && <p role="status">{tr("No matches")}</p>}
              {visible.map((m, i) => (
                <div key={key(m)}>
                  {timeline && visible[i - 1]?.video.id !== m.video.id && (
                    <h3>{m.video.title}</h3>
                  )}
                  <div className="moment">
                    <button
                      aria-pressed={
                        selection ? selection.has(key(m)) : undefined
                      }
                      onClick={() => {
                        if (selection) return toggle(m);
                        close();
                        play(m.video, undefined, m.time);
                      }}
                    >
                      {!timeline && (
                        <div className="thumb">
                          <Thumbnail id={m.video.id} />
                        </div>
                      )}
                      <span>
                        {timeline ? m.note || m.video.by : m.video.title}
                        <small>
                          <time>{clock(m.time)}</time>
                          {!timeline && " · " + (m.note || m.video.by)}
                        </small>
                        {m.collection && (
                          <small>
                            <Bookmark size={12} /> {m.collection}
                          </small>
                        )}
                      </span>
                    </button>
                    {!selection && (
                      <button
                        aria-label={
                          tr("Moment options") + " · " + clock(m.time)
                        }
                        aria-expanded={menu === key(m)}
                        onClick={() => open(menu === key(m) ? "" : key(m))}
                      >
                        <Ellipsis size={20} />
                      </button>
                    )}
                  </div>
                  {!selection && menu === key(m) && (
                    <div className="personalChips">
                      <button onClick={() => edit(m)}>
                        {tr("Edit moment")}
                      </button>
                      <button
                        onClick={() => {
                          close();
                          share(m.video, m.time);
                        }}
                      >
                        {tr("Share")}
                      </button>
                      <button
                        onClick={() => commit(rows.filter((x) => x !== m))}
                      >
                        {tr("Delete")}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
