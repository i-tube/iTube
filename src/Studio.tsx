import { tr } from "./locale";
import { accepted, playlistEntries, historyRemoval } from "./browser";
import { isGuest } from "./guest";
import { usePending } from "./pending";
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
  kind?: string;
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
    (!r.kind ||
      r.kind === "Any" ||
      (r.kind === "Shorts"
        ? v.short
        : r.kind === "Continue"
          ? progress(v) > 0 && progress(v) < 98
          : !v.short && !v.live)) &&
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
  context,
  remove,
  playlist,
}: {
  items: Video[];
  history?: Video[];
  start: Start;
  subscriptions?: boolean;
  context?: string;
  remove?: (ids: Set<string>) => void;
  playlist?: string;
}) {
  const { play, notify, batch, user } = useContext(Context);
  const { value: busy, start: lock } = usePending(user, "batch");
  const [issue, warn] = useState(false);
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
      notify(tr("Couldn’t save collection"));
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
          {tr("‹ Back · ")}
          {folder.name}
        </button>
      ) : (
        !subscriptions &&
        !context && (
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
                {tr(s)}
              </button>
            ))}
          </div>
        )
      )}
      {!folder && subscriptions && (
        <details>
          <summary>
            {tr("Channel activity · ")}
            {stats.size}
          </summary>
          <small>
            {tr(
              "Based on loaded uploads and known channels. No recent matches does not imply a channel stopped posting.",
            )}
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
                    : tr("No loaded uploads")}
                </small>
              </div>
            ))}
        </details>
      )}
      <details open={!!folder || undefined}>
        <summary>{tr("Collections")}</summary>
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
              return notify(tr("Choose a unique collection name"));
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
            aria-label={tr("Collection name")}
            placeholder={tr("Collection name")}
            value={name}
            maxLength={70}
            onChange={(e) => type(e.target.value)}
          />
          <button disabled={!name.trim()}>
            {tr("Create ")}
            {chosen.length ? "with " + chosen.length : tr("collection")}
          </button>
        </form>
        {folder && !folders.some((f) => f.parent === current) && (
          <button
            onClick={() => {
              if (
                confirm(
                  tr("Delete this local collection and its membership?"),
                ) &&
                save(folders.filter((f) => f.id !== current))
              )
                navigate(folder.parent);
            }}
          >
            {tr("Delete collection")}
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
            {r.name} · {pool.filter((v) => matches(v, r)).length}
          </button>
        ))}
        {rule !== initial && (
          <button
            onClick={() => {
              edit(initial);
              pick([]);
            }}
          >
            {tr("Clear rules")}
          </button>
        )}
      </div>
      <details>
        <summary>{tr("Build a smart playlist")}</summary>
        <small>
          {tr(
            "Rules run against the current list. Separate alternative words or creators with commas.",
          )}
        </small>
        {(["include", "exclude", "name"] as const).map((key) => (
          <input
            key={key}
            aria-label={key === "name" ? tr("Rule name") : key}
            value={rule[key]}
            maxLength={120}
            placeholder={
              key === "name"
                ? tr("Rule name")
                : key === "include"
                  ? tr("Include titles or creators")
                  : tr("Exclude titles or creators")
            }
            onChange={(e) => {
              edit({ ...rule, [key]: e.target.value });
              pick([]);
            }}
          />
        ))}
        {(["min", "max"] as const).map((key) => (
          <label key={key} className="row">
            {key === "min" ? tr("Minimum") : tr("Maximum")}
            {tr(" minutes")}
            <input
              type="number"
              min={0}
              value={rule[key] || ""}
              placeholder={tr("Any")}
              onChange={(e) => {
                edit({ ...rule, [key]: Math.max(0, +e.target.value) });
                pick([]);
              }}
            />
          </label>
        ))}
        <label className="row">
          {tr("Unplayed only")}
          <input
            type="checkbox"
            checked={rule.unplayed}
            onChange={(e) => {
              edit({ ...rule, unplayed: e.target.checked });
              pick([]);
            }}
          />
        </label>
        <label className="row">
          {tr("Video type")}
          <select
            value={rule.kind || "Any"}
            onChange={(e) => {
              pick([]);
              edit({ ...rule, kind: e.target.value });
            }}
          >
            {["Any", "Videos", "Shorts", "Continue"].map((t) => (
              <option key={t} value={t}>
                {tr(t)}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!rule.name.trim()}
          onClick={() =>
            persist([...rules.filter((r) => r.name !== rule.name), rule])
          }
        >
          {tr("Save rule")}
        </button>
        {rules.some((r) => r.name === rule.name) && (
          <button
            onClick={() => {
              persist(rules.filter((r) => r.name !== rule.name));
              edit(initial);
            }}
          >
            {tr("Delete rule")}
          </button>
        )}
      </details>
      <div className="personalChips">
        <button disabled={!playable.length} onClick={() => start(playable)}>
          {tr("Play ")}
          {playable.length}
          {tr(" videos")}
        </button>
        <button
          onClick={() => pick(chosen.length ? [] : results.map((v) => v.id))}
        >
          {chosen.length ? tr("Select none") : tr("Select all")}
        </button>
      </div>
      {chosen.length > 0 && (
        <div className="batch">
          <strong>
            {chosen.length}
            {tr(" selected")}
          </strong>
          <button
            onClick={() => {
              batch(
                "queue",
                results.filter((v) => chosen.includes(v.id)),
              );
              pick([]);
            }}
          >
            {tr("Add to queue")}
          </button>
          <button
            onClick={() => {
              batch(
                "save",
                results.filter((v) => chosen.includes(v.id)),
              );
              pick([]);
            }}
          >
            {tr("Save on device")}
          </button>
          {context === "Saved" && !folder && (
            <button
              onClick={() => {
                batch(
                  "remove",
                  results.filter((v) => chosen.includes(v.id)),
                );
                pick([]);
              }}
            >
              {tr("Remove from saved")}
            </button>
          )}
          {!folder &&
            !isGuest(user) &&
            (playlist || context === "History") &&
            remove && (
              <button
                disabled={
                  busy ||
                  chosen.length > 50 ||
                  results.some(
                    (v) =>
                      chosen.includes(v.id) &&
                      !(playlist ? playlistEntries : historyRemoval).has(v),
                  )
                }
                onClick={async () => {
                  const rows = results.filter((v) => chosen.includes(v.id));
                  if (
                    !rows.length ||
                    !confirm(
                      playlist
                        ? "Remove selected videos from this YouTube playlist?"
                        : "Remove selected videos from YouTube watch history?",
                    )
                  )
                    return;
                  const done = lock(true);
                  if (!done) return;
                  warn(false);
                  try {
                    const r = playlist
                      ? await user.actions.execute("/browse/edit_playlist", {
                          playlistId: playlist,
                          actions: rows.map((v) => ({
                            action: "ACTION_REMOVE_VIDEO",
                            setVideoId: playlistEntries.get(v),
                          })),
                        })
                      : await user.actions.execute("/feedback", {
                          client: "TV",
                          feedbackTokens: rows.map((v) =>
                            historyRemoval.get(v),
                          ),
                        });
                    if (
                      !accepted(r) ||
                      !(playlist
                        ? r.data.status === "STATUS_SUCCEEDED"
                        : r.data.feedbackResponses?.length === rows.length &&
                          r.data.feedbackResponses.every(
                            (x: any) => x.isProcessed === true,
                          ))
                    )
                      throw Error();
                    remove(new Set(rows.map((v) => v.id)));
                    pick([]);
                  } catch {
                    warn(true);
                  } finally {
                    done();
                  }
                }}
              >
                {playlist
                  ? tr("Remove from playlist")
                  : tr("Remove from watch history")}
              </button>
            )}
          {issue && (
            <small role="alert">
              {tr("Couldn’t confirm the changes. Refresh before retrying.")}
            </small>
          )}
          {folder && (
            <button
              disabled={!dest}
              onClick={() => {
                const transfer = folder.items.filter((v) =>
                  chosen.includes(v.id),
                );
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
                        : f.id === dest
                          ? {
                              ...f,
                              items: [
                                ...new Map(
                                  [...f.items, ...transfer].map((v) => [
                                    v.id,
                                    v,
                                  ]),
                                ).values(),
                              ],
                            }
                          : f,
                    ),
                  )
                )
                  pick([]);
              }}
            >
              {tr("Move selected")}
            </button>
          )}

          <select
            aria-label={tr("Destination collection")}
            value={dest}
            onChange={(e) => target(e.target.value)}
          >
            <option value="">{tr("Choose collection")}</option>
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
            {tr("Add selected")}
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
              {tr("Remove selected")}
            </button>
          )}
        </div>
      )}
      {!results.length && <p>{tr("No matching videos in this list.")}</p>}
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
        {tr("Custom feeds & activity")}
      </button>
      {open && (
        <Sheet title={tr("Custom feeds")} close={() => show(false)}>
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
export function Album({
  title,
  items,
  mix,
}: {
  title: string;
  items: Video[];
  mix?: boolean;
}) {
  const length = items.reduce((sum, v) => sum + lengthOf(v), 0);
  return (
    <section className="album">
      <div className={items.length >= 4 ? "thumb mosaic" : "thumb"}>
        {items.slice(0, items.length >= 4 ? 4 : 1).map((v) => (
          <Thumbnail key={v.id} id={v.id} />
        ))}
      </div>
      <div>
        <small>{tr(mix ? "Mix" : "PLAYLIST")}</small>
        <h2>{tr(title)}</h2>
        <small>
          {items.length}
          {tr(" loaded ")}
          {length > 0 && " · " + clock(length)}
        </small>
      </div>
    </section>
  );
}
export function BatchStudio({
  items,
  start,
  tab,
  playlist,
  remove,
}: {
  items: Video[];
  start: Start;
  tab: string;
  playlist?: string;
  remove: (ids: Set<string>) => void;
}) {
  const [active, toggle] = useState(false);
  return (
    <>
      <button className="studioLink" onClick={() => toggle(true)}>
        {tr("Select videos")}
      </button>
      {active && (
        <Sheet title={tr("Select videos")} close={() => toggle(false)}>
          <Studio
            context={tab}
            items={items}
            playlist={playlist}
            remove={remove}
            start={(rows) => {
              toggle(false);
              start(rows);
            }}
          />
        </Sheet>
      )}
    </>
  );
}
