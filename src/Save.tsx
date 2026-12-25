import { tr } from "./locale";
import { usePending } from "./pending";
import { reportError } from "./diagnostics";
import { accepted } from "./browser";
import { NewPlaylist } from "./Playlists";
import { useContext, useState, useEffect } from "react";
import { Bookmark, Check, ListVideo } from "lucide-react";
import { Context, Sheet } from "./library";
import { cache, saveFeeds } from "./navigation";
import { playlistOptions, type Video } from "./browser";

export function Save({
  item,
  local,
  close,
}: {
  item: Video;
  local: () => void;
  close: () => void;
}) {
  const { user, saved, notify } = useContext(Context);
  const [lists, set] = useState<Awaited<ReturnType<typeof playlistOptions>>>();
  const [attempt, retry] = useState(0);
  const { value: busy, start } = usePending(user, "playlist:" + item.id);
  const [target, select] = useState("");
  const [error, fail] = useState("");
  useEffect(() => {
    let active = true;
    fail("");
    playlistOptions(user, item.id)
      .then((result) => {
        if (active) set(result);
      })
      .catch(() => {
        if (active) fail(tr("Couldn’t load your playlists."));
      });
    return () => {
      active = false;
    };
  }, [user, item.id, attempt]);
  async function change(id: string, title: string, remove: boolean) {
    const done = start(true);
    if (!done) return;
    select(id);
    fail("");
    try {
      const result = await user.actions.execute("/browse/edit_playlist", {
        playlistId: id,
        actions: [
          remove
            ? {
                action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID",
                removedVideoId: item.id,
              }
            : { action: "ACTION_ADD_VIDEO", addedVideoId: item.id },
        ],
      });
      if (!accepted(result) || result.data.status !== "STATUS_SUCCEEDED")
        throw Error();
      cache.delete(id === "WL" ? "Watch later/" : "Playlist/" + id);
      saveFeeds();
      notify((remove ? "Removed from " : "Added to ") + title);
      close();
    } catch {
      reportError("playlist_write");
      fail(tr("Couldn’t confirm the change. Check YouTube before retrying."));
    } finally {
      select("");
      done();
    }
  }
  return (
    <Sheet title={tr("Save to")} close={close}>
      <div className="list saveLists">
        <NewPlaylist video={item} done={close} />
        <h2>{tr("YouTube")}</h2>
        {lists?.map(({ id, title, selected: original }) => {
          const selected = target === id ? !original : original;
          return (
            <button
              key={id}
              disabled={busy}
              aria-pressed={selected}
              aria-label={(selected ? "Remove from " : "Add to ") + title}
              onClick={() => change(id, title, selected)}
            >
              {selected ? <Check /> : <ListVideo />}
              {title}
            </button>
          );
        })}
        {!lists && !error && <p role="status">{tr("Loading playlists…")}</p>}
        {error && <p role="alert">{tr(error)}</p>}
        {error && !lists && (
          <button onClick={() => retry((n) => n + 1)}>
            {tr("Retry playlists")}
          </button>
        )}
        <h2>{tr("This device")}</h2>
        <button
          disabled={busy}
          onClick={() => {
            local();
            close();
          }}
        >
          <Bookmark />
          {saved.some((v) => v.id === item.id)
            ? tr("Remove from this device")
            : tr("Save on this device")}
        </button>
      </div>
    </Sheet>
  );
}
