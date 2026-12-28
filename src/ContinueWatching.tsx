import { ResumePoints } from "./ResumePoints";
import { isGuest } from "./guest";
import { useContext, useRef, useState } from "react";
import { tr } from "./locale";
import { Context, Sheet, progress, Thumbnail } from "./library";
import { snapshot } from "./session";
import type { Video } from "./browser";
import { estimates } from "./estimates";
import { clock } from "./chapters";
import { fromCard } from "./motion";
import { useBranding } from "./branding";
export function HistoryTile({ v, badge }: { v: Video; badge?: string }) {
  const { play, branding, originals } = useContext(Context);
  const ref = useRef<HTMLButtonElement>(null);
  const alt = useBranding(v.id, originals.has(v.id) ? "Off" : branding, ref);
  return (
    <button
      ref={ref}
      onClick={(e) => {
        fromCard(v.id, e.currentTarget);
        play(v);
      }}
    >
      <div className="thumb">
        <Thumbnail id={v.id} short={v.short} alternative={alt.image} />
        {badge && <b>{badge}</b>}
        {v.short && <b>{tr("Shorts")}</b>}
        <i style={{ width: progress(v) + "%" }} />
      </div>
      <strong>{alt.title || v.title}</strong>
      <small>{v.by}</small>
    </button>
  );
}
type Entry = ReturnType<typeof estimates>[number];
function remaining(row: Entry) {
  return row.rate
    ? clock(Math.ceil(row.seconds)) + " " + tr("left")
    : Math.floor(row.v.progress) + "%";
}

export function ContinueWatching({
  history = [],
  home = false,
}: {
  history?: Video[];
  home?: boolean;
}) {
  const [open, show] = useState(false);
  // Home has already applied its hidden-channel and video filters.
  const source = home ? history : [...snapshot("resume"), ...history];
  const unique = new Map(source.map((v) => [v.id, v]));
  const videos = [...unique.values()]
    .filter((v) => !v.live && !v.short && !v.upcoming)
    .map(({ queueStart, sectionEnd, ...video }) => video);
  const rows = estimates(videos).filter(({ percent, rate, start }) => {
    return percent > 0 && percent < 98 && (!rate || start >= 10);
  });
  if (!rows.length) return null;
  return (
    <section className="resumeShelf" aria-label={tr("Continue watching")}>
      <div className="resumeHeading">
        <h2>{tr("Continue watching")}</h2>
        <button
          onClick={() => show(true)}
          aria-label={tr("Browse unfinished videos")}
        >
          {tr("View all")} · {rows.length}
        </button>
      </div>
      <div className="historyStrip">
        {rows.slice(0, home ? 10 : 12).map((row) => (
          <HistoryTile key={row.v.id} v={row.v} badge={remaining(row)} />
        ))}
      </div>
      {open && <ResumeList rows={rows} close={() => show(false)} />}
    </section>
  );
}

function ResumeList({ rows, close }: { rows: Entry[]; close: () => void }) {
  const { play, batch, user } = useContext(Context);
  const [query, search] = useState("");
  const [minutes, budget] = useState(0);
  const [order, sort] = useState("recent");
  const needle = query.trim().toLocaleLowerCase();
  const matches = rows.filter(
    ({ v, seconds, rate }) =>
      (!minutes || (rate && seconds <= minutes * 60)) &&
      (v.title + " " + v.by).toLocaleLowerCase().includes(needle),
  );
  if (order === "short")
    matches.sort((a, b) => (a.seconds || Infinity) - (b.seconds || Infinity));
  if (order === "progress") matches.sort((a, b) => b.percent - a.percent);
  function start(v: Video, t?: number) {
    close();
    play(v, undefined, t);
  }
  return (
    <Sheet title="Continue watching" close={close}>
      <div className="resumeBrowse list">
        <div className="resumeFilters">
          <input
            type="search"
            aria-label={tr("Search unfinished videos")}
            placeholder={tr("Title or channel")}
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <div>
            <select
              aria-label={tr("Time per video")}
              value={minutes}
              onChange={(e) => budget(Number(e.target.value))}
            >
              <option value="0">{tr("Any length")}</option>
              {[5, 10, 20, 30, 60].map((n) => (
                <option key={n} value={n}>
                  ≤ {n} min
                </option>
              ))}
            </select>
            <select
              aria-label={tr("Order unfinished videos")}
              value={order}
              onChange={(e) => sort(e.target.value)}
            >
              <option value="recent">{tr("Recent")}</option>
              <option value="short">{tr("Shortest left")}</option>
              <option value="progress">{tr("Most watched first")}</option>
            </select>
          </div>
        </div>
        <small>
          {tr("Estimated time at saved speeds. Limits apply per video.")}
        </small>
        {matches.length ? (
          <button
            className="resumeQueue"
            onClick={() => {
              batch(
                "append",
                matches.map((r) => r.v),
              );
              close();
            }}
          >
            {tr("Queue matches")} · {matches.length}
          </button>
        ) : (
          <p role="status">{tr("No unfinished videos match.")}</p>
        )}
        {matches.map((row) => {
          const { v, start: time, local, rate } = row;
          return (
            <article key={v.id} className="resumeItem">
              <button className="resumePlay" onClick={() => start(v)}>
                <div className="thumb">
                  <Thumbnail id={v.id} />
                  <i style={{ width: row.percent + "%" }} />
                </div>
                <span>
                  <strong>{v.title}</strong>
                  <small>{v.by}</small>
                  <small>
                    {remaining(row)}
                    {rate && rate !== 1 ? " · " + rate + "×" : ""}
                  </small>
                </span>
              </button>
              <div className="resumeActions">
                {time > 0 && (
                  <button onClick={() => start(v, Math.max(0, time - 30))}>
                    {tr("Back 30s")}
                  </button>
                )}
                <button onClick={() => start(v, 0)}>{tr("Start over")}</button>
                <small>
                  {local ? tr("This device") : tr("History")}
                  {time > 0 ? " · " + clock(time) : ""}
                </small>
              </div>
              {rate > 0 && (
                <ResumePoints
                  id={v.id}
                  length={time + row.seconds * rate}
                  percent={isGuest(user) ? 0 : v.progress}
                  jump={(t) => start(v, t)}
                  queue={(t) => {
                    batch("queue", [{ ...v, queueStart: t }]);
                    close();
                  }}
                />
              )}
            </article>
          );
        })}
      </div>
    </Sheet>
  );
}
