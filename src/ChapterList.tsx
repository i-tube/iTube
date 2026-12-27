import { ChapterPlan, type PlanActions } from "./ChapterPlan";
import {
  useEffect,
  useState,
  type ComponentProps,
  type RefObject,
} from "react";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Repeat,
  Bookmark,
  Share2,
} from "lucide-react";
import type { Video } from "./browser";
import { type Chapter, clock, timestamp } from "./chapters";
import { tr } from "./locale";
import { Frame } from "./Seek";
import { SaveMoment } from "./Personal";
import "./chapterList.css";

export function ChapterList({
  chapters,
  video,
  media,
  board,
  close,
  share,
  repeat,
  looping,
  plan,
  stop,
  live,
}: {
  chapters: Chapter[];
  video: Video;
  media: RefObject<HTMLMediaElement | null>;
  board?: ComponentProps<typeof Frame>["board"];
  close: () => void;
  share: (time: number) => void;
  repeat: (a: number, b: number) => void;
  looping: boolean;
  plan: PlanActions;
  stop: () => void;
  live: boolean;
}) {
  const [editing, edit] = useState(false);
  const [query, search] = useState("");
  const [menu, open] = useState<number>();
  const [saving, save] = useState<Chapter>();
  const [position, move] = useState(() =>
    Math.floor(media.current?.currentTime || 0),
  );
  const [rate, setRate] = useState(() => media.current?.playbackRate || 1);
  const [duration, length] = useState(() => media.current?.duration || 0);
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    function sync() {
      move(Math.floor(el!.currentTime));
      length(el!.duration);
      setRate(el!.playbackRate);
    }
    sync();
    el.addEventListener("timeupdate", sync);
    el.addEventListener("durationchange", sync);
    el.addEventListener("ratechange", sync);
    return () => {
      el.removeEventListener("timeupdate", sync);
      el.removeEventListener("durationchange", sync);
      el.removeEventListener("ratechange", sync);
    };
  }, [media]);
  const next = chapters.findIndex((c) => c.time > position);
  const current = (next < 0 ? chapters.length : next) - 1;
  const end = (i: number) =>
    chapters[i + 1]?.time ?? (Number.isFinite(duration) ? duration : 0);
  const term = query.trim().toLowerCase();
  const at = timestamp(term);
  const valid =
    at !== undefined && !live && Number.isFinite(duration) && at < duration;
  const matches = chapters
    .map((c, i) => ({ c, i }))
    .filter(({ c, i }) =>
      at !== undefined
        ? valid && c.time <= at && at < end(i)
        : c.title.toLowerCase().includes(term),
    );
  function jump(t: number) {
    if (!media.current) return;
    if (looping) stop();
    media.current.currentTime = t;
    close();
  }
  if (saving)
    return (
      <>
        <button className="backChapters" onClick={() => save(undefined)}>
          <ChevronLeft />
          {tr("Chapters")}
        </button>
        <SaveMoment
          video={video}
          time={saving.time}
          excerpt={saving.title}
          done={close}
        />
      </>
    );
  return (
    <div className="chapters chapterList">
      <div className="chapterNav">
        <button
          aria-label={tr("Previous chapter")}
          disabled={current < 1}
          onClick={() => jump(chapters[current - 1].time)}
        >
          <ChevronLeft />
        </button>
        {editing ? (
          <input
            autoFocus
            onBlur={() => {
              if (!query) edit(false);
            }}
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              open(undefined);
            }}
            placeholder={tr("Title or timestamp")}
            aria-label={tr("Find chapter")}
          />
        ) : (
          <button className="findChapter" onClick={() => edit(true)}>
            <Search size={17} />
            {tr("Find chapter")}
          </button>
        )}
        <button
          aria-label={tr("Next chapter")}
          disabled={current + 1 >= chapters.length}
          onClick={() => jump(chapters[current + 1].time)}
        >
          <ChevronRight />
        </button>
      </div>
      {!live &&
        chapters.length > 1 &&
        Number.isFinite(duration) &&
        duration > 0 && (
          <ChapterPlan
            key={video.id}
            video={video}
            currentTime={() => media.current?.currentTime ?? position}
            chapters={chapters}
            actions={plan}
            position={position}
            duration={duration}
            rate={rate}
            close={close}
          />
        )}
      {looping && !plan.active && (
        <button className="chapterCommand" onClick={stop}>
          <Repeat size={18} />
          {tr("Stop repeating")}
        </button>
      )}
      {valid && (
        <button className="chapterCommand" onClick={() => jump(at)}>
          {tr("Jump to")} {clock(at)}
        </button>
      )}
      {!matches.length && !valid && (
        <p role="status">
          {at !== undefined ? tr("Time outside video") : tr("No matches")}
        </p>
      )}
      {matches.map(({ c, i }) => {
        const active = i === current;
        const span = end(i) - c.time;
        return (
          <div key={c.time} className="chapterEntry" data-active={active}>
            <div className="chapterMain">
              <button
                aria-current={active ? "time" : undefined}
                onClick={() => jump(c.time)}
              >
                {board && Number.isFinite(duration) && duration > 0 && (
                  <Frame board={board} time={c.time} length={duration} />
                )}
                <span>
                  <strong>{c.title}</strong>
                  <small>
                    <time>{clock(c.time)}</time>
                    {span > 0 && (
                      <>
                        {" "}
                        ·{" "}
                        {active
                          ? clock(end(i) - position) + " " + tr("left")
                          : clock(span)}
                      </>
                    )}
                  </small>
                  {active && span > 0 && (
                    <progress
                      aria-label={tr("Chapter progress")}
                      value={position - c.time}
                      max={span}
                    />
                  )}
                </span>
              </button>
              <button
                aria-label={tr("Chapter options") + " · " + c.title}
                aria-expanded={menu === i}
                onClick={() => open(menu === i ? undefined : i)}
              >
                <Ellipsis size={20} />
              </button>
            </div>
            {menu === i && (
              <div className="chapterActions">
                <button onClick={() => save(c)}>
                  <Bookmark size={18} />
                  {tr("Save moment")}
                </button>
                <button
                  onClick={() => {
                    close();
                    share(c.time);
                  }}
                >
                  <Share2 size={18} />
                  {tr("Share")}
                </button>
                {!live && span > 0 && (
                  <button
                    onClick={() => {
                      repeat(c.time, end(i));
                      close();
                    }}
                  >
                    <Repeat size={18} />
                    {tr("Repeat chapter")}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
