import { tr } from "./locale";
import { Reading } from "./Reading";
import { useState } from "react";
import { snapshot } from "./session";
import { Thumbnail } from "./thumbnails";
export function Offline({ loading }: { loading: boolean }) {
  const feeds = snapshot("feeds");
  const [selected, select] = useState(() => {
    const route = snapshot("visits").at(-1)?.route;
    if (!route || !loading) return 0;
    const key = route.selection
      ? JSON.stringify([route.tab, route.arg, route.selection])
      : route.tab + "/" + route.arg;
    return Math.max(
      0,
      feeds.findIndex((p) => p.key === key),
    );
  });
  const current = feeds[selected];
  const videos = current?.items?.length ? current.items : snapshot("home");
  const displayed = loading ? videos.slice(0, 8) : videos;
  const title = (i: number) =>
    feeds[i]?.channelInfo?.name || feeds[i]?.key.split("/")[0] || "Home";
  return (
    <main className="restoring" aria-busy={loading}>
      <div className="brand">
        <img src="/icon.svg" alt="" />
        {tr("iTube")}
        <small role="status">
          {loading ? tr("Connecting…") : tr("Offline · Saved pages")}
        </small>
      </div>
      {!loading && (
        <>
          <Reading offline />
          <div className="offlineTabs">
            {feeds.map((p, i) => (
              <button
                key={p.key}
                aria-pressed={i === selected}
                onClick={() => select(i)}
              >
                {title(i)}
              </button>
            ))}
          </div>
          <p className="offlineHint">
            {tr("Reconnect to play videos and refresh these pages.")}{" "}
            <button onClick={() => location.reload()}>{tr("Retry")}</button>
          </p>
        </>
      )}
      {current?.channelInfo && (
        <div className="caption">
          <strong>{current.channelInfo.name}</strong> ·{" "}
          {current.channelInfo.subscribers}
        </div>
      )}
      <div className="grid">
        {displayed.map((v, i) => (
          <article key={v.id}>
            <div className="thumb">
              <Thumbnail
                id={v.id}
                short={v.short}
                priority={loading && i < 2}
              />
              {v.duration && <b>{v.duration}</b>}
            </div>
            <div className="caption">
              <strong>{v.title}</strong>
              <small>{[v.by, v.stats].filter(Boolean).join(" · ")}</small>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
