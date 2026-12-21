import { Skeletons } from "./Skeletons";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { browse, type Video } from "./browser";
import { Card, Context, progress } from "./library";

export function Recommendations({
  item,
  related,
}: {
  item: Video;
  related: Video[];
}) {
  const { user } = useContext(Context);
  const bar = useRef<HTMLDivElement>(null);
  const [selected, select] = useState("all");
  const [results, setResults] = useState<Record<string, Video[]>>({});
  const [error, fail] = useState(false);
  const seq = useRef(0);
  useLayoutEffect(() => {
    const row = bar.current!;
    const player = row.closest(".watch")!.querySelector<HTMLElement>(".dock")!;
    const measure = () => {
      row.style.top = player.getBoundingClientRect().height + "px";
    };
    const observer = new ResizeObserver(measure);
    observer.observe(player);
    measure();
    return () => {
      observer.disconnect();
      seq.current++;
    };
  }, []);
  const channel = /^UC[\w-]{22}$/.test(item.channel);
  const creator = related.filter(
    (v) =>
      (channel && v.channel === item.channel) ||
      (!!item.by && v.by === item.by),
  );
  const others = related.filter((v) => !creator.includes(v));
  const unwatched = related.filter((v) => progress(v) === 0);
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
    ...(unwatched.length && unwatched.length < related.length
      ? [{ key: "new", title: "Unwatched", items: unwatched }]
      : []),
  ];
  const chosen = filters.find((f) => f.key === selected) ?? filters[0];
  const remote =
    chosen.key === "home" ||
    (chosen.key === "creator" && channel && !creator.length);
  const items = remote ? results[chosen.key] : chosen.items;
  async function choose(filter: typeof chosen) {
    const el = bar.current!;
    const top = parseFloat(el.style.top);
    const origin = el.parentElement!.getBoundingClientRect().top;
    if (origin < top) window.scrollBy(0, origin - top);
    const request = ++seq.current;
    select(filter.key);
    fail(false);
    if (filter.items.length || results[filter.key]) return;
    try {
      const page = await browse(
        user,
        filter.key === "home" ? "Home" : "Channel",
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
    <section className="recommendations">
      <div
        className="watchFilters"
        ref={bar}
        role="group"
        aria-label="Video categories"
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
      <div className="grid suggestionsGrid">
        {error ? (
          <button className="more" onClick={() => void choose(chosen)}>
            Retry recommendations
          </button>
        ) : !items ? (
          <Skeletons count={2} />
        ) : items.length ? (
          items.map((c) => <Card compact key={c.id} video={c} />)
        ) : (
          <p>No other videos available.</p>
        )}
      </div>
    </section>
  );
}
