import { useEffect, useMemo, useState } from "react";
import type { Video, Page } from "./browser";
import { read, store } from "./library";

export const lenses = ["For you", "Something new", "Long-form", "Quick watch"];
type History = {
  id: string;
  channel: string;
  seconds: number;
  vote: number;
  skip: boolean;
};
type Model = { events: History[]; seen: string[] };
const model = () => read<Model>("discoveryModel", { events: [], seen: [] });
const channel = (v: Video) => v.channel || v.by.trim().toLowerCase();
export const lengthOf = (v: Video) =>
  /^\d+(:\d+){1,2}$/.test(v.duration)
    ? v.duration.split(":").reduce((n, t) => n * 60 + Number(t), 0)
    : 0;
export function signal(
  v: Video,
  action: "watch" | "skip" | "like" | "dislike" | "clear" | "dismiss",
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
  if (action === "watch") {
    item.seconds += seconds;
    item.skip = false;
  } else if (action === "skip") item.skip = true;
  else item.vote = action === "like" ? 1 : action === "clear" ? 0 : -1;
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
    const value = x.vote * 4 + (x.skip ? -1.5 : Math.min(3, x.seconds / 90));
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
  function why(v: Video) {
    const weight = weights.get(channel(v));
    const reason =
      weight === undefined
        ? "Outside your recent creators."
        : weight > 0
          ? "You watched or liked this creator."
          : "Lower priority after skips or dismissals.";
    return reason + (seen.has(v.id) ? " Shown before." : "");
  }
  const rank = (items: Video[]) => {
    if (!enabled) return items;

    const candidates = items.filter(
      (v) =>
        !v.short &&
        !v.live &&
        !v.upcoming &&
        (lens === "Something new"
          ? !weights.has(channel(v)) && !seen.has(v.id)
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
    return candidates
      .map((v, i) => {
        const score = weights.get(channel(v));
        const affinity =
          score === undefined
            ? (balance - 50) / 8
            : Math.min(6, score) * (score > 0 ? (100 - balance) / 50 : 1);
        return {
          v,
          group: batch.get(v.id) ?? 0,
          value: affinity - (seen.has(v.id) ? 5 : 0) - i * 0.18,
        };
      })
      .sort((a, b) => a.group - b.group || b.value - a.value)
      .map((x) => x.v);
  };
  useEffect(() => {
    if (!enabled || !visible || !page) return;
    const seen = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.intersectionRatio >= 0.5) {
            const id = (e.target as HTMLElement).dataset.preview;
            if (id) seen.add(id);
          }
        if (seen.size && read("localRank", false)) {
          const latest = model();
          latest.seen = [...new Set([...seen, ...latest.seen])].slice(0, 400);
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
  }, [enabled, visible, page, lens, balance]);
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
      <label className="row">
        Local recommendations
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
        Unlock four extra Home feeds. Rank regular videos on this device using
        viewing time, quick exits, ratings and hidden videos. Turning this off
        stops learning.
      </small>
      {enabled && (
        <>
          <label className="discoveryScale">
            Discovery · {balance}%
            <input
              aria-label="Discovery"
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
              Familiar <b>New creators</b>
            </span>
          </label>
        </>
      )}
      <button
        onClick={() => {
          if (confirm("Clear learned recommendations for this profile?")) {
            store("discoveryModel", { events: [], seen: [] });
            change(false);
            store("localRank", false);
          }
        }}
      >
        Reset local recommendations
      </button>
    </section>
  );
}
