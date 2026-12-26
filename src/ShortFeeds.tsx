import { useContext, useEffect, useState } from "react";
import { Context, read } from "./library";
import { browse, type Client, type Video } from "./browser";
import { isGuest } from "./guest";
import { tr } from "./locale";
import { Shorts, sequence } from "./Shorts";
import { cache } from "./navigation";

async function followed(user: Client, active: () => boolean) {
  const picks: Video[] = [];
  if (!isGuest(user)) {
    let page =
      cache.get("Subscriptions/") || (await browse(user, "Subscriptions", ""));
    for (let i = 0; i < 4; i++) {
      picks.push(...page.items.filter((v) => v.short));
      if (!active() || !page.token || picks.length >= 16 || i === 3) break;
      page = await browse(user, "Subscriptions", "", page.token);
    }
  } else {
    const channels = read<{ id: string }[]>("following", []).filter((c) =>
      /^UC[-\w]{22}$/.test(c.id),
    );
    const ids = new Set(channels.map((c) => c.id));
    picks.push(
      ...(cache.get("Home/")?.items || []).filter(
        (v) => v.short && ids.has(v.channel),
      ),
    );
    for (const { id } of channels.slice(0, 6)) {
      if (!active() || picks.length >= 16) break;
      const channel =
        cache.get("Channel/" + id) ||
        (await browse(user, "Channel", id).catch(() => undefined));
      if (!channel || !active()) continue;
      const key = channel.channelInfo?.params.Shorts;
      const page = key
        ? await browse(user, "Channel", id, undefined, key).catch(() => channel)
        : channel;
      picks.push(
        ...page.items
          .filter(
            (v) =>
              (v.short || page !== channel) && (!v.channel || v.channel === id),
          )
          .map((v) => ({
            ...v,
            channel: id,
            short: true,
            by: v.by || channel.channelInfo?.name || "",
          })),
      );
    }
  }
  return [...new Map(picks.map((v) => [v.id, v])).values()];
}
export function ShortFeeds({
  mode,
  set,
  visible,
}: {
  mode: string;
  set: (s: string) => void;
  visible: boolean;
}) {
  const { user } = useContext(Context);
  const [items, update] = useState<Video[]>(),
    [failed, error] = useState(false),
    [revision, retry] = useState(0);
  useEffect(() => {
    if (!visible || mode === "Home" || items) return;
    let alive = true;
    error(false);
    void (
      mode === "Following"
        ? followed(user, () => alive && !document.hidden)
        : sequence(user, undefined, 10).then((p) => p.items)
    )
      .then((rows) => {
        if (alive) update(rows);
      })
      .catch(() => {
        if (alive) error(true);
      });
    return () => {
      alive = false;
    };
  }, [mode, user, visible, revision, items]);
  return (
    <section className="shortFeeds">
      <div className="personalChips">
        {["Home", "Following", "Discover"].map((name) => (
          <button
            key={name}
            onClick={() => {
              if (name !== mode) {
                update(undefined);
                set(name);
              }
            }}
            aria-pressed={mode === name}
          >
            {tr(name)}
          </button>
        ))}
      </div>
      {mode !== "Home" &&
        (failed ? (
          <button onClick={() => retry(revision + 1)}>{tr("Retry")}</button>
        ) : !items ? (
          <span className="activity" role="status" aria-label={tr("Loading")} />
        ) : items.length ? (
          <Shorts
            visible={visible}
            expanded
            home={{ items, token: "", following: mode === "Following" }}
            embedded={items}
          />
        ) : (
          <p>{tr("No Shorts found in recent uploads.")}</p>
        ))}
    </section>
  );
}
