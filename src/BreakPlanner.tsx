import { useState, useMemo } from "react";
import { createPortal } from "react-dom";
import { Timer, ArrowUp, X } from "lucide-react";
import { candidates, fillTime, type Pick } from "./breakPlan";
import type { Video } from "./browser";
import { clock } from "./chapters";
import { Sheet, progress, Thumbnail } from "./library";
import { tr } from "./locale";
import "./breakPlan.css";

type Props = { items: Video[]; start: (items: Video[]) => boolean };
export function BreakPlanner(props: Props) {
  const [open, show] = useState(false);
  const title = tr("Plan a break");
  return (
    <>
      <button onClick={() => show(true)}>
        <Timer size={16} /> {title}
      </button>
      {open &&
        createPortal(
          <Sheet title={title} close={() => show(false)}>
            <Planner {...props} close={() => show(false)} />
          </Sheet>,
          document.body,
        )}
    </>
  );
}

const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const total = (rows: Pick[]) => rows.reduce((sum, r) => sum + r.seconds, 0);
function Planner({ items, start, close }: Props & { close: () => void }) {
  // Freeze the visible feed on open so background pagination can't reorder a plan.
  const [source] = useState(() => candidates(items, progress));
  const [minutes, set] = useState("30");
  const [variety, vary] = useState(true);
  const [fresh, restrict] = useState(true);
  const [query, search] = useState("");
  const [omit, skip] = useState<string[]>([]);
  const [first, prefer] = useState<string[]>([]);
  const [pinned, pin] = useState("");
  const budget =
    /^\d{1,3}$/.test(minutes) && +minutes <= 180 ? +minutes * 60 : 0;
  const options = useMemo(() => {
    const words = normalize(query).trim().split(/\s+/);
    return source.filter(
      (r) =>
        (!fresh || !r.watched) &&
        !omit.includes(r.v.id) &&
        words.every((w) => normalize(r.v.title + " " + r.v.by).includes(w)),
    );
  }, [source, query, fresh, omit]);
  const anchor = options.find((r) => r.v.id === pinned && r.seconds <= budget);
  const blocked = !!pinned && !anchor;
  const plan = useMemo(() => {
    const eligible = options.filter(
      (r) => r !== anchor && (!variety || anchor?.creator !== r.creator),
    );
    const packed = fillTime(eligible, budget - (anchor?.seconds || 0), variety);
    return anchor ? [anchor, ...packed] : packed;
  }, [anchor, options, budget, variety]);
  const order = (r: Pick) =>
    first.includes(r.v.id) ? first.indexOf(r.v.id) : first.length;
  const rows = blocked ? [] : [...plan].sort((a, b) => order(a) - order(b));
  const used = total(rows);
  return (
    <section className="breakPlan">
      <p>
        {tr(
          "Uses full lengths at 1× from loaded videos. Playback speed and resume points can change the finish time.",
        )}
      </p>
      <div className="breakTimes">
        {[10, 20, 30, 60].map((n) => (
          <button
            key={n}
            aria-pressed={budget === n * 60}
            onClick={() => set(String(n))}
          >
            {n} min
          </button>
        ))}
        <input
          aria-label={tr("Break length in minutes")}
          inputMode="numeric"
          value={minutes}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <input
        type="search"
        aria-label={tr("Filter by video or creator")}
        placeholder={tr("Filter by video or creator")}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <label>
        <input
          type="checkbox"
          checked={fresh}
          onChange={(e) => restrict(e.target.checked)}
        />
        {tr("Unwatched only")}
      </label>
      <label>
        <input
          type="checkbox"
          checked={variety}
          onChange={(e) => vary(e.target.checked)}
        />
        {tr("One per channel")}
      </label>
      <select
        aria-label={tr("Must include")}
        value={pinned}
        onChange={(e) => pin(e.target.value)}
      >
        <option value="">
          {tr("Must include")} · {tr("Any")}
        </option>
        {blocked && (
          <option disabled value={pinned}>
            {source.find((r) => r.v.id === pinned)?.v.title}
          </option>
        )}
        {options
          .filter((r) => r.seconds <= budget)
          .map((r) => (
            <option key={r.v.id} value={r.v.id}>
              {r.v.duration} · {r.v.title}
            </option>
          ))}
      </select>
      {omit.length > 0 && (
        <button onClick={() => skip(omit.slice(0, -1))}>
          {tr("Undo last skip")} ({omit.length})
        </button>
      )}
      <strong role="status">
        {!budget
          ? tr("Enter 1 to 180 minutes.")
          : blocked
            ? tr("Change the required video or adjust your filters and time.")
            : !source.length
              ? tr("No regular videos with a known length.")
              : !rows.length
                ? tr("Nothing fits. Try more minutes or change the filters.")
                : tr("Videos") +
                  " " +
                  rows.length +
                  " · " +
                  clock(used) +
                  " / " +
                  clock(budget) +
                  " · " +
                  clock(budget - used) +
                  " " +
                  tr("spare")}
      </strong>
      {!!rows.length && (
        <button
          className="playBreak"
          onClick={() => {
            if (start(rows.map((r) => r.v))) close();
          }}
        >
          {tr("Play this plan")}
        </button>
      )}
      {rows.map(({ v }, i) => (
        <div className="breakEntry" key={v.id}>
          <Thumbnail id={v.id} />
          <span>
            {v.title}
            <small>
              {v.duration} · {v.by}
            </small>
          </span>
          <button
            disabled={!i}
            aria-label={tr("Move to top") + " · " + v.title}
            onClick={() =>
              prefer([
                v.id,
                ...rows.filter((r) => r.v !== v).map((r) => r.v.id),
              ])
            }
          >
            <ArrowUp size={18} />
          </button>
          <button
            aria-label={tr("Skip and refill") + " · " + v.title}
            onClick={() => {
              if (pinned === v.id) pin("");
              skip([...omit, v.id]);
            }}
          >
            <X size={18} />
          </button>
        </div>
      ))}
    </section>
  );
}
