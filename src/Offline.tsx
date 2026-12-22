import { useState } from "react";
import { snapshot } from "./session";
import { Thumbnail } from "./thumbnails";
export function Offline({ loading }: { loading: boolean }) {
  const feeds = snapshot("feeds");
  const [selected, select] = useState(0);
  const current = feeds[selected];
  const videos = current?.items ?? snapshot("home");
  const title = (i: number) =>
    feeds[i]?.channelInfo?.name || feeds[i]?.key.split("/")[0] || "Home";
  return (
    <main className="restoring" aria-busy={loading}>
      <div className="brand">
        <img src="/icon.svg" alt="" />
        iTube
        <small role="status">
          {loading ? "Connecting…" : "Offline · Saved pages"}
        </small>
      </div>
      {!loading && (
        <>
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
            Reconnect to play videos and refresh these pages.{" "}
            <button onClick={() => location.reload()}>Retry</button>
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
        {videos.map((v) => (
          <article key={v.id}>
            <div className="thumb">
              <Thumbnail id={v.id} short={v.short} />
            </div>
            <div className="caption">
              <strong>{v.title}</strong>
              <small>{v.by}</small>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
