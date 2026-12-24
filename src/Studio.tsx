import { useContext, useState } from "react";
import { Folder, ChevronRight, ListMusic } from "lucide-react";
import { Context, read, store, progress, Sheet, Thumbnail } from "./library";
import type { Video } from "./browser";
import { lengthOf } from "./DiscoveryLab";
import { sourceId } from "./Collections";
import { clock } from "./chapters";

type Rule = {
  name: string;
  include: string;
  exclude: string;
  min: number;
  max: number;
  unplayed: boolean;
};
type FolderData = { id: string; parent: string; name: string; items: Video[] };
const initial: Rule = {
  name: "",
  include: "",
  exclude: "",
  min: 0,
  max: 0,
  unplayed: false,
};
function matches(v: Video, r: Rule) {
  const text = (v.title + " " + v.by).toLowerCase();
  const found = (s: string) =>
    s
      .toLowerCase()
      .split(",")
      .some((w) => w.trim() && text.includes(w.trim()));
  const duration = lengthOf(v);
  return (
    (!r.include.trim() || found(r.include)) &&
    !found(r.exclude) &&
    (!r.unplayed || !progress(v)) &&
    (!r.min || duration >= 60 * r.min) &&
    (!r.max || (duration > 0 && duration <= 60 * r.max))
  );
}
type Start = (rows: Video[]) => void;
export function Studio({
  items,
  history = [],
  start,
  subscriptions = false,
}: {
  items: Video[];
  history?: Video[];
  start: Start;
  subscriptions?: boolean;
}) {
  const { play, notify } = useContext(Context);
  const [folders, setFolders] = useState(() =>
    read<FolderData[]>("folders", []),
  );
  const [rules, setRules] = useState(() => read<Rule[]>("customFeeds", []));
  const [current, go] = useState("");
  const [name, type] = useState("");
  const [chosen, pick] = useState<string[]>([]);
  const [dest, target] = useState("");
  const [rule, edit] = useState(initial);
  const [source, select] = useState(subscriptions ? "Uploads" : "Saved");
  const folder = folders.find((f) => f.id === current);
  const pool = folder?.items ?? (source === "History" ? history : items);
  const results = pool.filter((v) => matches(v, rule));
  const playable = results.filter((v) => !v.short && !v.live && !v.upcoming);
  function navigate(id: string) {
    go(id);
    pick([]);
    target("");
    edit(initial);
  }
  function save(next: FolderData[]) {
    store("folders", next);
    if (JSON.stringify(read("folders", [])) !== JSON.stringify(next)) {
      notify("Couldn’t save collection");
      return false;
    }
    setFolders(next);
    return true;
  }
  function persist(next: Rule[]) {
    store("customFeeds", next);
    setRules(next);
  }
  const stats = new Map<
    string,
    { name: string; count: number; watched: number }
  >();
  if (subscriptions) {
    const known = read<Record<string, { name: string }>>("subscriptions", {});
    for (const [id, c] of Object.entries(known))
      stats.set(id, { name: c.name, count: 0, watched: 0 });
    for (const v of items) {
      const key = sourceId(v);
      if (!key) continue;
      const c = stats.get(key) ?? { name: v.by, count: 0, watched: 0 };
      c.count++;
      if (progress(v) > 0) c.watched++;
      stats.set(key, c);
    }
  }
  return (
    <div className="studio">
      {folder ? (
        <button onClick={() => navigate(folder.parent)}>
          ‹ Back · {folder.name}
        </button>
      ) : (
        !subscriptions && (
          <div className="personalChips">
            {["Saved", "History"].map((s) => (
              <button
                key={s}
                aria-pressed={s === source}
                onClick={() => {
                  select(s);
                  pick([]);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )
      )}
      {!folder && subscriptions && (
        <details>
          <summary>Channel activity · {stats.size}</summary>
          <small>
            Based on loaded uploads and known channels. No recent matches does
            not imply a channel stopped posting.
          </small>
          {[...stats]
            .sort(
              (a, b) => a[1].watched - b[1].watched || b[1].count - a[1].count,
            )
            .map(([id, c]) => (
              <div key={id} className="row">
                <strong>{c.name}</strong>
                <small>
                  {c.count
                    ? c.watched + " of " + c.count + " watched"
                    : "No loaded uploads"}
                </small>
              </div>
            ))}
        </details>
      )}
      <details open={!!folder || undefined}>
        <summary>Collections</summary>
        {folders
          .filter((f) => f.parent === current)
          .map((f) => (
            <button key={f.id} onClick={() => navigate(f.id)}>
              <Folder size={18} />
              {f.name} · {f.items.length}
              <ChevronRight />
            </button>
          ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const title = name.trim();
            if (
              !title ||
              folders.some((f) => f.name === title && f.parent === current)
            )
              return notify("Choose a unique collection name");
            if (
              save([
                ...folders,
                {
                  id: crypto.randomUUID(),
                  parent: current,
                  name: title,
                  items: pool.filter((v) => chosen.includes(v.id)),
                },
              ])
            ) {
              type("");
              pick([]);
            }
          }}
        >
          <input
            aria-label="Collection name"
            placeholder="Collection name"
            value={name}
            maxLength={70}
            onChange={(e) => type(e.target.value)}
          />
          <button disabled={!name.trim()}>
            Create {chosen.length ? "with " + chosen.length : "collection"}
          </button>
        </form>
        {folder && !folders.some((f) => f.parent === current) && (
          <button
            onClick={() => {
              if (
                confirm("Delete this local collection and its membership?") &&
                save(folders.filter((f) => f.id !== current))
              )
                navigate(folder.parent);
            }}
          >
            Delete collection
          </button>
        )}
      </details>
      <div className="personalChips">
        {rules.map((r) => (
          <button
            key={r.name}
            aria-pressed={rule.name === r.name}
            onClick={() => {
              edit(r);
              pick([]);
            }}
          >
            {r.name}
          </button>
        ))}
        {rule !== initial && (
          <button
            onClick={() => {
              edit(initial);
              pick([]);
            }}
          >
            Clear rules
          </button>
        )}
      </div>
      <details>
        <summary>Build a smart playlist</summary>
        <small>
          Rules run against the current list. Separate alternative words or
          creators with commas.
        </small>
        {(["include", "exclude", "name"] as const).map((key) => (
          <input
            key={key}
            aria-label={key === "name" ? "Rule name" : key}
            value={rule[key]}
            maxLength={120}
            placeholder={
              key === "name"
                ? "Rule name"
                : key === "include"
                  ? "Include titles or creators"
                  : "Exclude titles or creators"
            }
            onChange={(e) => {
              edit({ ...rule, [key]: e.target.value });
              pick([]);
            }}
          />
        ))}
        {(["min", "max"] as const).map((key) => (
          <label key={key} className="row">
            {key === "min" ? "Minimum" : "Maximum"} minutes
            <input
              type="number"
              min={0}
              value={rule[key] || ""}
              placeholder="Any"
              onChange={(e) => {
                edit({ ...rule, [key]: Math.max(0, +e.target.value) });
                pick([]);
              }}
            />
          </label>
        ))}
        <label className="row">
          Unplayed only
          <input
            type="checkbox"
            checked={rule.unplayed}
            onChange={(e) => {
              edit({ ...rule, unplayed: e.target.checked });
              pick([]);
            }}
          />
        </label>
        <button
          disabled={!rule.name.trim()}
          onClick={() =>
            persist([...rules.filter((r) => r.name !== rule.name), rule])
          }
        >
          Save rule
        </button>
        {rules.some((r) => r.name === rule.name) && (
          <button
            onClick={() => {
              persist(rules.filter((r) => r.name !== rule.name));
              edit(initial);
            }}
          >
            Delete rule
          </button>
        )}
      </details>
      <div className="personalChips">
        <button disabled={!playable.length} onClick={() => start(playable)}>
          Play {playable.length} videos
        </button>
        <button
          onClick={() => pick(chosen.length ? [] : results.map((v) => v.id))}
        >
          {chosen.length ? "Select none" : "Select all"}
        </button>
      </div>
      {chosen.length > 0 && (
        <div className="batch">
          <strong>{chosen.length} selected</strong>
          <select
            aria-label="Destination collection"
            value={dest}
            onChange={(e) => target(e.target.value)}
          >
            <option value="">Choose collection</option>
            {folders
              .filter((f) => f.id !== current)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {folders.find((p) => p.id === f.parent)?.name}
                  {f.parent ? " / " : ""}
                  {f.name}
                </option>
              ))}
          </select>
          <button
            disabled={!dest}
            onClick={() => {
              if (
                save(
                  folders.map((f) =>
                    f.id !== dest
                      ? f
                      : {
                          ...f,
                          items: [
                            ...new Map(
                              [
                                ...f.items,
                                ...results.filter((v) => chosen.includes(v.id)),
                              ].map((v) => [v.id, v]),
                            ).values(),
                          ],
                        },
                  ),
                )
              )
                pick([]);
            }}
          >
            Add selected
          </button>
          {folder && (
            <button
              onClick={() => {
                if (
                  save(
                    folders.map((f) =>
                      f.id === current
                        ? {
                            ...f,
                            items: f.items.filter(
                              (v) => !chosen.includes(v.id),
                            ),
                          }
                        : f,
                    ),
                  )
                )
                  pick([]);
              }}
            >
              Remove selected
            </button>
          )}
        </div>
      )}
      {!results.length && <p>No matching videos in this list.</p>}
      {results.map((v) => (
        <div className="selectEntry" key={v.id}>
          <input
            type="checkbox"
            aria-label={"Select " + v.title}
            checked={chosen.includes(v.id)}
            onChange={(e) =>
              pick(
                e.target.checked
                  ? [...chosen, v.id]
                  : chosen.filter((id) => id !== v.id),
              )
            }
          />
          <button className="smartEntry" onClick={() => play(v)}>
            <div className="thumb">
              <Thumbnail id={v.id} />
            </div>
            <span>
              {v.title}
              <small>{v.by}</small>
            </span>
          </button>
        </div>
      ))}
    </div>
  );
}
export function SubscriptionStudio({
  items,
  start,
}: {
  items: Video[];
  start: Start;
}) {
  const [open, show] = useState(false);
  return (
    <>
      <button className="studioLink" onClick={() => show(true)}>
        <ListMusic size={19} />
        Custom feeds & activity
      </button>
      {open && (
        <Sheet title="Custom feeds" close={() => show(false)}>
          <Studio
            subscriptions
            items={items}
            start={(list) => {
              show(false);
              start(list);
            }}
          />
        </Sheet>
      )}
    </>
  );
}
export function Album({ title, items }: { title: string; items: Video[] }) {
  const length = items.reduce((sum, v) => sum + lengthOf(v), 0);
  return (
    <section className="album">
      <div className="thumb">
        <Thumbnail id={items[0].id} />
      </div>
      <div>
        <small>PLAYLIST</small>
        <h2>{title}</h2>
        <small>
          {items.length} loaded {length > 0 && " · " + clock(length)}
        </small>
      </div>
    </section>
  );
}
