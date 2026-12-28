import { tr } from "./locale";
import { limits, orders, states, suggestions } from "./recommendationTools";
import { SlidersHorizontal, X } from "lucide-react";
import { useVideoDrawer } from "./videoDrawer";
import { Skeletons } from "./Skeletons";
import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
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
  const { user, saved, batch } = useContext(Context);
  const [tools, expand] = useState(false);
  const [limit, time] = useState(0);
  const [state, status] = useState(0);
  const [order, sort] = useState(0);
  const [savedOnly, bookmark] = useState(false);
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
  const recent = related.filter((v) =>
    /\b(?:today|yesterday|just now|seconds?|minutes?|hours?|heute|gestern|sekunden?|minuten?|stunden?)\b|\b(?:[1-7]|one) (?:days?|tage[n]?)\b/i.test(
      v.stats,
    ),
  );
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
    ...(recent.length
      ? [{ key: "recent", title: "Recently uploaded", items: recent }]
      : []),
    ...(landscape || selected === "history"
      ? [{ key: "history", title: "Watched", items: [] }]
      : []),
    ...(unwatched.length && unwatched.length < related.length
      ? [{ key: "new", title: "Unwatched", items: unwatched }]
      : []),
  ];
  const chosen = filters.find((f) => f.key === selected) ?? filters[0];
  const remote =
    chosen.key === "home" ||
    chosen.key === "history" ||
    (chosen.key === "creator" && channel && !creator.length);
  const items = remote ? results[chosen.key] : chosen.items;
  const visible = useMemo(
    () =>
      suggestions(
        items || [],
        item.id,
        saved,
        term,
        limit,
        state,
        order,
        savedOnly,
      ),
    [items, item.id, saved, term, limit, state, order, savedOnly],
  );
  const queue = visible.filter((v) => !v.upcoming && !v.live && !v.short);
  const active = !!(term.trim() || limit || state || order || savedOnly);
  function reset() {
    search("");
    time(0);
    status(0);
    sort(0);
    bookmark(false);
  }
  function picker(
    label: string,
    options: string[],
    value: number,
    update: (value: number) => void,
  ) {
    return (
      <select
        aria-label={tr(label)}
        value={value}
        onChange={(e) => update(Number(e.target.value))}
      >
        {options.map((name, i) => (
          <option value={i} key={name}>
            {tr(name)}
          </option>
        ))}
      </select>
    );
  }
  useLayoutEffect(() => {
    if (bar.current) bar.current.scrollLeft = 0;
  }, [tools, landscape]);
  useLayoutEffect(() => {
    if (rail.current) rail.current.scrollLeft = 0;
  }, [term, limit, state, order, savedOnly]);
  function align() {
    const el = bar.current!;
    const top = parseFloat(el.style.top);
    const origin = el.parentElement!.getBoundingClientRect().top;
    if (rail.current) rail.current.scrollLeft = 0;
    if (!landscape && origin < top) window.scrollBy(0, origin - top);
  }
  async function choose(filter: typeof chosen) {
    align();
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
        <button
          type="button"
          aria-label={tr("Refine suggestions")}
          aria-expanded={tools}
          aria-pressed={tools || active}
          onClick={() => {
            align();
            expand(!tools);
          }}
        >
          <SlidersHorizontal size={17} />
          {active && !tools && " · " + visible.length}
        </button>
        {tools ? (
          <>
            {!landscape && (
              <input
                type="search"
                aria-label={tr("Filter more videos")}
                placeholder={tr("Title or channel")}
                value={term}
                onChange={(e) => search(e.target.value)}
              />
            )}
            <span role="status">{visible.length}</span>
            <button onClick={reset}>{tr("Reset filters")}</button>
            {picker("Remaining watch time", limits, limit, time)}
            {picker("Viewing progress", states, state, status)}
            <button
              aria-pressed={savedOnly}
              onClick={() => bookmark(!savedOnly)}
            >
              {tr("Saved only")}
            </button>
            {picker("Suggestion order", orders, order, sort)}
            <button
              disabled={!queue.length || error}
              onClick={() => batch("append", queue)}
            >
              {tr("Queue matches")} · {queue.length}
            </button>
          </>
        ) : (
          filters.map((f) => (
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
              {tr(f.title)}
            </button>
          ))
        )}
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
          !visible.length ? (
            <p>
              {tr("No matching videos")}{" "}
              <button className="more" onClick={reset}>
                {tr("Reset")}
              </button>
            </p>
          ) : (
            visible.map((c) => <Card compact key={c.id} video={c} />)
          )
        ) : (
          <p>{tr("No other videos available.")}</p>
        )}
      </div>
    </section>
  );
}
