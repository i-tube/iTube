import { useState } from "react";
import { ArrowUp, ArrowDown, X, Play, Shuffle } from "lucide-react";
import { read, store, Thumbnail } from "./library";
import { shuffled } from "./Collections";
import type { Video } from "./browser";
import { tr } from "./locale";
import "./clipLists.css";

type List = { id: string; name: string; items: Video[] };
const key = "clipLists";
function load() {
  const rows = read<List[]>(key, []);
  return Array.isArray(rows)
    ? rows.filter(
        (l) =>
          typeof l?.id === "string" &&
          typeof l.name === "string" &&
          Array.isArray(l.items) &&
          l.items.length &&
          l.items.every(
            (v) =>
              v?.short &&
              /^[\w-]{11}$/.test(v.id) &&
              typeof v.title === "string",
          ),
      )
    : [];
}
const fold = (s: string) => s.trim().normalize("NFC").toLowerCase();
export function ClipLists({
  picked,
  start,
  done,
}: {
  picked: Video[];
  start: (items: Video[], video?: Video) => void;
  done: () => void;
}) {
  const [lists, set] = useState(load);
  const [selected, choose] = useState("");
  const [name, edit] = useState("");
  const [query, search] = useState("");
  const [message, tell] = useState("");
  const [undo, remember] = useState<{ lists: List[]; selected: string }>();
  const active = lists.find((l) => l.id === selected);
  const q = fold(query);
  const matches = lists.filter(
    (l) =>
      fold(l.name).includes(q) ||
      l.items.some((v) => fold(v.title + " " + v.by).includes(q)),
  );
  const existing = new Set(active?.items.map((v) => v.id));
  const extra = picked.filter((v) => !existing.has(v.id));
  function commit(next: List[], id: string, restore = false) {
    if (JSON.stringify(load()) !== JSON.stringify(lists)) {
      tell(tr("Library changed. Reopen to refresh."));
      return false;
    }
    store(key, next);
    if (JSON.stringify(read(key, null)) !== JSON.stringify(next)) {
      tell(tr("Could not save on this device."));
      return false;
    }
    remember(restore ? undefined : { lists, selected });
    set(next);
    choose(id);
    edit("");
    search("");
    tell(tr("Saved on this device"));
    return true;
  }
  function save(rename: boolean) {
    const label = name.trim();
    if (!label || (!rename && !picked.length)) return;
    if (
      lists.some(
        (l) => (!rename || l !== active) && fold(l.name) === fold(label),
      )
    )
      return tell(tr("Choose another list name"));
    if (rename && active)
      commit(
        lists.map((l) => (l === active ? { ...l, name: label } : l)),
        active.id,
      );
    else {
      const id = crypto.randomUUID();
      if (commit([{ id, name: label, items: picked }, ...lists], id)) done();
    }
  }
  function update(items: Video[]) {
    if (!active) return false;
    return commit(
      lists.map((l) => (l === active ? { ...l, items } : l)),
      active.id,
    );
  }
  function move(i: number, j: number) {
    if (!active) return;
    const rows = active.items.slice();
    [rows[i], rows[j]] = [rows[j], rows[i]];
    update(rows);
  }
  if (!lists.length && !picked.length && !undo && !message) return null;
  return (
    <details className="clipLists">
      <summary>
        {tr("Shorts lists")} · {lists.length}
      </summary>
      <small>{tr("Only in this profile on this device")}</small>
      {lists.length > 0 && (
        <>
          <input
            type="search"
            aria-label={tr("Find a Shorts list")}
            placeholder={tr("List, title or channel")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              choose("");
              tell("");
            }}
          />
          <select
            aria-label={tr("Shorts list")}
            value={selected}
            onChange={(e) => {
              choose(e.target.value);
              edit("");
              tell("");
            }}
          >
            <option value="">
              {tr(matches.length ? "Choose a list" : "No matches")}
            </option>
            {matches.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} · {l.items.length}
              </option>
            ))}
          </select>
        </>
      )}
      {(!!picked.length || active) && (
        <>
          <input
            maxLength={70}
            aria-label={tr("List name")}
            placeholder={tr("List name")}
            value={name}
            onChange={(e) => edit(e.target.value)}
          />
          <div className="personalChips">
            {!!picked.length && (
              <button disabled={!name.trim()} onClick={() => save(false)}>
                {tr("Create list")} · {picked.length}
              </button>
            )}
            {active && (
              <button disabled={!name.trim()} onClick={() => save(true)}>
                {tr("Rename list")}
              </button>
            )}
            {active && !!picked.length && (
              <button
                disabled={!extra.length}
                onClick={() => {
                  if (update([...active.items, ...extra])) done();
                }}
              >
                {tr("Append missing")} · {extra.length}
              </button>
            )}
          </div>
        </>
      )}
      {message && <small role="status">{message}</small>}
      {undo && (
        <button onClick={() => commit(undo.lists, undo.selected, true)}>
          {tr("Undo list change")}
        </button>
      )}
      {active && (
        <>
          <div className="personalChips">
            <button
              className="primaryLocal"
              onClick={() => start(active.items)}
            >
              <Play size={16} />
              {tr("Play list")}
            </button>
            {active.items.length > 1 && (
              <button onClick={() => start(shuffled(active.items))}>
                <Shuffle size={16} />
                {tr("Shuffle list")}
              </button>
            )}
          </div>
          <div className="clipListRows">
            {active.items.map((v, i) => (
              <div key={v.id}>
                <button
                  onClick={() => start(active.items, v)}
                  aria-label={tr("Play from here") + " · " + v.title}
                >
                  <Thumbnail id={v.id} short />
                  <span>
                    {v.title || v.id}
                    <small>{v.by}</small>
                  </span>
                </button>
                <button
                  aria-label={tr("Move up") + " · " + v.title}
                  onClick={() => move(i, i - 1)}
                  disabled={!i}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  aria-label={tr("Move down") + " · " + v.title}
                  onClick={() => move(i, i + 1)}
                  disabled={i === active.items.length - 1}
                >
                  <ArrowDown size={18} />
                </button>
                <button
                  aria-label={tr("Remove") + " · " + v.title}
                  onClick={() =>
                    update(active.items.filter((x) => x.id !== v.id))
                  }
                  disabled={active.items.length === 1}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={() =>
              commit(
                lists.filter((l) => l !== active),
                "",
              )
            }
          >
            {tr("Delete list")}
          </button>
        </>
      )}
    </details>
  );
}
