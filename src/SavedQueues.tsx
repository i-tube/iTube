import { useState } from "react";
import { Bookmark, ChevronRight } from "lucide-react";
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
export function SavedQueues({
  items,
  current,
  apply,
}: {
  items: Video[];
  current?: Video;
  apply: (rows: Video[]) => void;
}) {
  const [lists, set] = useState(load);
  const [name, edit] = useState("");
  const [query, search] = useState("");
  const [selected, select] = useState("");
  const [renaming, rename] = useState("");
  const [message, say] = useState("");
  const [deleted, undo] = useState<List>();
  const active = lists.find((l) => l.id === selected);
  function commit(next: List[]) {
    if (JSON.stringify(load()) !== JSON.stringify(lists)) {
      set(load());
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
                            ? tr("Fixed start") + " · " + clock(v.queueStart)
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
      </div>
    </details>
  );
}
