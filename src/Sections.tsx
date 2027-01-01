import { moments } from "./Moments";
import { ChevronUp, ChevronDown, Ellipsis } from "lucide-react";
import { tr } from "./locale";
import {
  useMemo,
  useRef,
  useEffect,
  useState,
  useContext,
  type RefObject,
} from "react";
import { read, store, Context, Thumbnail } from "./library";
import type { Video } from "./browser";
import { clock, timestamp, type Chapter } from "./chapters";
type Line = { start: number; end: number; text: string };
type Index = { video: Video; lines: Line[] };
const index = () => read<Index[]>("transcriptIndex", []);
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
function prepare({ video, lines }: Index) {
  let text = "";
  const starts = lines.map((line) => {
    const start = text.length;
    text += fold(line.text) + " ";
    return start;
  });
  return { video, lines, text, starts };
}
function hits(
  { text, starts, lines }: ReturnType<typeof prepare>,
  term: string,
  whole: boolean,
  from: number,
  until: number,
) {
  const within = (i: number) =>
    lines[i].start >= from && lines[i].start < until;
  if (!term)
    return lines.flatMap((_, i) => (within(i) ? [{ first: i, last: i }] : []));
  const results: { first: number; last: number }[] = [];
  let i = 0;
  for (
    let p = text.indexOf(term);
    p !== -1;
    p = text.indexOf(term, p + term.length)
  ) {
    while (starts[i + 1] <= p) i++;
    if (!within(i) || results.at(-1)?.first === i) continue;
    if (
      whole &&
      (/[\p{L}\p{N}_]$/u.test(text.slice(Math.max(0, p - 2), p)) ||
        /^[\p{L}\p{N}_]/u.test(
          text.slice(p + term.length, p + term.length + 2),
        ))
    )
      continue;
    let last = i;
    while (starts[last + 1] < p + term.length) last++;
    if (last < lines.length) results.push({ first: i, last });
  }
  return results;
}
function TranscriptCard({
  entry,
  found,
  context,
  lead,
  filtered,
  term,
  forget,
  close,
}: {
  entry: ReturnType<typeof prepare>;
  found: ReturnType<typeof hits> | null;
  context: number;
  lead: number;
  filtered: boolean;
  term: string;
  forget: () => void;
  close: () => void;
}) {
  const { play, batch } = useContext(Context);
  const { video, lines } = entry;
  const [limit, more] = useState(20);
  const [open, expand] = useState(filtered);
  const [active, pick] = useState<number>();
  const [message, tell] = useState("");
  const [fallback, manual] = useState("");
  const count = found?.length ?? lines.length;
  const shown = !open
    ? []
    : found
      ? found.slice(0, limit)
      : lines.slice(0, limit).map((_, i) => ({ first: i, last: i }));
  function start(line: Line) {
    return Math.max(0, line.start - lead);
  }
  function jump(line: Line) {
    close();
    play(video, undefined, start(line));
  }
  return (
    <section className="indexCard">
      <button
        className="indexTitle"
        aria-expanded={open}
        onClick={() => expand(!open)}
      >
        <Thumbnail id={video.id} short={video.short} />
        <span>
          <strong>{video.title}</strong>
          <small>{video.by}</small>
          <small>
            {count}{" "}
            {tr(
              term
                ? count === 1
                  ? "matching line"
                  : "matching lines"
                : count === 1
                  ? "caption line"
                  : "caption lines",
            )}
          </small>
        </span>
        {open ? <ChevronUp /> : <ChevronDown />}
      </button>
      {shown.map(({ first, last }) => {
        const line = lines[first],
          time = Math.floor(line.start);
        const excerpt = lines
          .slice(first, last + 1)
          .map((l) => l.text)
          .join(" ");
        const selected = first === active;
        return (
          <div key={first} className="indexLine">
            <div className="indexJump">
              <button onClick={() => jump(line)}>
                <time>{clock(line.start)}</time>
                <span>{excerpt}</span>
              </button>
              <button
                aria-expanded={selected}
                aria-label={tr("Passage options") + " " + clock(line.start)}
                onClick={() => {
                  pick(selected ? undefined : first);
                  tell("");
                  manual("");
                }}
              >
                <Ellipsis />
              </button>
            </div>
            {selected && (
              <div className="indexActions">
                {[
                  ...lines.slice(Math.max(0, first - context), first),
                  ...lines.slice(last + 1, last + 1 + context),
                ].map((near, i) => (
                  <button key={i} onClick={() => jump(near)}>
                    <time>{clock(near.start)}</time> {near.text}
                  </button>
                ))}
                <div className="personalChips">
                  <button
                    onClick={() => {
                      const before = moments();
                      const exists = () =>
                        moments().some(
                          (m) => m.video.id === video.id && m.time === time,
                        );
                      if (exists())
                        return tell(tr("Moment already saved here"));
                      store("moments", [
                        { video, time, note: excerpt },
                        ...before,
                      ]);
                      tell(
                        tr(
                          exists()
                            ? "Moment saved"
                            : "Couldn’t save on this device",
                        ),
                      );
                    }}
                  >
                    {tr("Save moment")}
                  </button>
                  <button
                    onClick={async () => {
                      const url = "https://youtu.be/" + video.id + "?t=" + time;
                      try {
                        await navigator.clipboard.writeText(url);
                        tell(tr("Link copied"));
                        manual("");
                      } catch {
                        manual(url);
                        tell(tr("Select the link to copy it"));
                      }
                    }}
                  >
                    {tr("Copy timed link")}
                  </button>
                  {!video.short && !video.live && !video.upcoming && (
                    <button
                      onClick={() =>
                        batch("append", [{ ...video, queueStart: start(line) }])
                      }
                    >
                      {tr("Queue passage")} · {clock(start(line))}
                    </button>
                  )}
                </div>
                {fallback && (
                  <input
                    aria-label={tr("Timed link")}
                    readOnly
                    value={fallback}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                )}
                <small role="status">{message}</small>
              </div>
            )}
          </div>
        );
      })}
      <div className="personalChips">
        {shown.length > 0 && shown.length < count && (
          <button onClick={() => more(limit + 20)}>
            {tr("More lines")} · {count - shown.length}
          </button>
        )}
        <button onClick={forget}>{tr("Forget transcript")}</button>
      </div>
    </section>
  );
}
export function TranscriptLibrary({ close }: { close: () => void }) {
  const [query, search] = useState(""),
    [list, set] = useState(index);
  const [scope, choose] = useState(""),
    [removed, undo] = useState<Index[]>();
  const [error, warn] = useState("");
  const prepared = useMemo(() => list.map(prepare), [list]);
  const term = fold(query);
  const [whole, exact] = useState(false),
    [ranked, rank] = useState(false);
  const [creator, channel] = useState(""),
    [lower, begin] = useState(""),
    [upper, end] = useState("");
  const [context, radius] = useState(1),
    [lead, rewind] = useState(0);
  const from = lower.trim() ? timestamp(lower.trim()) : 0;
  const until = upper.trim() ? timestamp(upper.trim()) : Infinity;
  const invalid = from === undefined || until === undefined || from >= until;
  const filtered = !!term || !!lower.trim() || !!upper.trim();
  const results = useMemo(() => {
    if (from === undefined || until === undefined || from >= until) return [];
    const rows = prepared
      .filter(
        (e) =>
          (!scope || e.video.id === scope) &&
          (!creator || e.video.by === creator),
      )
      .map((entry) => ({
        entry,
        found: filtered ? hits(entry, term, whole, from, until) : null,
      }))
      .filter((r) => r.found === null || r.found.length);
    if (ranked && term)
      rows.sort((a, b) => (b.found?.length ?? 0) - (a.found?.length ?? 0));
    return rows;
  }, [prepared, scope, creator, term, whole, from, until, filtered, ranked]);
  const modified = !!(
    whole ||
    ranked ||
    creator ||
    lower ||
    upper ||
    context !== 1 ||
    lead
  );
  function write(next: Index[], restore = false) {
    if (JSON.stringify(index()) !== JSON.stringify(list))
      return warn(tr("Library changed. Reopen to refresh."));
    store("transcriptIndex", next);
    if (JSON.stringify(index()) !== JSON.stringify(next))
      return warn(tr("Couldn’t save on this device"));
    warn("");
    undo(restore ? undefined : list);
    set(next);
    choose("");
    channel("");
  }
  return (
    <div className="transcriptShelf">
      {!!list.length && (
        <div className="indexFilters">
          <input
            aria-label={tr("Search indexed transcripts")}
            placeholder={tr("Search indexed transcripts")}
            type="search"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label={tr("Search within video")}
            value={scope}
            onChange={(e) => {
              choose(e.target.value);
              channel("");
            }}
          >
            <option value="">{tr("All videos")}</option>
            {list.map(({ video }) => (
              <option value={video.id} key={video.id}>
                {video.title} · {video.by}
              </option>
            ))}
          </select>
          <details className="passageFilters">
            <summary>
              {tr("Search and playback options")}
              {modified ? " •" : ""}
            </summary>
            <div className="indexFilters">
              <select
                aria-label={tr("Channel")}
                value={creator}
                onChange={(e) => {
                  channel(e.target.value);
                  choose("");
                }}
              >
                <option value="">{tr("All channels")}</option>
                {[...new Set(list.map((e) => e.video.by).filter(Boolean))]
                  .sort()
                  .map((by) => (
                    <option key={by} value={by}>
                      {by}
                    </option>
                  ))}
              </select>
              <div className="personalChips">
                <button aria-pressed={whole} onClick={() => exact(!whole)}>
                  {tr("Whole words")}
                </button>
                <button aria-pressed={ranked} onClick={() => rank(!ranked)}>
                  {tr("Most matches")}
                </button>
              </div>
              <div className="passageRange">
                <label>
                  {tr("From time")}
                  <input
                    placeholder="0:00"
                    value={lower}
                    onChange={(e) => begin(e.target.value)}
                  />
                </label>
                <label>
                  {tr("Before time")}
                  <input
                    placeholder="1:30:00"
                    value={upper}
                    onChange={(e) => end(e.target.value)}
                  />
                </label>
              </div>
              <label>
                {tr("Context lines per side")}
                <select
                  value={context}
                  onChange={(e) => radius(Number(e.target.value))}
                >
                  {[0, 1, 2, 3, 5].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                {tr("Start before passage")}
                <select
                  value={lead}
                  onChange={(e) => rewind(Number(e.target.value))}
                >
                  {[0, 3, 5, 10, 15].map((n) => (
                    <option key={n} value={n}>
                      {n} s
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => {
                  exact(false);
                  rank(false);
                  channel("");
                  choose("");
                  begin("");
                  end("");
                  radius(1);
                  rewind(0);
                }}
              >
                {tr("Reset options")}
              </button>
            </div>
          </details>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {removed && (
        <div className="personalChips" role="status">
          {tr("Transcript removed")}
          <button onClick={() => write(removed, true)}>{tr("Undo")}</button>
        </div>
      )}
      {!list.length ? (
        <p>
          {tr(
            "Use Index transcript while reading a video. Up to 12 recent selections are kept on this device.",
          )}
        </p>
      ) : (
        <>
          {invalid ? (
            <p role="alert">
              {tr("Use m:ss or h:mm:ss with the end after the start.")}
            </p>
          ) : (
            !results.length && <p role="status">{tr("No matching lines")}</p>
          )}
          {results.map(({ entry: e, found }) => (
            <TranscriptCard
              key={JSON.stringify([
                e.video.id,
                term,
                whole,
                from,
                until,
                filtered,
              ])}
              entry={e}
              term={term}
              found={found}
              context={context}
              lead={lead}
              filtered={filtered}
              close={close}
              forget={() =>
                write(list.filter((x) => x.video.id !== e.video.id))
              }
            />
          ))}
        </>
      )}
    </div>
  );
}
export function Passage({
  lines,
  video,
  time,
  save,
  range,
  suggest,
}: {
  lines: Line[];
  video: Video;
  time: () => number;
  save: (line: Line) => void;
  range: (a: number, b: number) => void;
  suggest?: (c: Chapter[]) => void;
}) {
  const [first, choose] = useState<number>(),
    [message, tell] = useState("");
  const current = () => {
    const t = time();
    const i = lines.findIndex((x) => x.end > t);
    return i < 0 ? lines.length - 1 : i;
  };
  function selected() {
    const a = first ?? current(),
      b = current();
    return lines.slice(Math.min(a, b), Math.max(a, b) + 1);
  }
  return (
    <details className="lab">
      <summary>{tr("Passages & transcript library")}</summary>
      <button
        onClick={() => {
          const next = [
            { video, lines: lines.slice(0, 2500) },
            ...index().filter((v) => v.video.id !== video.id),
          ].slice(0, 12);
          while (next.length && JSON.stringify(next).length > 600000)
            next.pop();
          if (next.length) store("transcriptIndex", next);
          tell(
            next.length && JSON.stringify(index()) === JSON.stringify(next)
              ? "Indexed on this device · You → Transcripts"
              : "Not enough storage",
          );
        }}
      >
        {tr("Index transcript")}
      </button>
      {suggest && (
        <button
          onClick={() => {
            const result: Chapter[] = [];
            lines.forEach((l, i) => {
              const prev = result.at(-1);
              if (
                !prev ||
                l.start - prev.time > 240 ||
                (l.start - prev.time >= 60 && l.start - lines[i - 1].end > 2)
              )
                result.push({
                  time: prev ? l.start : 0,
                  title: l.text.slice(0, 75),
                });
            });
            if (result.length > 1) suggest(result);
            else tell(tr("Not enough distinct sections."));
          }}
        >
          {tr("Suggest chapters from pauses")}
        </button>
      )}
      <button onClick={() => choose(current())}>
        {tr("Start passage here")}
      </button>
      {first !== undefined && lines[first] && (
        <>
          <small>
            {tr("From ")}
            {clock(lines[first].start)}
            {tr(" · Tap another line to set the other end.")}
          </small>
          <button
            onClick={() => {
              const part = selected();
              save({
                ...part[0],
                text: part.map((l) => l.text).join(" "),
                end: part.at(-1)!.end,
              });
            }}
          >
            {tr("Save passage")}
          </button>
          <button
            onClick={() => {
              const part = selected();
              range(part[0].start, part.at(-1)!.end);
            }}
          >
            {tr("Loop passage")}
          </button>
        </>
      )}
      <small role="status">{tr(message)}</small>
    </details>
  );
}
type Rules = Record<string, number>;
export function useSections(
  media: RefObject<HTMLMediaElement | null>,
  v: Video,
  official: Chapter[] | undefined,
  speed: RefObject<number>,
  show: (s: string) => void,
) {
  const until = useRef(v.sectionEnd);
  const [generated, suggest] = useState<Chapter[]>([]);
  const chapters = official?.length ? official : generated;
  const [rules, set] = useState(() => read<Rules>("chapterRules", {}));

  useEffect(() => {
    const el = media.current;
    if (!el || v.short || v.live) return;
    let last = "",
      overridden = false;
    function tick() {
      if (!el || el.seeking) return;
      const t = el.currentTime;

      if (until.current && t >= until.current) {
        until.current = undefined;
        el.pause();
        return;
      }
      let i = chapters.length - 1;
      while (i >= 0 && chapters[i].time > t) i--;
      const k = v.id + ":" + chapters[i]?.time;
      if (k === last) return;
      last = k;
      if (overridden) {
        el.playbackRate = speed.current;
        overridden = false;
      }
      if (i < 0) return;
      if (rules[k] === 0 && chapters[i + 1]) {
        el.currentTime = chapters[i + 1].time;
        return;
      }
      if (rules[k]) {
        el.playbackRate = rules[k];
        overridden = true;
      }
    }
    el.addEventListener("timeupdate", tick);
    tick();
    return () => {
      el.removeEventListener("timeupdate", tick);
      if (overridden) el.playbackRate = speed.current;
    };
  }, [chapters, media, rules, v.id, v.live, v.short, v.sectionEnd, speed]);
  const controls = chapters.length > 0 && (
    <details className="lab">
      <summary>{tr("Chapter preferences")}</summary>
      {chapters.map((c, i) => {
        const key = v.id + ":" + c.time;
        return (
          <label className="row" key={key}>
            {clock(c.time)} {c.title}
            <select
              aria-label={"Preference for " + c.title}
              value={rules[key] ?? ""}
              onChange={(e) => {
                const next = { ...rules };
                if (e.target.value === "") delete next[key];
                else next[key] = +e.target.value;
                set(next);
                store("chapterRules", next);
              }}
            >
              <option value="">{tr("Normal")}</option>
              {i + 1 < chapters.length && (
                <option value="0">{tr("Skip")}</option>
              )}
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
        );
      })}
    </details>
  );
  return {
    chapters,
    controls,
    suggest: official?.length
      ? undefined
      : (items: Chapter[]) => {
          suggest(items);
          show("Chapters");
        },
  };
}
