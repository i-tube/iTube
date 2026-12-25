import { tr } from "./locale";
import { useContext, useRef, useState, useEffect } from "react";
import { Play, Shuffle, Grid2x2 } from "lucide-react";
import { Context, Avatar } from "./library";
import { browse, type Page, type Video } from "./browser";
import { cachedLogo } from "./logos";

export const sourceId = (v: Video) => v.channel || v.by;
export function Channels({
  items,
  selection,
  select,
}: {
  items: Video[];
  selection: string;
  select: (id: string) => void;
}) {
  const channels = new Map<string, Video>();
  for (const v of items) {
    const id = sourceId(v);
    if (id && v.by && (!channels.has(id) || v.live)) channels.set(id, v);
  }
  if (!channels.size) return null;
  return (
    <section
      className="sourceStrip"
      aria-label={tr("Channels in subscriptions")}
    >
      <button aria-pressed={!selection} onClick={() => select("")}>
        <span className="allSources">
          <Grid2x2 />
        </span>
        {tr("All")}
      </button>
      {[...channels].map(([id, v]) => (
        <button
          key={id}
          aria-pressed={selection === id}
          onClick={() => select(selection === id ? "" : id)}
        >
          <div className="sourceFace">
            <Avatar name={v.by} url={v.avatar || cachedLogo(v)} />
            {v.live && <b>{tr("LIVE")}</b>}
          </div>
          <span>{v.by}</span>
        </button>
      ))}
    </section>
  );
}

export function shuffled(items: Video[]) {
  const next = items.slice();
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}
export function PlaylistPlay({
  tab,
  id,
  page,
  start,
  loading,
}: {
  tab: string;
  id: string;
  page: Page;
  start: (items: Video[]) => void;
  loading: boolean;
}) {
  const { user, notify } = useContext(Context);
  const job = useRef(0);
  const [busy, wait] = useState(false);
  useEffect(
    () => () => {
      job.current++;
    },
    [],
  );
  async function begin(random: boolean) {
    if (busy || loading) return;
    const seq = ++job.current;
    wait(true);
    const all = new Map(page.items.map((v) => [v.id, v]));
    const tokens = new Set<string>();
    let token = page.token;
    try {
      while (token) {
        if (document.hidden || tokens.has(token) || tokens.size >= 50)
          throw Error();
        tokens.add(token);
        const next = await browse(user, tab, id, token, "All", page.client);
        if (job.current !== seq) return;
        for (const v of next.items) if (!all.has(v.id)) all.set(v.id, v);
        token = next.token;
      }
      if (job.current !== seq || document.hidden) return;
      // Playlist entries follow the queue even when an upload is also a Short.
      const items = [...all.values()].map((v) =>
        v.short ? { ...v, short: false } : v,
      );
      start(random ? shuffled(items) : items);
    } catch {
      if (job.current === seq)
        notify(tr("Couldn’t load the full playlist. Queue unchanged."));
    } finally {
      if (job.current === seq) wait(false);
    }
  }
  return (
    <div className="libraryTools playGroup">
      {busy ? (
        <button
          onClick={() => {
            job.current++;
            wait(false);
          }}
        >
          {tr("Cancel loading playlist")}
        </button>
      ) : (
        <>
          <button disabled={loading} onClick={() => void begin(false)}>
            <Play size={18} fill="currentColor" />
            {tr(" Play all")}
          </button>
          <button disabled={loading} onClick={() => void begin(true)}>
            <Shuffle size={18} />
            {tr(" Shuffle")}
          </button>
        </>
      )}
    </div>
  );
}
