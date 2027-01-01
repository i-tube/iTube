import { useState, type ReactNode } from "react";
import { Bookmark, ChevronRight, ArrowUp, ArrowDown, X } from "lucide-react";
import { read, store } from "./library";
import { tr } from "./locale";
import type { Video } from "./browser";
import { clock } from "./chapters";
import { estimates } from "./estimates";
import "./savedQueues.css";

type List = { id: string; name: string; items: Video[] };
const key = "savedQueues";
function load() {
  const rows = read<List[]>(key, []);
  if (!Array.isArray(rows)) return [];
  return rows.filter(
    (r) =>
      typeof r?.id === "string" &&
      typeof r.name === "string" &&
      Array.isArray(r.items) &&
      r.items.length &&
      r.items.every(
        (v) =>
          v &&
          /^[\w-]{11}$/.test(v.id) &&
          typeof v.title === "string" &&
          typeof v.by === "string" &&
          typeof v.duration === "string",
      ),
  );
}
function normalized(s: string) {
  return s.trim().normalize("NFC").toLocaleLowerCase();
}
function duration(rows: Video[]) {
  const times = estimates(rows);
  const seconds = times.reduce((n, t) => n + t.seconds, 0);
  return seconds
    ? clock(seconds) + (times.some((t) => !t.rate) ? "+" : "")
    : tr("Duration unknown");
}
type Starts = (rows: Video[], change: (rows: Video[]) => void) => ReactNode;
export function SavedQueues({
  starts,
  items,
  current,
  apply,
}: {
  items: Video[];
  current?: Video;
  starts: Starts;
  apply: (rows: Video[]) => void;
}) {
  const [lists, set] = useState(load);
  const [name, edit] = useState("");
  const [query, search] = useState("");
  const [selected, select] = useState("");
  const [renaming, rename] = useState("");
  const [message, say] = useState("");
  const [deleted, undo] = useState<List>();
  const [editing, begin] = useState(false);
  const active = lists.find((l) => l.id === selected);
  function commit(next: List[]) {
    if (JSON.stringify(load()) !== JSON.stringify(lists)) {
      set(load());
      begin(false);
      rename("");
      undo(undefined);
      select("");
      say(tr("Queues changed. Review and retry."));
      return false;
    }
    store(key, next);
    if (JSON.stringify(load()) !== JSON.stringify(next)) {
      say(tr("Couldn’t save changes"));
      return false;
    }
    set(next);
    say("");
    undo(undefined);
    return true;
  }
  function save() {
    const label = name.trim();
    if (!label) return;
    if (
      lists.some(
        (l) => l.id !== renaming && normalized(l.name) === normalized(label),
      )
    )
      return say(tr("Choose another queue name"));
    const id = renaming || crypto.randomUUID();
    const next = renaming
      ? lists.map((l) => (l.id === id ? { ...l, name: label } : l))
      : [{ id, name: label, items }, ...lists];
    if (commit(next)) {
      edit("");
      rename("");
      search("");
      select(id);
      say(tr("Saved on this device"));
    }
  }
  function restore(rows: Video[], append = false) {
    const ids = new Set(items.map((v) => v.id));
    const available = rows.filter(
      (v) => v.id !== current?.id && (!append || !ids.has(v.id)),
    );
    if (!available.length) return say(tr("Nothing to add"));
    if (!append && items.length && !confirm(tr("Replace the waiting queue?")))
      return;
    apply(append ? [...items, ...available] : available);
    say(tr("Queue updated"));
  }
  const q = normalized(query);
  const matches = lists.filter(
    (l) =>
      normalized(l.name).includes(q) ||
      l.items.some((v) => normalized(v.title + " " + v.by).includes(q)),
  );
  return (
    <details className="savedQueues">
      <summary>
        <Bookmark size={18} />
        {tr("Saved queues")} · {lists.length}
      </summary>
      <div>
        {editing && active ? (
          <QueueDraft
            list={active}
            waiting={items}
            starts={starts}
            cancel={() => {
              begin(false);
              say("");
            }}
            message={message}
            save={(rows, copy) => {
              if (
                copy &&
                lists.some((l) => normalized(l.name) === normalized(copy))
              ) {
                say(tr("Choose another queue name"));
                return;
              }
              const result = {
                id: copy ? crypto.randomUUID() : active.id,
                name: copy || active.name,
                items: rows,
              };
              if (
                commit(
                  copy
                    ? [result, ...lists]
                    : lists.map((l) => (l === active ? result : l)),
                )
              ) {
                search("");
                begin(false);
                select(result.id);
                say(tr("Saved on this device"));
              }
            }}
          />
        ) : (
          <>
            {(!!items.length || renaming) && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  save();
                }}
              >
                <input
                  aria-label={tr("Queue name")}
                  placeholder={tr("Queue name")}
                  maxLength={70}
                  value={name}
                  onChange={(e) => edit(e.target.value)}
                />
                <button disabled={!name.trim()}>
                  {tr(renaming ? "Rename" : "Save queue")}
                </button>
                {renaming && (
                  <button
                    type="button"
                    onClick={() => {
                      rename("");
                      edit("");
                    }}
                  >
                    {tr("Cancel")}
                  </button>
                )}
              </form>
            )}
            <small>
              {tr("Waiting videos and fixed starts · This profile only")}
            </small>
            {message && <p role="status">{message}</p>}
            {deleted && (
              <button
                onClick={() => {
                  if (commit([deleted, ...lists])) {
                    search("");
                    select(deleted.id);
                  }
                }}
              >
                {tr("Undo queue deletion")}
              </button>
            )}
            {!!lists.length && (
              <input
                type="search"
                aria-label={tr("Find saved queues")}
                placeholder={tr("Queue, title or channel")}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {q && !matches.length && <p>{tr("No matches")}</p>}
            {matches.map((l) => (
              <section key={l.id}>
                <button
                  className="savedSummary"
                  aria-expanded={active === l}
                  onClick={() => {
                    select(active === l ? "" : l.id);
                    say("");
                  }}
                >
                  <span>
                    <strong>{l.name}</strong>
                    <small>
                      {l.items.length} · {duration(l.items)}
                    </small>
                  </span>
                  <ChevronRight size={19} />
                </button>
                {active === l && (
                  <>
                    <div className="savedActions">
                      <button
                        onClick={() => {
                          rename("");
                          edit("");
                          say("");
                          begin(true);
                        }}
                      >
                        {tr("Edit saved queue")}
                      </button>
                      <button onClick={() => restore(l.items)}>
                        {tr("Restore queue")}
                      </button>
                      <button onClick={() => restore(l.items, true)}>
                        {tr("Append missing")}
                      </button>
                      <button
                        onClick={() => {
                          rename(l.id);
                          edit(l.name);
                        }}
                      >
                        {tr("Rename queue")}
                      </button>
                      <button
                        onClick={() => {
                          if (commit(lists.filter((x) => x !== l))) {
                            undo(l);
                            select("");
                            rename("");
                            edit("");
                            search("");
                          }
                        }}
                      >
                        {tr("Delete queue")}
                      </button>
                    </div>
                    <ol>
                      {l.items.map((v, i) => (
                        <li key={v.id}>
                          <strong>{v.title}</strong>
                          <small>
                            {[
                              v.by,
                              v.duration,
                              v.queueStart !== undefined
                                ? tr("Fixed start") +
                                  " · " +
                                  clock(v.queueStart)
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          {i > 0 && (
                            <button onClick={() => restore(l.items.slice(i))}>
                              {tr("Restore from here")}
                            </button>
                          )}
                        </li>
                      ))}
                    </ol>
                  </>
                )}
              </section>
            ))}
          </>
        )}
      </div>
    </details>
  );
}

function QueueDraft({
  list,
  waiting,
  starts,
  cancel,
  save,
  message,
}: {
  list: List;
  waiting: Video[];
  starts: Starts;
  cancel: () => void;
  save: (rows: Video[], copy?: string) => void;
  message: string;
}) {
  const [versions, set] = useState([list.items]);
  const [index, go] = useState(0);
  const [name, type] = useState("");
  const rows = versions[index];
  function change(next: Video[]) {
    const updated = [...versions.slice(0, index + 1), next].slice(-21);
    set(updated);
    go(updated.length - 1);
  }
  function move(i: number, j: number) {
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    change(next);
  }
  const ids = new Set(rows.map((v) => v.id));
  const extra = waiting.filter((v) => !ids.has(v.id));
  const pinned = estimates(rows).map(({ v, rate, start }) =>
    rate &&
    !v.short &&
    v.queueStart === undefined &&
    start >= 0 &&
    start <= 604800 &&
    start < (v.sectionEnd ?? Infinity)
      ? { ...v, queueStart: Math.floor(start) }
      : v,
  );
  return (
    <section className="queueDraft">
      <strong>{list.name}</strong>
      <small>
        {rows.length} · {duration(rows)} ·{" "}
        {tr("Edits leave the waiting queue unchanged.")}
      </small>
      <div className="savedActions">
        <button onClick={() => save(rows)} disabled={rows === list.items}>
          {tr("Save edits")}
        </button>
        <button onClick={cancel}>{tr("Cancel")}</button>
        <button disabled={!index} onClick={() => go(index - 1)}>
          {tr("Undo")}
        </button>
        <button
          disabled={index === versions.length - 1}
          onClick={() => go(index + 1)}
        >
          {tr("Redo")}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) save(rows, name.trim());
        }}
      >
        <input
          aria-label={tr("Copy name")}
          placeholder={tr("Copy name")}
          maxLength={70}
          value={name}
          onChange={(e) => type(e.target.value)}
        />
        <button disabled={!name.trim()}>{tr("Save as copy")}</button>
      </form>
      <div className="savedActions">
        <button
          disabled={!extra.length}
          onClick={() => change([...rows, ...extra])}
        >
          {tr("Add waiting videos")} · {extra.length}
        </button>
        <button
          disabled={!pinned.some((v, i) => v !== rows[i])}
          onClick={() => change(pinned)}
        >
          {tr("Pin resume times")}
        </button>
      </div>
      <small>
        {tr("Pin uses current progress for automatic starts, including 0:00.")}
      </small>
      {starts(rows, change)}
      <ol>
        {rows.map((v, i) => (
          <li key={v.id}>
            <strong>{v.title}</strong>
            <small>
              {[
                v.by,
                v.duration,
                v.queueStart !== undefined
                  ? tr("Fixed start") + " · " + clock(v.queueStart)
                  : tr("Automatic resume"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <div className="draftButtons">
              <button
                disabled={!i}
                aria-label={tr("Move up") + " · " + v.title}
                onClick={() => move(i, i - 1)}
              >
                <ArrowUp size={18} />
              </button>
              <button
                disabled={i === rows.length - 1}
                aria-label={tr("Move down") + " · " + v.title}
                onClick={() => move(i, i + 1)}
              >
                <ArrowDown size={18} />
              </button>
              <button
                disabled={rows.length === 1}
                aria-label={tr("Remove") + " · " + v.title}
                onClick={() => change(rows.filter((r) => r.id !== v.id))}
              >
                <X size={18} />
              </button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
