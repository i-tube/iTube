import { useState, useContext } from "react";
import { ArrowUp, ArrowDown, Plus, ListVideo, Trash2 } from "lucide-react";
import { playlistEntries, type Page, type Video } from "./browser";
import { Context, Sheet } from "./library";
import { cache, saveFeeds } from "./navigation";

export function NewPlaylist({
  video,
  done,
}: {
  video?: Video;
  done: (id: string, title: string) => void;
}) {
  const { user, notify } = useContext(Context);
  const [creating, create] = useState(false),
    [busy, wait] = useState(false);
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
        wait(true);
        fail(false);
        try {
          const r = await user.actions.execute("/playlist/create", {
            title,
            privacyStatus: "PRIVATE",
            ...(video ? { videoIds: [video.id] } : {}),
          });
          const id = r.data?.playlistId;
          if (!id || !r.success || r.data.error || !/^PL[-\w]+$/.test(id))
            throw Error();
          cache.delete("Playlists/");
          saveFeeds();
          notify("Private playlist created");
          create(false);
          done(id, title);
        } catch {
          fail(true);
        } finally {
          wait(false);
        }
      }}
    >
      <input
        required
        autoFocus
        maxLength={150}
        name="title"
        placeholder="Playlist name"
        aria-label="Playlist name"
      />
      <small>Private on YouTube{video ? " · Adds this video" : ""}</small>
      {error && (
        <p role="alert">
          Couldn’t confirm creation. Check YouTube before retrying.
        </p>
      )}
      <div>
        <button type="button" disabled={busy} onClick={() => create(false)}>
          Cancel
        </button>
        <button disabled={busy}>Create playlist</button>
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
      New playlist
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
    [busy, wait] = useState(false),
    [error, fail] = useState(false);
  if (!page.editable) return null;
  async function change(
    action: Record<string, string> | null,
    done: () => void,
  ) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const r = action
        ? await user.actions.execute("/browse/edit_playlist", {
            playlistId: id,
            actions: [action],
          })
        : await user.actions.execute("/playlist/delete", { playlistId: id });
      if (
        !r.success ||
        r.data.error ||
        r.data.alerts?.some((a: any) => a.alertRenderer?.type === "ERROR") ||
        (action
          ? r.data.status !== "STATUS_SUCCEEDED"
          : (!r.data.responseContext && r.data.status !== "STATUS_SUCCEEDED") ||
            (r.data.status && r.data.status !== "STATUS_SUCCEEDED"))
      )
        throw Error();
      cache.delete("Playlists/");
      done();
      saveFeeds();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  // Swap adjacent entries by moving the earlier one after its successor.
  function move(i: number) {
    const items = [...page.items];
    const setVideoId = playlistEntries.get(items[i]);
    const movedSetVideoIdPredecessor = playlistEntries.get(items[i + 1]);
    if (!setVideoId || !movedSetVideoIdPredecessor) return;
    void change(
      {
        action: "ACTION_MOVE_VIDEO_AFTER",
        setVideoId,
        movedSetVideoIdPredecessor,
      },
      () => {
        [items[i], items[i + 1]] = [items[i + 1], items[i]];
        const next = { ...page, items };
        cache.set("Playlist/" + id, next);
        update(next);
      },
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
        Edit playlist
      </button>
      {editing && (
        <Sheet
          title="Edit playlist"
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
                      notify("Playlist renamed");
                    },
                  );
              }}
            >
              <input
                aria-label="Playlist name"
                name="name"
                defaultValue={title}
                required
                maxLength={150}
              />
              <button disabled={busy}>Rename playlist</button>
            </form>
            {error && (
              <p role="alert">
                Couldn’t confirm this change. Check YouTube before retrying.
              </p>
            )}
            {page.canReorder !== false && page.items.length > 1 && (
              <h2>Video order</h2>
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
                YouTube didn’t provide reorder controls for some items.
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
                      notify("Playlist deleted");
                      deleted();
                    });
                }}
              >
                <Trash2 />
                Delete playlist
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
