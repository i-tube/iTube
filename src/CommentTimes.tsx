import { useState, useEffect, type RefObject } from "react";
import { clock, type Chapter } from "./chapters";
import { tr } from "./locale";
import { Frame } from "./Seek";

type Source = { author: string; body: string };
type Group = { time: number; rows: Source[]; chapter?: Chapter };
function references(body: string) {
  const times = new Set<number>();
  for (const [text] of body
    .replace(/https?:\/\/\S+/gi, " ")
    .matchAll(/(?<![\w:])(?:\d{1,2}:[0-5]\d|\d{1,3}):[0-5]\d(?!\w|:\d)/g)) {
    times.add(text.split(":").reduce((n, t) => n * 60 + Number(t), 0));
  }
  return [...times];
}
export function CommentTimes({
  rows,
  media,
  jump,
  board,
  chapters = [],
}: {
  rows: Source[];
  media?: RefObject<HTMLMediaElement | null>;
  jump?: (seconds: number) => void;
  board?: Parameters<typeof Frame>[0]["board"];
  chapters?: Chapter[];
}) {
  const [anchor, mark] = useState(() => media?.current?.currentTime ?? 0);
  const [duration, measure] = useState(() => media?.current?.duration);
  const [origin, remember] = useState<number>();
  const [lead, offset] = useState(0);
  const [order, sort] = useState("Timeline");
  const [past, hide] = useState(false);
  const [chapter, scope] = useState(-1);
  const [limit, more] = useState(30);
  const [error, warn] = useState(false);
  useEffect(() => {
    const el = media?.current;
    if (!el) return;
    const sync = () => measure(el.duration);
    sync();
    el.addEventListener("durationchange", sync);
    return () => el.removeEventListener("durationchange", sync);
  }, [media]);
  const finite =
    duration !== undefined && Number.isFinite(duration) && duration > 0;
  const reversed = chapters.slice().reverse();
  const groups = new Map<number, Group>();
  for (const row of rows) {
    const times = references(row.body).filter((t) => !finite || t < duration);
    if (past && times.some((t) => t > anchor)) continue;
    for (const time of times) {
      const section = reversed.find((c) => c.time <= time);
      if (chapter !== -1 && chapter !== section?.time) continue;
      const group: Group = groups.get(time) ?? {
        time,
        rows: [],
        chapter: section,
      };
      group.rows.push(row);
      groups.set(time, group);
    }
  }
  const list = [...groups.values()].sort((a, b) => {
    if (order === "Most mentioned" && a.rows.length !== b.rows.length)
      return b.rows.length - a.rows.length;
    if (order === "Nearest first") {
      const d = Math.abs(a.time - anchor) - Math.abs(b.time - anchor);
      if (d) return d;
    }
    return a.time - b.time;
  });
  function seek(time: number, back = false) {
    const el = media?.current;
    const target = back ? time : Math.max(0, time - lead);
    if (!el) {
      jump?.(target);
      return;
    }
    const from = el.currentTime;
    try {
      if (!finite || time >= duration) throw new Error();
      el.currentTime = target;
      remember(back ? undefined : (origin ?? from));
      warn(false);
    } catch {
      warn(true);
    }
  }
  return (
    <section className="commentTimes">
      <div className="timeTools">
        <select
          aria-label={tr("Order timestamps")}
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          {[
            "Timeline",
            "Most mentioned",
            ...(media ? ["Nearest first"] : []),
          ].map((name) => (
            <option key={name} value={name}>
              {tr(name)}
            </option>
          ))}
        </select>
        <select
          aria-label={tr("Start before timestamp")}
          value={lead}
          onChange={(e) => offset(Number(e.target.value))}
        >
          {[0, 5, 10, 15].map((t) => (
            <option key={t} value={t}>
              {t ? "−" + t + " s" : tr("Exact time")}
            </option>
          ))}
        </select>
        {chapters.length > 0 && (
          <select
            aria-label={tr("Filter by chapter")}
            value={chapter}
            onChange={(e) => scope(Number(e.target.value))}
          >
            <option value={-1}>{tr("All chapters")}</option>
            {chapters.map((c) => (
              <option key={c.time} value={c.time}>
                {clock(c.time)} · {c.title}
              </option>
            ))}
          </select>
        )}
        {media && (
          <>
            <button aria-pressed={past} onClick={() => hide(!past)}>
              {tr("Hide later timestamps")}
            </button>
            <button onClick={() => mark(media.current?.currentTime ?? anchor)}>
              {tr("Update position")} · {clock(anchor)}
            </button>
          </>
        )}
      </div>
      {origin !== undefined && (
        <button className="returnTime" onClick={() => seek(origin, true)}>
          {tr("Return to position")} · {clock(origin)}
        </button>
      )}
      {error && <p role="alert">{tr("Couldn’t seek to that position.")}</p>}
      {list.length === 0 && <p>{tr("No timestamps found.")}</p>}
      {list.slice(0, limit).map(({ time, rows, chapter }, i) => (
        <div key={time}>
          <button
            className="stampResult"
            disabled={media ? !finite : !jump}
            onClick={() => seek(time)}
          >
            {i < 12 && board && finite && (
              <Frame board={board} time={time} length={duration} />
            )}
            <strong>{clock(time)}</strong>
            <span>
              {chapter && <b>{chapter.title} · </b>}
              {rows[0].author} · {rows[0].body}
            </span>
          </button>
          {rows.length > 1 && (
            <details>
              <summary>
                {tr("Comments at this time")} · {rows.length}
              </summary>
              {rows.map((r, j) => (
                <p key={j}>
                  <b>{r.author}</b> {r.body}
                </p>
              ))}
            </details>
          )}
        </div>
      ))}
      {list.length > limit && (
        <button className="more" onClick={() => more(limit + 30)}>
          {tr("More timestamps")}
        </button>
      )}
    </section>
  );
}
