import { useEffect, useState, type RefObject } from "react";
import { clock, timestamp, type Chapter } from "./chapters";
import { read, store } from "./library";
import { tr } from "./locale";
import "./sleep.css";

function nextTime(value: string, now: number) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return;
  const [hour, minute] = value.split(":").map(Number);
  const date = new Date(now);
  if (hour * 60 + minute <= date.getHours() * 60 + date.getMinutes())
    date.setDate(date.getDate() + 1);
  date.setHours(hour, minute, 0, 0);
  if (date.getHours() === hour && date.getMinutes() === minute) return date;
}

export function SleepTimer({
  sleep,
  stopAt,
  chapters,
  live,
  short,
  media,
  change,
}: {
  sleep: number;
  stopAt: number;
  chapters: Chapter[];
  live: boolean;
  short: boolean;
  media: RefObject<HTMLMediaElement | null>;
  change: (deadline: number, boundary: number) => void;
}) {
  const [now, tick] = useState(Date.now);
  const [position, seek] = useState(() => media.current?.currentTime || 0);
  const [duration, length] = useState(() => media.current?.duration || 0);
  const [budget, setBudget] = useState("15");
  const [filter, search] = useState("");
  const [rate, setRate] = useState(() => media.current?.playbackRate || 1);
  const [minutes, enter] = useState("");
  const [local, pick] = useState("");
  const [at, mark] = useState("");
  const [last, remember] = useState(() => read<number>("lastSleepMinutes", 0));
  const [mode, choose] = useState("Duration");
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    function sync() {
      tick(Date.now());
      seek(Math.floor(el!.currentTime));
      length(el!.duration);
      setRate(el!.playbackRate || 1);
    }
    const timer = window.setInterval(sync, 1000);
    const events = ["seeked", "ratechange", "durationchange"];
    events.forEach((event) => el.addEventListener(event, sync));
    window.addEventListener("pageshow", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      clearInterval(timer);
      events.forEach((event) => el.removeEventListener(event, sync));
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [media]);
  const sections = !short && !live && chapters.length > 0;
  const seconds = Math.max(0, Math.ceil((sleep - now) / 1000));
  function start(n: number) {
    if (!Number.isInteger(n) || n < 1 || n > 720) return;
    const instant = Date.now();
    tick(instant);
    change(instant + n * 60000, 0);
    remember(n);
    store("lastSleepMinutes", n);
  }
  function until(t: number) {
    if (t > (media.current?.currentTime || 0)) change(-1, t);
  }
  const target = nextTime(local, now);
  const point = timestamp(at.trim());
  const canSeek =
    point !== undefined &&
    point > position &&
    Number.isFinite(duration) &&
    point < duration;
  const format = (d: Date) =>
    d.toLocaleString(document.documentElement.lang, {
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  const finite =
    !live &&
    !short &&
    Number.isFinite(duration) &&
    duration > position &&
    rate > 0;
  const estimate = (end: number) =>
    clock(Math.ceil((end - position) / rate)) + " · " + rate + "×";
  const ends = chapters
    .map((chapter, i) => ({
      title: chapter.title,
      end: chapters[i + 1]?.time ?? duration,
    }))
    .filter((c) => c.end > position && c.end <= duration);
  const valid = /^\d{1,3}$/.test(budget) && +budget >= 1 && +budget <= 720;
  const limit = valid
    ? Math.min(duration, Math.floor(position + Number(budget) * 60 * rate))
    : 0;
  const fit = ends.filter((c) => c.end <= limit).at(-1);
  const boundary = stopAt || duration;
  const earlier = ends.filter((c) => c.end < boundary).at(-1);
  const later = ends.find((c) => c.end > boundary);
  function plan(end: number) {
    const el = media.current;
    if (
      !el ||
      !Number.isFinite(el.duration) ||
      end <= el.currentTime ||
      end > el.duration
    )
      return;
    if (end === el.duration) change(-1, 0);
    else until(end);
  }
  const modes = [
    "Duration",
    "Local time",
    ...(finite ? ["Time budget"] : []),
    ...(!live && !short ? ["Timestamp"] : []),
    ...(sections ? ["Chapter"] : []),
  ];
  return (
    <>
      <label className="row">
        {tr("Sleep timer")}
        <select
          aria-label={tr("Sleep timer")}
          value={sleep > 0 ? "active" : sleep === -1 && stopAt ? -2 : sleep}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n > 0) return start(n);
            if (n === -2)
              return change(
                -1,
                chapters.find((c) => c.time > (media.current?.currentTime || 0))
                  ?.time || 0,
              );
            change(n, 0);
          }}
        >
          {sleep > 0 && (
            <option value="active" disabled>
              {Math.ceil(seconds / 60)}
              {tr(" min left")}
            </option>
          )}
          <option value={0}>{tr("Off")}</option>
          {(sections || !!stopAt) && (
            <option value={-2}>
              {stopAt && sleep === -1 ? clock(stopAt) : tr("End of chapter")}
            </option>
          )}
          {[5, 10, 15, 30, 45, 60].map((n) => (
            <option key={n} value={n}>
              {n}
              {tr(" minutes")}
            </option>
          ))}
          {!live && <option value={-1}>{tr("End of video")}</option>}
        </select>
      </label>
      {sleep !== 0 && (
        <div className="sleepActive">
          <strong>
            {sleep > 0
              ? clock(seconds) + " · " + format(new Date(sleep))
              : stopAt
                ? tr("Pause at") + " " + clock(stopAt)
                : tr("End of video")}
          </strong>
          {sleep === -1 && finite && (
            <>
              <small>
                {tr("Estimated play time")} · {estimate(boundary)}
              </small>
              <div>
                <button
                  disabled={boundary - 10 <= position}
                  onClick={() => plan(boundary - 10)}
                >
                  −10 s
                </button>
                <button
                  disabled={!stopAt || boundary + 10 > duration}
                  onClick={() => plan(boundary + 10)}
                >
                  +10 s
                </button>
                {earlier && (
                  <button onClick={() => plan(earlier.end)}>
                    {tr("Earlier chapter end")} · {clock(earlier.end)}
                  </button>
                )}
                {later && (
                  <button onClick={() => plan(later.end)}>
                    {tr("Later chapter end")} · {clock(later.end)}
                  </button>
                )}
              </div>
            </>
          )}
          <div>
            {sleep > 0 && (
              <>
                <button
                  disabled={seconds <= 300}
                  onClick={() => change(sleep - 300000, 0)}
                >
                  −5 min
                </button>
                <button
                  disabled={seconds > 715 * 60}
                  onClick={() => change(sleep + 300000, 0)}
                >
                  +5 min
                </button>
              </>
            )}
            <button onClick={() => change(0, 0)}>{tr("Cancel timer")}</button>
          </div>
        </div>
      )}
      <details className="lab sleepTools">
        <summary>{tr("More timer options")}</summary>
        <div className="personalChips">
          {modes.map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => choose(m)}>
              {tr(m)}
            </button>
          ))}
        </div>
        {mode === "Time budget" && finite && (
          <>
            <label>
              {tr("Available minutes (1–720)")}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={720}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </label>
            {valid && limit > position ? (
              <>
                <button onClick={() => plan(limit)}>
                  {tr("Set video stop")} · {clock(limit)}
                </button>
                <small>
                  {tr("Estimated play time")} · {estimate(limit)}
                </small>
                {sections &&
                  (fit ? (
                    <button onClick={() => plan(fit.end)}>
                      {tr("Last chapter that fits")} · {fit.title} ·{" "}
                      {clock(fit.end)}
                    </button>
                  ) : (
                    <small>{tr("No chapter ends within this budget.")}</small>
                  ))}
              </>
            ) : (
              <small>{tr("Enter 1–720 minutes")}</small>
            )}
            <small>
              {tr(
                "Sets a video position at the current speed. Pauses, skips and speed changes affect the finish time.",
              )}
            </small>
          </>
        )}
        {mode === "Duration" && (
          <>
            <label>
              {tr("Minutes (1–720)")}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={720}
                value={minutes}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
            <button
              disabled={
                !/^\d+$/.test(minutes) || +minutes < 1 || +minutes > 720
              }
              onClick={() => start(+minutes)}
            >
              {tr("Start timer")}
            </button>
            {Number.isInteger(last) && last >= 1 && last <= 720 && (
              <button onClick={() => start(last)}>
                {tr("Use last duration")} · {last} min
              </button>
            )}
          </>
        )}
        {mode === "Local time" && (
          <>
            <label>
              {tr("Stop time")}
              <input
                type="time"
                value={local}
                onChange={(e) => pick(e.target.value)}
              />
            </label>
            <button
              disabled={!target}
              onClick={() => {
                const deadline = nextTime(local, Date.now());
                if (deadline) change(deadline.getTime(), 0);
              }}
            >
              {tr("Pause at")} {target ? format(target) : "—"}
            </button>
            <small>
              {tr(
                "Uses the next occurrence on this device. iOS may delay pausing while suspended.",
              )}
            </small>
          </>
        )}
        {mode === "Timestamp" && !short && !live && (
          <>
            <label>
              {tr("Video time")}
              <input
                type="text"
                placeholder="1:23:45"
                value={at}
                onChange={(e) => mark(e.target.value)}
              />
            </label>
            <button
              disabled={!canSeek}
              onClick={() => {
                if (canSeek) until(point);
              }}
            >
              {tr("Pause at timestamp")}
            </button>
            <small>
              {tr(
                "Choose a later point before the end. Seeking past it also pauses.",
              )}
            </small>
          </>
        )}
        {mode === "Chapter" && sections && (
          <label>
            {tr("Find a chapter")}
            <input
              type="search"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        )}
        {mode === "Chapter" && sections && (
          <label>
            {tr("Stop after chapter")}
            <select
              value=""
              onChange={(e) => {
                const t = Number(e.target.value);
                if (t === -1) change(-1, 0);
                else until(t);
              }}
            >
              <option value="" disabled>
                {tr("Choose chapter")}
              </option>
              {chapters.map((c, i) => {
                if (
                  !c.title.toLowerCase().includes(filter.trim().toLowerCase())
                )
                  return null;
                const end = chapters[i + 1]?.time;
                if (end !== undefined && end <= position) return null;
                return (
                  <option key={c.time} value={end ?? -1}>
                    {c.title} ·{" "}
                    {end !== undefined ? clock(end) : tr("End of video")}
                    {finite && " · ≈ " + estimate(end ?? duration)}
                  </option>
                );
              })}
            </select>
          </label>
        )}
      </details>
    </>
  );
}
