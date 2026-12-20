import { useContext, useEffect, useState } from "react";
import { Context, Thumbnail } from "./library";
import type { Client, Page, Video } from "./browser";

// The TV sequence normally starts with one Short and a continuation.
async function sequence(user: Client, previous?: Page): Promise<Page> {
  const items = new Map(previous?.items.map((v) => [v.id, v]));
  let token = previous?.token;
  for (let i = 0; i < 2; i++) {
    const result = await user.actions
      .execute("/reel/reel_watch_sequence", {
        client: "TV",
        ...(token ? { continuation: token } : {}),
      })
      .catch((e) => {
        if (items.size && !previous) return null;
        throw e;
      });
    if (!result) break;
    const { data } = result;
    if (!user.session.logged_in || data.error || !Array.isArray(data.entries))
      throw Error();
    for (const entry of data.entries) {
      const reel = entry.command?.reelWatchEndpoint;
      const id = reel?.videoId;
      if (typeof id !== "string" || !/^[-\w]{11}$/.test(id) || items.has(id))
        continue;
      items.set(id, {
        id,
        short: true,
        title: "Short",
        by: "",
        channel: "",
        stats: "",
        duration: "",
        progress: 0,
      });
    }
    token =
      typeof data.continuation === "string" && data.continuation !== token
        ? data.continuation
        : "";
    if (!token || items.size > 1 || previous || document.hidden) break;
  }
  return { items: [...items.values()], token: token || "" };
}

export function Shorts({
  embedded,
  expanded,
  visible,
}: {
  embedded: Video[];
  expanded: boolean;
  visible: boolean;
}) {
  const { user, play } = useContext(Context);
  const [page, set] = useState<Page>();
  const [more, load] = useState(false);
  const [error, fail] = useState(false);
  const fallback = !embedded.length;
  useEffect(() => {
    if (!visible || !fallback || error || (page && !more)) return;
    let active = true;
    sequence(user, page)
      .then((next) => {
        if (active) {
          set(next);
          load(false);
        }
      })
      .catch(() => {
        if (active) {
          fail(true);
          load(false);
        }
      });
    return () => {
      active = false;
    };
  }, [user, visible, fallback, page, more, error]);
  const clips = fallback ? page?.items || [] : embedded;
  if (!clips.length && !expanded) return null;
  return (
    <section className="shortShelf" aria-label="Shorts">
      {!expanded && <h2>Shorts</h2>}
      <div className={expanded ? "shortGrid" : "shortRow"}>
        {clips.map((v, i) => (
          <button
            key={v.id}
            aria-label={v.title === "Short" ? "Play Short " + (i + 1) : v.title}
            onClick={() => play(v)}
          >
            <Thumbnail
              id={v.id}
              alternative={"https://i.ytimg.com/vi/" + v.id + "/frame0.jpg"}
            />
            {v.title !== "Short" && <strong>{v.title}</strong>}
          </button>
        ))}
      </div>
      {expanded &&
        fallback &&
        (error || page?.token ? (
          <button
            className="more"
            disabled={more}
            onClick={() => {
              fail(false);
              load(true);
            }}
          >
            {error ? "Retry Shorts" : more ? "Loading…" : "More Shorts"}
          </button>
        ) : (
          !clips.length && (
            <p role="status">
              {page ? "No Shorts available." : "Loading Shorts…"}
            </p>
          )
        ))}
    </section>
  );
}
