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
  const [editing, batch] = useState(false);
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
    batch(false);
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
              batch(false);
              choose("");
              tell("");
            }}
          />
          <select
            aria-label={tr("Shorts list")}
            value={selected}
            onChange={(e) => {
              batch(false);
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
          <button
            aria-expanded={editing}
            onClick={() => {
              batch(!editing);
              tell("");
            }}
          >
            {tr(editing ? "Cancel editing" : "Organize clips")}
          </button>
          {editing ? (
            <ClipEditor
              active={active}
              lists={lists}
              start={start}
              save={commit}
            />
          ) : (
            <>
              {" "}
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
        </>
      )}
    </details>
  );
}

function ClipEditor({
  active,
  lists,
  start,
  save,
}: {
  active: List;
  lists: List[];
  start: (items: Video[]) => void;
  save: (lists: List[], id: string) => boolean;
}) {
  const [query, search] = useState("");
  const [ids, select] = useState<string[]>([]);
  const [target, choose] = useState("");
  const visible = active.items.filter((v) =>
    fold(v.title + " " + (v.by || "")).includes(fold(query)),
  );
  const checked = new Set(ids);
  const selected = active.items.filter((v) => checked.has(v.id));
  const remaining = active.items.filter((v) => !checked.has(v.id));
  const destination = lists.find((l) => l.id === target && l !== active);
  const known = new Set(destination?.items.map((v) => v.id));
  const missing = selected.filter((v) => !known.has(v.id));
  function apply(items: Video[], transfer = false) {
    if (!items.length || !selected.length || (transfer && !destination)) return;
    save(
      lists.map((l) =>
        l === active
          ? { ...l, items }
          : transfer && l === destination
            ? { ...l, items: [...l.items, ...missing] }
            : l,
      ),
      active.id,
    );
  }
  return (
    <div className="clipEditor">
      <input
        type="search"
        aria-label={tr("Find clips")}
        placeholder={tr("Title or channel")}
        value={query}
        onChange={(e) => {
          search(e.target.value);
          select([]);
        }}
      />
      <div className="personalChips">
        <button
          disabled={!visible.length}
          onClick={() => select(visible.map((v) => v.id))}
        >
          {tr("Select matches")} · {visible.length}
        </button>
        <button disabled={!ids.length} onClick={() => select([])}>
          {tr("Clear selection")} · {ids.length}
        </button>
      </div>
      {!visible.length && <small>{tr("No matches")}</small>}
      <div className="clipListRows" key={query}>
        {visible.map((v) => (
          <div key={v.id}>
            <button
              aria-pressed={checked.has(v.id)}
              onClick={() =>
                select(
                  checked.has(v.id)
                    ? ids.filter((id) => id !== v.id)
                    : [...ids, v.id],
                )
              }
            >
              <Thumbnail id={v.id} short />
              <span>
                {v.title || v.id}
                <small>{v.by}</small>
              </span>
              <b aria-hidden="true">{checked.has(v.id) ? "✓" : "○"}</b>
            </button>
          </div>
        ))}
      </div>
      {selected.length > 0 && (
        <>
          <div className="personalChips">
            <button onClick={() => start(selected)}>
              {tr("Play selection")}
            </button>
            <button
              disabled={!remaining.length}
              onClick={() => apply([...selected, ...remaining])}
            >
              {tr("Move to start")}
            </button>
            <button
              disabled={!remaining.length}
              onClick={() => apply([...remaining, ...selected])}
            >
              {tr("Move to end")}
            </button>
            <button
              disabled={!remaining.length}
              onClick={() => apply(remaining)}
            >
              {tr("Remove selected")}
            </button>
          </div>
          {!remaining.length && (
            <small>{tr("Keep one clip in this list.")}</small>
          )}
          {lists.length > 1 && (
            <select
              aria-label={tr("Destination list")}
              value={target}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">{tr("Destination list")}</option>
              {lists
                .filter((l) => l !== active)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
          )}
          {destination && (
            <>
              <small>
                {tr("Already in destination")} ·{" "}
                {selected.length - missing.length}
              </small>
              <div className="personalChips">
                <button
                  disabled={!missing.length}
                  onClick={() => apply(active.items, true)}
                >
                  {tr("Copy missing")} · {missing.length}
                </button>
                <button
                  disabled={!remaining.length}
                  onClick={() => apply(remaining, true)}
                >
                  {tr("Move selected")} · {selected.length}
                </button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
