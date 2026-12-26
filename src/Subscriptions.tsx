import { tr } from "./locale";
import { useState, useEffect, useRef, useContext } from "react";
import { sourceId } from "./Collections";
import type { Video } from "./browser";
import { Context, progress, read, store } from "./library";

type Choice = {
  name: string;
  favorite?: boolean;
  group?: string;
  alerts?: boolean;
};
type Choices = Record<string, Choice>;
export function markRead(ids: string[]) {
  store(
    "seenUploads",
    [...new Set([...ids, ...read<string[]>("seenUploads", [])])].slice(0, 1500),
  );
}
export function useSubscriptions(items: Video[] | undefined, source: string) {
  const { play } = useContext(Context);
  const [expanded, expand] = useState(false);
  const previous = useRef(read<string[]>("visitUploads", []));
  const [series, choose] = useState("");
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!items?.length) return;
    store(
      "visitUploads",
      [...new Set([...items.map((v) => v.id), ...previous.current])].slice(
        0,
        2000,
      ),
    );
  }, [items]);
  const [choices, set] = useState(() => read<Choices>("subscriptions", {}));
  const [filter, select] = useState("");
  const [alerts, show] = useState<Video[]>([]);
  const [editing, edit] = useState("");
  useEffect(() => {
    if (!items?.length) return;
    const prev = read<string[]>("recentUploads", []);
    const latest = items.slice(0, 20);
    if (prev.length && latest[0].id !== prev[0]) {
      const boundary = latest.findIndex((v) => prev.includes(v.id));
      show(
        latest
          .slice(0, boundary < 0 ? 5 : boundary)
          .filter((v) => choices[sourceId(v)]?.alerts && !progress(v)),
      );
    }
    store(
      "recentUploads",
      latest.map((v) => v.id),
    );
  }, [items, choices]);
  if (!items) return;
  const seen = new Set(read<string[]>("seenUploads", []));
  const channels = new Map(
    Object.entries(choices).map(([key, c]) => [key, c.name]),
  );
  for (const v of items) if (sourceId(v)) channels.set(sourceId(v), v.by);
  const groups = [
    ...new Set(
      Object.values(choices)
        .map((c) => c.group)
        .filter(Boolean),
    ),
  ];
  const choice = choices[editing];
  function change(value: Partial<Choice>) {
    const next = {
      ...choices,
      [editing]: {
        ...choice,
        name: channels.get(editing) || editing,
        ...value,
      },
    };
    set(next);
    store("subscriptions", next);
  }
  const known = new Set(previous.current);
  const boundary = items.findIndex((v) => known.has(v.id));
  const fresh = new Set(
    known.size
      ? items.slice(0, boundary < 0 ? items.length : boundary).map((v) => v.id)
      : [],
  );
  const filtered = items.filter((v) => {
    const c = choices[sourceId(v)];
    return (
      !filter ||
      (filter === "catchup" && fresh.has(v.id)) ||
      (filter === "read" && (seen.has(v.id) || !!progress(v))) ||
      (filter === "favorites"
        ? c?.favorite
        : filter === "unread"
          ? !seen.has(v.id) && !progress(v)
          : "group:" + c?.group === filter)
    );
  });
  const visible = source
    ? filtered.filter((v) => sourceId(v) === source)
    : filtered;
  const sequences = episodeSeries(visible);
  const unread = visible.filter((v) => !seen.has(v.id) && !progress(v));
  function update(v: Video) {
    if (seen.has(v.id))
      store(
        "seenUploads",
        [...seen].filter((id) => id !== v.id),
      );
    else markRead([v.id]);
    refresh((n) => n + 1);
  }
  return {
    filtered,
    controls: (
      <section className="subTools">
        {alerts.length > 0 && (
          <button role="status" onClick={() => show([])}>
            {tr("New · ")}
            {alerts.map((v) => v.title).join(" · ")} ×
          </button>
        )}
        <div className="row">
          <select
            aria-label={tr("Upload filter")}
            value={filter}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">{tr("All uploads")}</option>
            <option value="favorites">{tr("Favorites")}</option>
            <option value="unread">{tr("Unread")}</option>
            <option value="read">{tr("Read or watched")}</option>
            <option value="catchup">
              {tr("Since last visit · ")}
              {fresh.size}
            </option>
            {groups.map((g) => (
              <option key={g} value={"group:" + g}>
                {g}
              </option>
            ))}
          </select>
          <button
            onClick={() => {
              markRead(visible.map((v) => v.id));
              show([]);
            }}
          >
            {tr("Mark ")}
            {visible.length}
            {tr(" read")}
          </button>
        </div>
        <details onToggle={(e) => expand(e.currentTarget.open)}>
          <summary>
            {tr("Upload inbox · ")}
            {unread.length}
            {tr(" unread")}
          </summary>
          {expanded && (
            <div className="lab">
              <small>
                {tr(
                  "Based on loaded uploads. First visit sets the catch-up point. Select a channel above the feed to mark its uploads together.",
                )}
              </small>
              {sequences.length > 0 && (
                <select
                  aria-label={tr("Episode series")}
                  value={series}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">{tr("All uploads")}</option>
                  {sequences.map(([key, rows]) => (
                    <option key={key} value={key}>
                      {rows[0].v.by} · {key.split(" · ").slice(1).join(" · ")}
                    </option>
                  ))}
                </select>
              )}
              {(
                sequences
                  .find(([key]) => key === series)?.[1]
                  ?.map((r) => r.v) || visible
              ).map((v) => (
                <div className="inboxRow" key={v.id}>
                  <button onClick={() => play(v)}>{v.title}</button>
                  {progress(v) ? (
                    <small>{tr("Watched")}</small>
                  ) : (
                    <button onClick={() => update(v)}>
                      {seen.has(v.id) ? tr("Mark unread") : tr("Mark read")}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </details>
        <details>
          <summary>{tr("Organize channels")}</summary>
          <select
            aria-label={tr("Manage channel")}
            value={editing}
            onChange={(e) => edit(e.target.value)}
          >
            <option value="">{tr("Choose channel")}</option>
            {Array.from(channels, ([id, name]) => (
              <option key={id} value={id}>
                {name || id}
              </option>
            ))}
          </select>
          {editing && (
            <>
              <label className="row">
                {tr("Favorite")}
                <input
                  type="checkbox"
                  checked={!!choice?.favorite}
                  onChange={(e) => change({ favorite: e.target.checked })}
                />
              </label>
              <label className="row">
                {tr("Group")}
                <input
                  maxLength={36}
                  list="uploadGroups"
                  value={choice?.group || ""}
                  onChange={(e) => {
                    select("");
                    change({ group: e.target.value });
                  }}
                />
              </label>
              <datalist id="uploadGroups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
              <label className="row">
                {tr("New upload alerts")}
                <input
                  type="checkbox"
                  checked={!!choice?.alerts}
                  onChange={(e) => change({ alerts: e.target.checked })}
                />
              </label>
            </>
          )}
          <small>
            {tr(
              "On this device only. Alerts appear here when Subscriptions refreshes.",
            )}
          </small>
        </details>
      </section>
    ),
  };
}

export function episodeSeries(visible: Video[]) {
  const runs = new Map<string, { v: Video; n: number }[]>();
  for (const v of visible) {
    const m =
      /^(.+?)\s*[-–·:|]*\s*(?:episode|ep\.?|part|teil|folge|#|s\d+e)\s*(\d+)\b/i.exec(
        v.title,
      );
    if (!m || !sourceId(v)) continue;
    const key = sourceId(v) + " · " + m[1].trim().toLowerCase();
    runs.set(key, [...(runs.get(key) || []), { v, n: Number(m[2]) }]);
  }
  const sequences = [...runs].filter(([, rows]) =>
    rows
      .sort((a, b) => a.n - b.n)
      .some((r, i) => i > 0 && r.n === rows[i - 1].n + 1),
  );
  return sequences;
}
