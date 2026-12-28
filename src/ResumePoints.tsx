import { useState } from "react";
import { clock, type Chapter } from "./chapters";
import { read, store, type Position } from "./library";
import { profileKey } from "./profileStorage";
import { tr } from "./locale";
import "./resumePoints.css";

type Point = { time: number; when: number };
type Saved = Position & { updated?: number; earlier?: Point[] };
function compatible(saved: Saved | null, length: number) {
  return (
    !!saved && Math.abs(saved.length - length) < Math.max(2, length * 0.005)
  );
}
function earlier(saved: Saved | null, length: number) {
  if (!compatible(saved, length) || !Array.isArray(saved?.earlier)) return [];
  return saved.earlier
    .filter(
      (p) =>
        Number.isFinite(p?.time) &&
        p.time >= 10 &&
        p.time < length - 10 &&
        Number.isFinite(p.when),
    )
    .slice(0, 5);
}

// The trail shares its lifetime and deletion rules with the profile's resume point.
export function recordPosition(
  id: string,
  time: number,
  length: number,
  from?: number,
) {
  const key = "pos:" + id;
  const saved = read<Saved | null>(key, null);
  let points = earlier(saved, length);
  const prior = from ?? (compatible(saved, length) ? saved?.time : undefined);
  if (
    prior !== undefined &&
    prior >= 10 &&
    prior < length - 10 &&
    Math.abs(prior - time) >= 30
  ) {
    const when = from !== undefined ? Date.now() : (saved?.updated ?? 0);
    points = [
      { time: prior, when },
      ...points.filter((p) => Math.abs(p.time - prior) >= 10),
    ].slice(0, 5);
  }
  store(key, { time, length, earlier: points.length ? points : undefined });
}

export function ResumePoints({
  id,
  length,
  percent,
  chapters = [],
  jump,
  queue,
}: {
  id: string;
  length: number;
  percent: number;
  chapters?: Chapter[];
  jump: (t: number) => void;
  queue?: (t: number) => void;
}) {
  const [open, expand] = useState(false);
  const [lead, rewind] = useState(0);
  const [message, tell] = useState("");
  const [undo, remember] = useState<Point[]>([]);
  if (!Number.isFinite(length) || length <= 0) return null;
  const key = "pos:" + id;
  const saved = open ? read<Saved | null>(key, null) : null;
  const points = earlier(saved, length);
  const local = compatible(saved, length) ? saved?.time : undefined;
  const remote = (length * percent) / 100;
  const valid = (t: number) => Number.isFinite(t) && t >= 10 && t < length - 10;
  const options: { time: number; label: string; when?: number }[] = [];
  if (local !== undefined && valid(local))
    options.push({ time: local, label: tr("This device") });
  if (valid(remote) && !options.some((p) => Math.abs(p.time - remote) < 2))
    options.push({ time: remote, label: tr("History estimate") });
  for (const p of points)
    if (!options.some((o) => Math.abs(o.time - p.time) < 2))
      options.push({ ...p, label: tr("Earlier position") });
  function update(restoring: boolean) {
    const current = read<Saved | null>(key, null);
    if (!current || !compatible(current, length))
      return tell(tr("Position unavailable"));
    const old = earlier(current, length);
    const next = restoring
      ? [...old, ...undo]
          .filter((p, i, a) => a.findIndex((o) => o.time === p.time) === i)
          .slice(0, 5)
      : [];
    // Keep the original timestamp so clearing a trail never marks a video as watched.
    try {
      localStorage.setItem(
        profileKey(key),
        JSON.stringify({ ...current, earlier: next.length ? next : undefined }),
      );
      remember(restoring ? [] : old);
      tell(
        restoring ? tr("Positions restored") : tr("Earlier positions cleared"),
      );
    } catch {
      tell(tr("Could not update positions"));
    }
  }
  return (
    <details
      className="resumePoints"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>{tr("Resume options")}</summary>
      {open && (
        <>
          {options.length ? (
            <>
              <label>
                {tr("Rewind before starting")}
                <select
                  value={lead}
                  onChange={(e) => rewind(Number(e.target.value))}
                >
                  {[0, 5, 10, 30, 60].map((n) => (
                    <option key={n} value={n}>
                      {n ? n + " s" : tr("Off")}
                    </option>
                  ))}
                </select>
              </label>
              {options.map((p) => {
                const at = Math.max(0, p.time - lead);
                const chapter = chapters
                  .filter((c) => c.time <= at)
                  .at(-1)?.title;
                return (
                  <div key={p.time}>
                    <button onClick={() => jump(at)}>
                      <span>
                        {p.label} · {clock(p.time)}
                      </span>
                      <small>
                        {[
                          lead ? tr("Start at") + " " + clock(at) : "",
                          chapter,
                          p.when
                            ? new Date(p.when).toLocaleString(
                                document.documentElement.lang,
                                { dateStyle: "short", timeStyle: "short" },
                              )
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </button>
                    {queue && (
                      <button
                        aria-label={tr("Queue at") + " " + clock(at)}
                        onClick={() => queue(at)}
                      >
                        {tr("Queue")}
                      </button>
                    )}
                  </div>
                );
              })}
            </>
          ) : (
            <small>{tr("No resume points available.")}</small>
          )}
          {points.length > 0 && (
            <button onClick={() => update(false)}>
              {tr("Clear earlier positions")}
            </button>
          )}
          {undo.length > 0 && (
            <button onClick={() => update(true)}>{tr("Undo clear")}</button>
          )}
          {message && <small role="status">{message}</small>}
        </>
      )}
    </details>
  );
}
