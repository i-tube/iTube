import { tr } from "./locale";
import { useContext, useEffect, useMemo, useState } from "react";
import type { Video, Page } from "./browser";
import { read, store, Context, progress } from "./library";

export const lenses = [
  "For you",
  "Rediscover",
  "Something new",
  "Long-form",
  "Quick watch",
];
type History = {
  id: string;
  channel: string;
  name?: string;
  topics?: string[];
  seconds: number;
  vote: number;
  skip: boolean;
  finished?: boolean;
  opened?: boolean;
};
type Model = {
  ignored?: Record<string, number>;
  events: History[];
  seen: string[];
};
const model = () => read<Model>("discoveryModel", { events: [], seen: [] });
const channel = (v: Video) => v.channel || v.by.trim().toLowerCase();
export const lengthOf = (v: Video) =>
  /^\d+(:\d+){1,2}$/.test(v.duration)
    ? v.duration.split(":").reduce((n, t) => n * 60 + Number(t), 0)
    : 0;
export function signal(
  v: Video,
  action:
    | "watch"
    | "skip"
    | "like"
    | "dislike"
    | "clear"
    | "dismiss"
    | "open"
    | "finish",
  seconds = 0,
) {
  if (v.short || v.live || !read("localRank", false)) return;
  const data = model();
  const item = data.events.find((x) => x.id === v.id) ?? {
    id: v.id,
    channel: channel(v),
    seconds: 0,
    vote: 0,
    skip: false,
  };
  if (action === "open") item.opened = true;
  else if (action === "finish") {
    item.finished = true;
    item.skip = false;
  } else if (action === "watch") {
    item.seconds += seconds;
    item.skip = false;
  } else if (action === "skip") item.skip = !item.finished;
  else item.vote = action === "like" ? 1 : action === "clear" ? 0 : -1;
  item.name = v.by;
  item.topics = topics(v);
  if (channel(v)) item.channel = channel(v);
  data.events = [item, ...data.events.filter((x) => x.id !== v.id)].slice(
    0,
    250,
  );
  store("discoveryModel", data);
}
export function useLearning(v: Video) {
  const [clock] = useState(() => ({ seconds: 0, sent: 0 }));
  useEffect(
    () => () => {
      if (clock.seconds >= 1 && clock.seconds < 8) signal(v, "skip");
      else if (clock.seconds > clock.sent)
        signal(v, "watch", clock.seconds - clock.sent);
    },
    [clock],
  );
  return (dt: number) => {
    clock.seconds += dt;
    if (clock.seconds - clock.sent >= 15) {
      signal(v, "watch", clock.seconds - clock.sent);
      clock.sent = clock.seconds;
    }
  };
}
function scores(data: Model) {
  const weights = new Map<string, number>();
  for (const [index, x] of data.events.entries()) {
    if (!x.channel) continue;
    const value =
      x.vote * 4 +
      (x.opened && !x.skip ? 0.3 : 0) +
      (x.finished && x.vote >= 0 ? 2 : 0) +
      (x.skip ? -1.5 : x.vote < 0 ? 0 : Math.min(3, x.seconds / 90));
    weights.set(
      x.channel,
      (weights.get(x.channel) || 0) + value * Math.pow(0.985, index),
    );
  }
  return weights;
}
export function useDiscovery(
  page: Page | undefined,
  visible: boolean,
  active: boolean,
  balance: number,
  lens: string,
  generation: number,
) {
  const enabled = active && lenses.includes(lens);
  // Pagination and returning from a video must not reshuffle earlier cards.
  const data = useMemo(
    () => (active ? model() : { events: [], seen: [] }),
    [active, generation],
  );
  const weights = useMemo(() => scores(data), [data]);
  const seen = useMemo(() => new Set(data.seen), [data]);
  const themes = useMemo(
    () => new Map(interests(data).filter(([, n]) => n >= 2)),
    [data],
  );
  const match = (v: Video) => topics(v).find((t) => themes.has(t));
  const finished = useMemo(
    () => new Set(data.events.filter((x) => x.finished).map((x) => x.id)),
    [data],
  );
  // Freeze local completion state for the current feed generation so a
  // playback tick cannot move the card beneath a minimised player.
  const positions = useMemo(() => new Map<string, number>(), [data]);
  const position = (v: Video) => {
    if (!positions.has(v.id)) positions.set(v.id, progress(v));
    return positions.get(v.id)!;
  };
  const completed = (v: Video) => finished.has(v.id) || position(v) >= 90;
  function why(v: Video) {
    const weight = weights.get(channel(v));
    const reason =
      weight === undefined
        ? "Outside your recent creators."
        : weight > 0
          ? "You watched or liked this creator."
          : "Lower priority after skips or dismissals.";
    const topic = match(v);
    return (
      tr(reason) +
      (topic ? tr(" Shared interest · ") + topic + "." : "") +
      (completed(v) ? tr(" Already finished.") : "") +
      (seen.has(v.id) ? tr(" Shown before.") : "")
    );
  }
  const counted = useMemo(() => new Set<string>(), [generation, active]);
  const opened = useMemo(
    () => new Set(data.events.filter((v) => v.opened).map((v) => v.id)),
    [data],
  );
  const rank = (items: Video[]) => {
    if (active && lens === "All" && read("smartAll", false)) {
      const threshold = read<number>("ignoreCount", 3);
      const filtered = items.filter(
        (v) =>
          v.short ||
          v.live ||
          !threshold ||
          v.progress ||
          opened.has(v.id) ||
          (data.ignored?.[v.id] || 0) < threshold,
      );
      return filtered.some((v) => !v.short && !v.live) ? filtered : items;
    }
    if (!enabled) return items;

    const ignored = read<number>("ignoreCount", 3),
      limit = read<number>("creatorLimit", 2);
    const watched = new Set(
      data.events
        .filter((x) => x.finished || x.vote > 0 || x.seconds >= 8)
        .map((x) => x.id),
    );
    const candidates = items.filter(
      (v) =>
        !v.short &&
        !v.live &&
        !v.upcoming &&
        (!ignored ||
          watched.has(v.id) ||
          (data.ignored?.[v.id] || 0) < ignored) &&
        (lens === "Rediscover"
          ? !weights.has(channel(v)) && !v.progress
          : lens === "Something new"
            ? !weights.has(channel(v)) &&
              !seen.has(v.id) &&
              !position(v) &&
              !opened.has(v.id)
            : lens === "Long-form"
              ? lengthOf(v) >= 1200
              : lens === "Quick watch"
                ? lengthOf(v) > 0 && lengthOf(v) <= 600
                : true),
    );
    const batch = new Map<string, number>();
    if (page?.recommendationBreaks) {
      let group = 0;
      const ends = page.recommendationBreaks;
      page.items.forEach((v, i) => {
        if (i === ends[group]) group++;
        batch.set(v.id, group);
      });
    }
    const sorted = candidates
      .map((v, i) => {
        const score = weights.get(channel(v));
        const affinity =
          score === undefined
            ? (balance - 50) / 8
            : Math.min(6, score) * (score > 0 ? (100 - balance) / 50 : 1);
        return {
          v,
          group: batch.get(v.id) ?? 0,
          value:
            affinity +
            (match(v) ? 1.8 : 0) -
            (completed(v) ? 12 : 0) -
            Math.min(6, (data.ignored?.[v.id] || 0) * 2) -
            (seen.has(v.id) ? 5 : 0) -
            i * 0.18,
        };
      })
      .sort((a, b) => a.group - b.group || b.value - a.value)
      .map((x) => x.v);
    if (!limit) return sorted;
    // Break adjacent runs of the same creator or recurring topic without
    // pulling later pages ahead of the current one or promoting finished items.
    const topicById = new Map(sorted.map((v) => [v.id, match(v)]));
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1],
        here = sorted[i];
      const repeats = (v: Video) =>
        (!!channel(prev) && channel(prev) === channel(v)) ||
        (!!topicById.get(prev.id) &&
          topicById.get(prev.id) === topicById.get(v.id));
      if (!repeats(here)) continue;
      const j = sorted
        .slice(i + 1, i + 5)
        .findIndex(
          (v) =>
            batch.get(v.id) === batch.get(here.id) &&
            !repeats(v) &&
            !completed(v) &&
            !seen.has(v.id),
        );
      if (j >= 0) sorted.splice(i, 0, ...sorted.splice(i + 1 + j, 1));
    }
    const result: Video[] = [];
    for (let i = 0; i < sorted.length; i++) {
      const creator = channel(sorted[i]);
      if (
        creator &&
        result.slice(-5).filter((c) => channel(c) === creator).length >= limit
      ) {
        const j = sorted
          .slice(i + 1, i + 9)
          .findIndex(
            (c) =>
              batch.get(c.id) === batch.get(sorted[i].id) &&
              (!completed(c) || completed(sorted[i])) &&
              result.slice(-5).filter((p) => channel(c) === channel(p)).length <
                limit,
          );
        if (j >= 0) {
          result.push(sorted.splice(i + 1 + j, 1)[0]);
          i--;
        } else result.push(sorted[i]);
      } else result.push(sorted[i]);
    }
    return result;
  };
  useEffect(() => {
    if (!active || !visible || !page) return;
    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (!document.hidden && e.intersectionRatio >= 0.5) {
            const id = (e.target as HTMLElement).dataset.preview;
            if (id && !counted.has(id)) {
              seen.add(id);
              counted.add(id);
            }
          }
        if (seen.size && read("localRank", false)) {
          const latest = model();
          latest.seen = [...new Set([...seen, ...latest.seen])].slice(0, 400);
          latest.ignored = Object.fromEntries(
            latest.seen.map((id) => [
              id,
              Math.min(10, (latest.ignored?.[id] || 0) + Number(seen.has(id))),
            ]),
          );
          store("discoveryModel", latest);
          seen.clear();
        }
      },
      { threshold: 0.5 },
    );
    document
      .querySelectorAll("main .grid [data-preview]")
      .forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [active, visible, page, lens, balance]);
  return { rank, why };
}
export function DiscoverySettings({
  enabled,
  change,
  balance,
  setBalance,
}: {
  enabled: boolean;
  change: (on: boolean) => void;
  balance: number;
  setBalance: (n: number) => void;
}) {
  return (
    <section>
      <label data-setting="local" className="row">
        {tr("Local recommendations")}
        <input
          role="switch"
          type="checkbox"
          checked={enabled}
          onChange={(e) => {
            store("localRank", e.target.checked);
            change(e.target.checked);
          }}
        />
      </label>
      <small>
        {tr(
          "Unlock five extra Home feeds. Rank regular videos on this device using visible cards, viewing time, completions, recurring topics, quick exits and ratings. Turning this off stops learning.",
        )}
      </small>
      <label data-setting="fresh" className="row">
        {tr("Look deeper on refresh")}
        <input
          type="checkbox"
          role="switch"
          defaultChecked={read("freshPull", false)}
          onChange={(e) => store("freshPull", e.target.checked)}
        />
      </label>
      <small>
        {tr(
          "On repeated Home results, check up to four more pages for fresh videos. Uses more data.",
        )}
      </small>
      {enabled && (
        <label className="row">
          {tr("Hide repeatedly ignored videos on All")}
          <input
            type="checkbox"
            role="switch"
            defaultChecked={read("smartAll", false)}
            onChange={(e) => store("smartAll", e.target.checked)}
          />
        </label>
      )}
      {enabled && (
        <>
          <Interests />
          <label className="discoveryScale">
            {tr("Discovery · ")}
            {balance}%
            <input
              aria-label={tr("Discovery")}
              type="range"
              min="0"
              max="100"
              step="5"
              value={balance}
              onChange={(e) => {
                store("discoveryBalance", +e.target.value);
                setBalance(+e.target.value);
              }}
            />
            <span>
              {tr("Familiar ")}
              <b>{tr("New creators")}</b>
            </span>
          </label>
        </>
      )}
      <button
        onClick={() => {
          if (confirm(tr("Clear learned recommendations for this profile?"))) {
            store("discoveryModel", { events: [], seen: [] });
            change(false);
            store("localRank", false);
          }
        }}
      >
        {tr("Reset local recommendations")}
      </button>
    </section>
  );
}
const common = new Set(
  "about after before that this these where video shorts youtube from your with what have into when their they could would should über oder eine einer sich sind wird nicht einem durch meine".split(
    " ",
  ),
);
export function topics(v: Video) {
  return [...new Set(v.title.toLowerCase().match(/[\p{L}]{4,}/gu))]
    .filter((t) => !common.has(t))
    .slice(0, 8);
}
function interests(data: Model) {
  const counts = new Map<string, number>();
  for (const e of data.events)
    if ((e.seconds >= 30 || e.vote > 0) && e.vote >= 0)
      for (const t of e.topics || []) counts.set(t, (counts.get(t) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]);
}
function Interests() {
  const [data, set] = useState(model);
  function reset(key: string, topic = false) {
    const next = model();
    next.events = topic
      ? next.events.map((e) => ({
          ...e,
          topics: e.topics?.filter((t) => t !== key),
        }))
      : next.events.filter((e) => e.channel !== key);
    store("discoveryModel", next);
    set(next);
  }
  return (
    <details className="lab">
      <summary>{tr("Learned interests & repetition")}</summary>
      <label>
        {tr("Creator target per six cards")}
        <select
          defaultValue={read("creatorLimit", 2)}
          onChange={(e) => store("creatorLimit", +e.target.value)}
        >
          {[0, 1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {n || tr("Unlimited")}
            </option>
          ))}
        </select>
      </label>
      <label>
        {tr("Hide ignored videos after")}
        <select
          defaultValue={read("ignoreCount", 3)}
          onChange={(e) => store("ignoreCount", +e.target.value)}
        >
          {[0, 2, 3, 5].map((n) => (
            <option key={n} value={n}>
              {n ? n + tr(" appearances") : tr("Never")}
            </option>
          ))}
        </select>
      </label>
      <p>
        {tr(
          "Changes apply on the next Home refresh. Reset individual topics or creators below.",
        )}
      </p>
      {interests(data).map(([t, n]) => (
        <button key={t} onClick={() => reset(t, true)}>
          {tr("Forget topic · ")}
          {t} ({n})
        </button>
      ))}
      {[...scores(data).keys()].map((c) => (
        <button key={c} onClick={() => reset(c)}>
          {tr("Forget creator · ")}
          {data.events.find((e) => e.channel === c)?.name || c}
        </button>
      ))}
    </details>
  );
}
export function Topics({ items }: { items: Video[] }) {
  const { play } = useContext(Context);
  const [interested] = useState(() => interests(model()));
  const shelves = new Map<string, Video[]>();
  for (const video of items)
    for (const word of topics(video)) {
      if (!shelves.has(word)) shelves.set(word, []);
      shelves.get(word)!.push(video);
    }
  const sets = interested
    .filter(([word]) => (shelves.get(word)?.length ?? 0) >= 2)
    .slice(0, 3)
    .map(([t]) => ({ t, items: shelves.get(t)! }));
  return (
    <>
      {sets.map(({ t, items }) => (
        <section className="topicShelf" key={t}>
          <h3>
            {tr("More about ")}
            {t}
          </h3>
          <div>
            {items.slice(0, 8).map((v) => (
              <button key={v.id} onClick={() => play(v)}>
                <img
                  alt=""
                  loading="lazy"
                  src={"https://i.ytimg.com/vi/" + v.id + "/mqdefault.jpg"}
                />
                {v.title}
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
