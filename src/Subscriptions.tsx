import { useState, useEffect } from "react";
import { sourceId } from "./Collections";
import type { Video } from "./browser";
import { progress, read, store } from "./library";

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
  const filtered = items.filter((v) => {
    const c = choices[sourceId(v)];
    return (
      !filter ||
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
  return {
    filtered,
    controls: (
      <section className="subTools">
        {alerts.length > 0 && (
          <button role="status" onClick={() => show([])}>
            New · {alerts.map((v) => v.title).join(" · ")} ×
          </button>
        )}
        <div className="row">
          <select
            aria-label="Upload filter"
            value={filter}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">All uploads</option>
            <option value="favorites">Favorites</option>
            <option value="unread">Unread</option>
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
            Mark {visible.length} read
          </button>
        </div>
        <details>
          <summary>Organize channels</summary>
          <select
            aria-label="Manage channel"
            value={editing}
            onChange={(e) => edit(e.target.value)}
          >
            <option value="">Choose channel</option>
            {Array.from(channels, ([id, name]) => (
              <option key={id} value={id}>
                {name || id}
              </option>
            ))}
          </select>
          {editing && (
            <>
              <label className="row">
                Favorite
                <input
                  type="checkbox"
                  checked={!!choice?.favorite}
                  onChange={(e) => change({ favorite: e.target.checked })}
                />
              </label>
              <label className="row">
                Group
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
                New upload alerts
                <input
                  type="checkbox"
                  checked={!!choice?.alerts}
                  onChange={(e) => change({ alerts: e.target.checked })}
                />
              </label>
            </>
          )}
          <small>
            On this device only. Alerts appear here when Subscriptions
            refreshes.
          </small>
        </details>
      </section>
    ),
  };
}
