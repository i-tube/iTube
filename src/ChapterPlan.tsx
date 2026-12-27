import type { Video } from "./browser";
import {
  changeSequence,
  preferSequence,
  preferredSequence,
  keyOf,
  readSequences,
  reconcile,
  type SavedSequence,
} from "./sequences";
import { useState } from "react";
import { ArrowDown, ArrowUp, ListOrdered, X } from "lucide-react";
import { clock, type Chapter } from "./chapters";
import { tr } from "./locale";

type Part = Chapter & { end: number };
export type Plan = {
  parts: Part[];
  index: number;
  round: number;
  rounds: number;
  pause: boolean;
};
export type PlanActions = {
  active?: Plan;
  start: (p: Plan, at?: number) => void;
  jump: (index: number) => void;
  stop: () => void;
};
export function ChapterPlan({
  video,
  currentTime,
  actions,
  chapters,
  duration,
  position,
  rate,
  close,
}: {
  video: Video;
  currentTime: () => number;
  actions: PlanActions;
  chapters: Chapter[];
  duration: number;
  position: number;
  rate: number;
  close: () => void;
}) {
  const { active } = actions;
  const [expanded, expand] = useState(false);
  const [chosen, select] = useState<number[]>([]);
  const [query, search] = useState("");
  const [rounds, count] = useState(1);
  const [pause, finish] = useState(true);
  const parts = (!expanded || active ? [] : chapters)
    .map((c, i) => ({
      ...c,
      end: Math.min(duration, chapters[i + 1]?.time ?? duration),
    }))
    .filter((c) => c.time >= 0 && c.end - c.time >= 1);
  const byTime = new Map(parts.map((c) => [c.time, c]));
  const rows = chosen.flatMap((t) => byTime.get(t) ?? []);
  const matches = parts.filter((c) =>
    c.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const length = (items: Part[]) =>
    items.reduce((sum, c) => sum + c.end - c.time, 0);
  const estimate = (seconds: number) =>
    "≈ " + clock(Math.ceil(seconds / (rate > 0 ? rate : 1)));
  function move(i: number, by: number) {
    const result = rows.map((c) => c.time);
    const [t] = result.splice(i, 1);
    result.splice(i + by, 0, t);
    select(result);
  }
  const [library, setLibrary] = useState(() =>
    readSequences().filter((s) => s.video.id === video.id),
  );
  const [name, rename] = useState("");
  const [message, tell] = useState("");
  const [picked, pick] = useState(preferredSequence);
  const saved = library.find((s) => keyOf(s) === picked) ?? library[0];
  const match =
    saved && expanded && !active ? reconcile(saved, parts) : undefined;
  const existing = library.find(
    (s) => s.name.toLowerCase() === name.trim().toLowerCase(),
  );
  function save(before?: SavedSequence) {
    const p = active ?? { parts: rows, index: 0, round: 1, rounds, pause };
    const c = p.parts[p.index];
    const at = currentTime();
    const record: SavedSequence = {
      ...p,
      video: {
        id: video.id,
        title: video.title.slice(0, 512),
        by: (video.by || "").slice(0, 512),
      },
      name: name.trim(),
      position: active && at >= c.time && at < c.end ? at : c.time,
    };
    const error = changeSequence(before, record);
    if (error) return tell(error);
    setLibrary(readSequences().filter((s) => s.video.id === video.id));
    pick(keyOf(record));
    preferSequence(keyOf(record));
    rename("");
    tell(active ? "Checkpoint saved" : "Sequence saved");
  }
  const saving = (
    <div className="saveSequence">
      <input
        type="text"
        maxLength={64}
        placeholder={tr("Sequence name")}
        aria-label={tr("Sequence name")}
        value={name}
        onChange={(e) => {
          rename(e.target.value);
          tell("");
        }}
      />
      <button disabled={!name.trim()} onClick={() => save(existing)}>
        {existing
          ? tr("Replace saved sequence")
          : active
            ? tr("Save checkpoint")
            : tr("Save sequence")}
      </button>
      {message && <small role="status">{tr(message)}</small>}
    </div>
  );
  if (active) {
    const part = active.parts[active.index];
    const remaining =
      Math.max(0, part.end - Math.max(position, part.time)) +
      length(active.parts.slice(active.index + 1)) +
      length(active.parts) * (active.rounds - active.round);
    return (
      <section className="chapterPlan">
        <strong>
          {tr("Chapter sequence")} · {active.index + 1}/{active.parts.length}
        </strong>
        <small>
          {part.title} · {tr("Pass")} {active.round}/{active.rounds} ·{" "}
          {estimate(remaining)} {tr("left")}
        </small>
        <div className="planButtons">
          <button
            disabled={!active.index}
            onClick={() => actions.jump(active.index - 1)}
          >
            {tr("Previous in sequence")}
          </button>
          <button onClick={() => actions.jump(active.index)}>
            {tr("Restart chapter")}
          </button>
          <button
            disabled={active.index + 1 >= active.parts.length}
            onClick={() => actions.jump(active.index + 1)}
          >
            {tr("Next in sequence")}
          </button>
          <button onClick={actions.stop}>{tr("Stop sequence")}</button>
        </div>
        {saving}
      </section>
    );
  }
  return (
    <details
      className="chapterPlan"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary>
        <ListOrdered size={20} />
        {tr("Chapter sequence")}
      </summary>
      {expanded && (
        <>
          <small>
            {tr(
              "Pick chapters in playback order. Starting replaces any replay loop.",
            )}
          </small>
          {saved && match && (
            <section className="savedSequence">
              <label>
                {tr("Saved sequences")}
                <select
                  value={keyOf(saved)}
                  onChange={(e) => {
                    pick(e.target.value);
                    preferSequence(e.target.value);
                    tell("");
                  }}
                >
                  {library.map((s) => (
                    <option key={keyOf(s)} value={keyOf(s)}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <small>
                {saved.parts[saved.index].title} · {clock(saved.position)} ·{" "}
                {tr("Pass")} {saved.round}/{saved.rounds}
              </small>
              {!match.exact && (
                <small role="alert">
                  {tr("Chapters changed. Review matches before playing.")}{" "}
                  {tr("Unmatched")} · {match.missing}
                </small>
              )}
              <div className="planButtons">
                {match.exact && (
                  <button
                    onClick={() => {
                      const resolved = match.times.map((t) => byTime.get(t)!);
                      actions.start(
                        {
                          parts: resolved,
                          index: saved.index,
                          round: saved.round,
                          rounds: saved.rounds,
                          pause: saved.pause,
                        },
                        saved.position,
                      );
                      close();
                    }}
                  >
                    {tr("Resume sequence")}
                  </button>
                )}
                <button
                  disabled={!match.times.length}
                  onClick={() => {
                    select(match.times);
                    search("");
                    count(saved.rounds);
                    finish(saved.pause);
                    rename(saved.name);
                    tell("");
                  }}
                >
                  {match.exact ? tr("Edit sequence") : tr("Review matches")}
                </button>
              </div>
            </section>
          )}
          <input
            type="search"
            aria-label={tr("Filter chapters")}
            placeholder={tr("Filter chapters")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div className="planButtons">
            <button
              disabled={!matches.length}
              onClick={() =>
                select([...new Set([...chosen, ...matches.map((c) => c.time)])])
              }
            >
              {tr("Add matches")} · {matches.length}
            </button>
            <button disabled={!rows.length} onClick={() => select([])}>
              {tr("Clear selection")}
            </button>
          </div>
          <div className="planChoices">
            {matches.map((c) => (
              <label key={c.time}>
                <input
                  type="checkbox"
                  checked={chosen.includes(c.time)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...chosen, c.time]
                        : chosen.filter((t) => t !== c.time),
                    )
                  }
                />
                {c.title}
                <time>{clock(c.end - c.time)}</time>
              </label>
            ))}
          </div>
          {rows.length > 0 && (
            <>
              <ol>
                {rows.map((c, i) => (
                  <li key={c.time}>
                    <span>
                      {i + 1}. {c.title}
                    </span>
                    <button
                      disabled={!i}
                      aria-label={tr("Move up") + " · " + c.title}
                      onClick={() => move(i, -1)}
                    >
                      <ArrowUp size={18} />
                    </button>
                    <button
                      disabled={i === rows.length - 1}
                      aria-label={tr("Move down") + " · " + c.title}
                      onClick={() => move(i, 1)}
                    >
                      <ArrowDown size={18} />
                    </button>
                    <button
                      aria-label={tr("Remove") + " · " + c.title}
                      onClick={() => select(chosen.filter((t) => t !== c.time))}
                    >
                      <X size={18} />
                    </button>
                  </li>
                ))}
              </ol>
              <label>
                {tr("Passes")}
                <select
                  value={rounds}
                  onChange={(e) => count(Number(e.target.value))}
                >
                  {[1, 2, 3, 5].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={pause}
                  onChange={(e) => finish(e.target.checked)}
                />
                {tr("Pause after sequence")}
              </label>
              <button
                className="planStart"
                onClick={() => {
                  actions.start({
                    parts: rows,
                    index: 0,
                    round: 1,
                    rounds,
                    pause,
                  });
                  close();
                }}
              >
                {tr("Play sequence")} · {estimate(length(rows) * rounds)}
              </button>
              {saving}
            </>
          )}
        </>
      )}
    </details>
  );
}
