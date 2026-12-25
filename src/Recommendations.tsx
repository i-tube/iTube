import { tr } from "./locale";
import { X } from "lucide-react";
import { useVideoDrawer } from "./videoDrawer";
import { Skeletons } from "./Skeletons";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { browse, type Video } from "./browser";
import { Card, Context, progress } from "./library";

export function Recommendations({
  item,
  related,
  landscape,
  open,
  close,
}: {
  item: Video;
  related: Video[];
  landscape: boolean;
  open: boolean;
  close: () => void;
}) {
  const { user } = useContext(Context);
  const matches = (v: Video) =>
    (v.title + " " + v.by).toLowerCase().includes(term.trim().toLowerCase());
  const panel = useRef<HTMLElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  useVideoDrawer(panel, landscape && open, close);
  const bar = useRef<HTMLDivElement>(null);
  const [term, search] = useState("");
  const [selected, select] = useState("all");
  const [results, setResults] = useState<Record<string, Video[]>>({});
  const [error, fail] = useState(false);
  const seq = useRef(0);
  useLayoutEffect(() => {
    const row = bar.current!;
    if (landscape) {
      row.style.removeProperty("top");
      return;
    }
    const player = row.closest(".watch")!.querySelector<HTMLElement>(".dock")!;
    const measure = () => {
      row.style.top = player.getBoundingClientRect().height + "px";
    };
    const observer = new ResizeObserver(measure);
    observer.observe(player);
    measure();
    return () => {
      observer.disconnect();
    };
  }, [landscape]);
  useLayoutEffect(
    () => () => {
      seq.current++;
    },
    [],
  );
  const channel = /^UC[\w-]{22}$/.test(item.channel);
  const creator = related.filter(
    (v) =>
      (channel && v.channel === item.channel) ||
      (!!item.by && v.by === item.by),
  );
  const others = related.filter((v) => !creator.includes(v));
  const unwatched = related.filter((v) => progress(v) === 0);
  const recent = landscape
    ? related.filter((v) =>
        /\b(?:today|yesterday|just now|seconds?|minutes?|hours?|heute|gestern|sekunden?|minuten?|stunden?)\b|\b(?:[1-7]|one) (?:days?|tage[n]?)\b/i.test(
          v.stats,
        ),
      )
    : [];
  const filters = [
    { key: "all", title: "All", items: related },
    ...(channel || creator.length
      ? [
          {
            key: "creator",
            title: item.by ? "From " + item.by : "From this channel",
            items: creator,
          },
        ]
      : []),
    ...(others.length && creator.length
      ? [{ key: "related", title: "Related", items: others }]
      : []),
    { key: "home", title: "Recommended for you", items: [] },
    ...(landscape
      ? [
          ...(recent.length
            ? [{ key: "recent", title: "Recently uploaded", items: recent }]
            : []),
          { key: "history", title: "Watched", items: [] },
        ]
      : []),
    ...(!landscape && unwatched.length && unwatched.length < related.length
      ? [{ key: "new", title: "Unwatched", items: unwatched }]
      : []),
  ];
  const chosen = filters.find((f) => f.key === selected) ?? filters[0];
  const remote =
    chosen.key === "home" ||
    chosen.key === "history" ||
    (chosen.key === "creator" && channel && !creator.length);
  const items = remote ? results[chosen.key] : chosen.items;
  async function choose(filter: typeof chosen) {
    const el = bar.current!;
    const top = parseFloat(el.style.top);
    const origin = el.parentElement!.getBoundingClientRect().top;
    if (rail.current) rail.current.scrollLeft = 0;
    if (!landscape && origin < top) window.scrollBy(0, origin - top);
    const request = ++seq.current;
    select(filter.key);
    fail(false);
    if (filter.items.length || results[filter.key]) return;
    try {
      const page = await browse(
        user,
        filter.key === "home"
          ? "Home"
          : filter.key === "history"
            ? "History"
            : "Channel",
        item.channel,
      );
      if (seq.current === request)
        setResults((old) => ({
          ...old,
          [filter.key]: page.items.filter((v) => v.id !== item.id),
        }));
    } catch {
      if (seq.current === request) fail(true);
    }
  }
  return (
    <section
      ref={panel}
      onDragStart={landscape ? (e) => e.preventDefault() : undefined}
      className={landscape ? "recommendations videoDrawer" : "recommendations"}
      inert={landscape && !open}
      data-open={(landscape && open) || undefined}
      aria-label={landscape ? tr("More videos") : undefined}
      role={landscape ? "dialog" : undefined}
    >
      {landscape && (
        <div className="drawerTitle">
          <span>{tr("More videos")}</span>
          <input
            type="search"
            aria-label={tr("Filter more videos")}
            placeholder={tr("Title or channel")}
            value={term}
            onChange={(e) => search(e.target.value)}
          />
          <button aria-label={tr("Close")} onClick={close}>
            <X size={21} />
          </button>
        </div>
      )}
      <div
        className="watchFilters"
        ref={bar}
        role="group"
        aria-label={tr("Video categories")}
      >
        {filters.map((f) => (
          <button
            key={f.key}
            aria-pressed={chosen.key === f.key}
            onClick={(e) => {
              const button = e.currentTarget;
              const bounds = button.getBoundingClientRect();
              const parent = bar.current!.getBoundingClientRect();
              if (bounds.right > parent.right || bounds.left < parent.left)
                bar.current!.scrollLeft += bounds.left - parent.left - 12;
              void choose(f);
            }}
          >
            {f.title}
          </button>
        ))}
      </div>
      <div
        ref={rail}
        className={
          landscape ? "suggestionsGrid relatedVideos" : "grid suggestionsGrid"
        }
      >
        {error ? (
          <button className="more" onClick={() => void choose(chosen)}>
            {tr("Retry recommendations")}
          </button>
        ) : !items ? (
          <Skeletons count={2} />
        ) : items.length ? (
          landscape && term.trim() && !items.some(matches) ? (
            <p>{tr("No matching videos")}</p>
          ) : (
            items
              .filter((v) => !landscape || matches(v))
              .map((c) => <Card compact key={c.id} video={c} />)
          )
        ) : (
          <p>{tr("No other videos available.")}</p>
        )}
      </div>
    </section>
  );
}
