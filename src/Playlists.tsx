import { tr } from "./locale";
import { usePending } from "./pending";
import { reportError } from "./diagnostics";
import { accepted } from "./browser";
import { useState, useContext } from "react";
import { ArrowUp, ArrowDown, Plus, ListVideo, Trash2 } from "lucide-react";
import { playlistEntries, type Page, type Video } from "./browser";
import { Context, Sheet } from "./library";
import { cache, saveFeeds } from "./navigation";

export function NewPlaylist({
  video,
  queue,
  done,
}: {
  video?: Video;
  queue?: Video[];
  done: (id: string, title: string) => void;
}) {
  const { user, notify } = useContext(Context);
  const [creating, create] = useState(false);
  const { value: busy, start } = usePending(user, "createPlaylist");
  const [error, fail] = useState(false);
  return creating ? (
    <form
      className="listForm"
      onSubmit={async (e) => {
        e.preventDefault();
        const title = String(
          new FormData(e.currentTarget).get("title") || "",
        ).trim();
        if (!title || busy) return;
        const release = start(true);
        if (!release) return;
        fail(false);
        try {
          const r = await user.actions.execute("/playlist/create", {
            title,
            privacyStatus: "PRIVATE",
            ...(queue
              ? { videoIds: queue.map((v) => v.id) }
              : video
                ? { videoIds: [video.id] }
                : {}),
          });
          const id = r.data?.playlistId;
          if (!id || !accepted(r) || !/^PL[-\w]+$/.test(id)) throw Error();
          cache.delete("Playlists/");
          saveFeeds();
          notify(tr("Private playlist created"));
          create(false);
          done(id, title);
        } catch {
          reportError("playlist_write");
          fail(true);
        } finally {
          release();
        }
      }}
    >
      <input
        required
        autoFocus
        maxLength={150}
        name="title"
        placeholder={tr("Playlist name")}
        aria-label={tr("Playlist name")}
      />
      <small>
        {tr("Private on YouTube")}
        {queue
          ? " · " + queue.length + " queued · Videos only, without start times"
          : video
            ? tr(" · Adds this video")
            : ""}
      </small>
      {error && (
        <p role="alert">
          {tr("Couldn’t confirm creation. Check YouTube before retrying.")}
        </p>
      )}
      <div>
        <button type="button" disabled={busy} onClick={() => create(false)}>
          {tr("Cancel")}
        </button>
        <button disabled={busy}>{tr("Create playlist")}</button>
      </div>
    </form>
  ) : (
    <button
      className="listAction"
      onClick={() => {
        fail(false);
        create(true);
      }}
    >
      <Plus />
      {queue ? tr("Save queue as playlist") : tr("New playlist")}
    </button>
  );
}

export function EditPlaylist({
  page,
  id,
  title,
  update,
  rename,
  deleted,
}: {
  page: Page;
  id: string;
  title: string;
  update: (p: Page) => void;
  rename: (t: string) => void;
  deleted: () => void;
}) {
  const { user, notify } = useContext(Context);
  const [editing, edit] = useState(false),
    [error, fail] = useState(false);
  const { value: busy, start } = usePending(user, "editPlaylist:" + id);
  if (!page.editable) return null;
  async function change(
    action: Record<string, string> | null,
    done: () => void,
    rollback?: () => void,
  ) {
    if (busy) return;
    const release = start(true);
    if (!release) return;
    fail(false);
    try {
      const r = action
        ? await user.actions.execute("/browse/edit_playlist", {
            playlistId: id,
            actions: [action],
          })
        : await user.actions.execute("/playlist/delete", { playlistId: id });
      if (
        !accepted(r) ||
        (r.data.status !== "STATUS_SUCCEEDED" &&
          (action || !r.data.actions?.length))
      )
        throw Error();
      cache.delete("Playlists/");
      done();
      saveFeeds();
    } catch {
      rollback?.();
      reportError("playlist_write");
      fail(true);
    } finally {
      release();
    }
  }
  // Swap adjacent entries by moving the earlier one after its successor.
  function move(i: number) {
    const items = [...page.items];
    const setVideoId = playlistEntries.get(items[i]);
    const movedSetVideoIdPredecessor = playlistEntries.get(items[i + 1]);
    if (!setVideoId || !movedSetVideoIdPredecessor) return;
    if (busy) return;
    [items[i], items[i + 1]] = [items[i + 1], items[i]];
    const next = { ...page, items };
    update(next);
    void change(
      {
        action: "ACTION_MOVE_VIDEO_AFTER",
        setVideoId,
        movedSetVideoIdPredecessor,
      },
      () => {
        cache.set("Playlist/" + id, next);
      },
      () => update(page),
    );
  }
  return (
    <>
      <button
        className="listAction"
        onClick={() => {
          fail(false);
          edit(true);
        }}
      >
        <ListVideo />
        {tr("Edit playlist")}
      </button>
      {editing && (
        <Sheet
          title={tr("Edit playlist")}
          close={() => {
            if (!busy) edit(false);
          }}
        >
          <div className="list">
            <form
              className="listForm"
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(
                  new FormData(e.currentTarget).get("name") || "",
                ).trim();
                if (name && name !== title)
                  void change(
                    { action: "ACTION_SET_PLAYLIST_NAME", playlistName: name },
                    () => {
                      rename(name);
                      notify(tr("Playlist renamed"));
                    },
                  );
              }}
            >
              <input
                aria-label={tr("Playlist name")}
                name="name"
                defaultValue={title}
                required
                maxLength={150}
              />
              <button disabled={busy}>{tr("Rename playlist")}</button>
            </form>
            {error && (
              <p role="alert">
                {tr(
                  "Couldn’t confirm this change. Check YouTube before retrying.",
                )}
              </p>
            )}
            {page.canReorder !== false && page.items.length > 1 && (
              <h2>{tr("Video order")}</h2>
            )}
            {page.canReorder !== false &&
              page.items.length > 1 &&
              page.items.map((v, i) => (
                <div className="moveItem" key={v.id}>
                  <span>{v.title}</span>
                  <button
                    aria-label={"Move up " + v.title}
                    disabled={
                      busy ||
                      !i ||
                      !playlistEntries.has(v) ||
                      !playlistEntries.has(page.items[i - 1])
                    }
                    onClick={() => move(i - 1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label={"Move down " + v.title}
                    disabled={
                      busy ||
                      i + 1 === page.items.length ||
                      !playlistEntries.has(v) ||
                      !playlistEntries.has(page.items[i + 1])
                    }
                    onClick={() => move(i)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              ))}
            {page.items.some((v) => !playlistEntries.has(v)) && (
              <small>
                {tr("YouTube didn’t provide reorder controls for some items.")}
              </small>
            )}
            {page.canDelete && (
              <button
                className="danger"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      "Permanently delete “" + title + "” from YouTube?",
                    )
                  )
                    void change(null, () => {
                      cache.delete("Playlist/" + id);
                      notify(tr("Playlist deleted"));
                      deleted();
                    });
                }}
              >
                <Trash2 />
                {tr("Delete playlist")}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
