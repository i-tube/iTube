import { tr } from "./locale";
import { useRef, useEffect, useState, useContext, type RefObject } from "react";
import { read, store, Context } from "./library";
import type { Video } from "./browser";
import { clock, type Chapter } from "./chapters";
type Line = { start: number; end: number; text: string };
type Index = { video: Video; lines: Line[] };
const index = () => read<Index[]>("transcriptIndex", []);
export function TranscriptLibrary() {
  const [query, search] = useState(""),
    [list, set] = useState(index);
  const { play } = useContext(Context);
  const term = query.trim().toLowerCase();
  return (
    <div className="lab">
      <p>
        {tr(
          "Use Index transcript while reading a video. Up to 12 recent selections are kept on this device.",
        )}
      </p>
      <input
        placeholder={tr("Search indexed transcripts")}
        type="search"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {list.map(({ video, lines }) => (
        <div key={video.id}>
          <strong>{video.title}</strong>
          {term &&
            lines
              .filter((l) => l.text.toLowerCase().includes(term))
              .slice(0, 20)
              .map((l, i) => (
                <button key={i} onClick={() => play(video, undefined, l.start)}>
                  {clock(l.start)} · {l.text}
                </button>
              ))}
          <button
            onClick={() => {
              const next = list.filter((x) => x.video.id !== video.id);
              set(next);
              store("transcriptIndex", next);
            }}
          >
            {tr("Forget transcript")}
          </button>
        </div>
      ))}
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
            next.length && index()[0]?.video.id === video.id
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
