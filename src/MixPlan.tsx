import { useContext, useState } from "react";
import { ArrowDown, ArrowUp, X, Plus, Check } from "lucide-react";
import { Context } from "./library";
import type { Video } from "./browser";
import { tr } from "./locale";
import { estimates } from "./estimates";
import { clock } from "./chapters";

type Props = {
  items: Video[];
  start: (rows: Video[]) => void;
  queue: (rows: Video[], first: boolean) => void;
};
export function MixPlan({ items, start, queue }: Props) {
  const [rows, set] = useState<Video[]>([]);
  const [before, remember] = useState<Video[]>();
  const [minutes, budget] = useState(30);
  const [message, say] = useState("");
  const [open, expand] = useState(false);
  const { batch } = useContext(Context);
  const selected = new Set(rows.map((v) => v.id));
  const available = items.filter((v) => !v.upcoming && !selected.has(v.id));
  const times = open ? estimates(rows) : [];
  const seconds = Math.ceil(times.reduce((sum, t) => sum + t.seconds, 0));
  const unknown = times.some((t) => !t.rate);
  function edit(next: Video[]) {
    remember(rows);
    set(next);
    say("");
  }
  function fill() {
    let left = minutes * 60 - seconds;
    const add = estimates(available).filter((t) => {
      if (!t.rate || !t.seconds || t.seconds > left) return false;
      left -= t.seconds;
      return true;
    });
    if (!add.length) return say(tr("No more timed tracks fit."));
    edit([...rows, ...add.map((t) => t.v)]);
  }
  function move(i: number, j: number) {
    const next = rows.slice();
    [next[i], next[j]] = [next[j], next[i]];
    edit(next);
  }
  return (
    <details className="mixPlan" onToggle={(e) => expand(e.currentTarget.open)}>
      <summary>
        {tr("Plan a Mix")} · {rows.length}
      </summary>
      {open && (
        <>
          <div className="mixActions">
            <select
              aria-label={tr("Time budget")}
              value={minutes}
              onChange={(e) => {
                budget(Number(e.target.value));
                say("");
              }}
            >
              {[10, 15, 30, 45, 60, 90, 120].map((n) => (
                <option key={n} value={n}>
                  {n} min
                </option>
              ))}
            </select>
            <button disabled={unknown || !available.length} onClick={fill}>
              {tr("Fill remaining time")}
            </button>
            <button
              disabled={!available.length}
              onClick={() => edit([...rows, ...available])}
            >
              {tr("Add matches")}
            </button>
          </div>
          <p role="status">
            {message ||
              (unknown
                ? tr(
                    "Unknown duration. Remove untimed tracks to use automatic fill.",
                  )
                : tr("Estimated time") +
                  " · " +
                  clock(seconds) +
                  " / " +
                  clock(minutes * 60))}
          </p>
          {rows.length > 0 && (
            <div className="mixActions">
              <button onClick={() => start(rows)}>
                {tr("Play selection")}
              </button>
              <button onClick={() => queue(rows, true)}>
                {tr("Queue next")}
              </button>
              <button onClick={() => queue(rows, false)}>{tr("Append")}</button>
              <button onClick={() => batch("save", rows)}>
                {tr("Save videos")}
              </button>
            </div>
          )}
          <div className="mixActions">
            {before && (
              <button
                onClick={() => {
                  set(before);
                  remember(undefined);
                  say("");
                }}
              >
                {tr("Undo edit")}
              </button>
            )}
            {rows.length > 0 && (
              <button onClick={() => edit([])}>{tr("Clear selection")}</button>
            )}
          </div>
          <div className="planList">
            {rows.map((v, i) => (
              <div key={v.id}>
                <span>
                  {v.title}
                  <small>
                    {times[i].rate
                      ? clock(Math.ceil(times[i].seconds))
                      : tr("Duration unknown")}
                  </small>
                </span>
                <button
                  aria-label={tr("Move up") + " · " + v.title}
                  disabled={!i}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUp size={18} />
                </button>
                <button
                  aria-label={tr("Move down") + " · " + v.title}
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown size={18} />
                </button>
                <button
                  aria-label={tr("Remove") + " · " + v.title}
                  onClick={() => edit(rows.filter((r) => r.id !== v.id))}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </div>
          <div className="planList">
            {items
              .filter((v) => !v.upcoming)
              .map((v) => (
                <button
                  key={v.id}
                  aria-pressed={selected.has(v.id)}
                  onClick={() =>
                    edit(
                      selected.has(v.id)
                        ? rows.filter((r) => r.id !== v.id)
                        : [...rows, v],
                    )
                  }
                >
                  {selected.has(v.id) ? (
                    <Check size={18} />
                  ) : (
                    <Plus size={18} />
                  )}
                  <span>
                    {v.title}
                    <small>
                      {[v.by, v.duration].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                </button>
              ))}
          </div>
        </>
      )}
    </details>
  );
}
