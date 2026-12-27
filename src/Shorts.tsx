import { tr } from "./locale";
import { rankClips } from "./discovery";
import { read } from "./library";
import { isGuest } from "./guest";
import { anticipate } from "./lookahead";
import { canLoadAhead, prepareSelection } from "./playback";
import { fromCard } from "./motion";
import { Skeletons } from "./Skeletons";
import { cachedLogo, loadLogo, shortTitles, warmLogo } from "./logos";
import { useContext, useEffect, useState, useRef } from "react";
import { Context, Thumbnail } from "./library";
import type { Client, Page, Video } from "./browser";

// The TV sequence normally starts with one Short and a continuation.
export async function sequence(
  user: Client,
  previous?: Page,
  minimum = 2,
): Promise<Page> {
  const items = new Map(previous?.items.map((v) => [v.id, v]));
  let token = previous?.token;
  for (let i = 0; i < 2; i++) {
    const result = await user.actions
      .execute("/reel/reel_watch_sequence", {
        client: "TV",
        // YouTube.js ReelSequence with no seed ID, params.number 5 and feature2 25.
        ...(token ? { continuation: token } : { sequenceParams: "KgIYBVAZ" }),
      })
      .catch((e) => {
        if (items.size && !previous) return null;
        throw e;
      });
    if (!result) break;
    const { data } = result;
    if (
      (!isGuest(user) && !user.session.logged_in) ||
      data.error ||
      !Array.isArray(data.entries)
    )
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
    if (!token || items.size >= minimum || previous || document.hidden) break;
  }
  return { items: [...items.values()], token: token || "" };
}

function Clip({ v, index, queue }: { v: Video; index: number; queue: Page }) {
  const { play, menu } = useContext(Context);
  const ref = useRef<HTMLDivElement>(null);
  const [title, set] = useState(shortTitles.get(v.id));
  useEffect(() => {
    let active = true,
      visible = false,
      pending = false;
    const stop = anticipate(ref.current!, (near) => {
      visible = near;
      if (!near || pending || document.hidden) return;
      const needsTitle = v.title === "Short" && !title;
      const known = cachedLogo(v);
      if (known && canLoadAhead()) warmLogo(known);
      if (!needsTitle && (known || !canLoadAhead())) return;
      pending = true;
      void loadLogo(
        v,
        () => active && visible && (needsTitle || canLoadAhead()),
      ).then((logo) => {
        pending = false;
        if (!active) return;
        if (needsTitle) set(shortTitles.get(v.id));
        if (logo && visible && canLoadAhead()) warmLogo(logo);
      });
    });
    return () => {
      active = false;
      stop();
    };
  }, [v, title]);
  const clip = v.title === "Short" && title ? { ...v, title } : v;
  return (
    <div ref={ref} className="clip">
      <button
        className="clipOpen"
        data-short-id={v.id}
        onPointerUp={(e) => {
          if (e.isPrimary && e.button === 0) prepareSelection(v.id);
        }}
        aria-label={
          clip.title === "Short" ? "Play Short " + (index + 1) : clip.title
        }
        onClick={(e) => {
          fromCard(
            v.id,
            e.currentTarget.querySelector("img") || e.currentTarget,
          );
          play(clip, queue);
        }}
      >
        <Thumbnail id={v.id} short />
        {clip.title !== "Short" && <strong>{clip.title}</strong>}
        <small>{clip.by || "Play Short"}</small>
      </button>
      <button
        aria-label={tr("Short options")}
        className="clipMenu"
        onClick={() => menu(clip)}
      >
        •••
      </button>
    </div>
  );
}

export function Shorts({
  home,
  embedded,
  expanded,
  visible,
}: {
  home: Page;
  embedded: Video[];
  expanded: boolean;
  visible: boolean;
}) {
  const { user } = useContext(Context);
  const [page, set] = useState<Page | undefined>(home.shelf);
  const [all, reveal] = useState(false);
  const [more, load] = useState(false);
  const [error, fail] = useState(false);
  const fallback = !embedded.length;
  useEffect(() => {
    if (!visible || !fallback || error || (page && !more)) return;
    let active = true;
    sequence(user, page)
      .then((next) => {
        if (active) {
          home.shelf = next;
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
  }, [user, visible, fallback, page, more, error, home]);
  const [seen] = useState(() => read<string[]>("recentShorts", []));
  const clips = rankClips(fallback ? page?.items || [] : embedded, seen, true);
  if (!clips.length && !expanded) return null;
  return (
    <section className="shortShelf" aria-label={tr("Shorts")}>
      {!expanded && <h2>{tr("Shorts")}</h2>}
      <div className={expanded ? "shortGrid" : "shortRow"}>
        {(expanded || all ? clips : clips.slice(0, 4)).map((v, i) => (
          <Clip
            key={v.id}
            v={v}
            index={i}
            queue={{
              following: home.following,
              items: clips,
              token: fallback ? page?.token || "" : "",
            }}
          />
        ))}
      </div>
      {!expanded && clips.length > 4 && (
        <button className="moreClips" onClick={() => reveal(!all)}>
          {all ? tr("Show less") : "Show all " + clips.length + " Shorts"}
        </button>
      )}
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
            {error ? (
              tr("Retry Shorts")
            ) : more ? (
              <span
                role="status"
                aria-label={tr("Loading")}
                className="activity"
              />
            ) : (
              tr("More Shorts")
            )}
          </button>
        ) : (
          !clips.length &&
          (page ? (
            <p role="status">{tr("No Shorts available.")}</p>
          ) : (
            <div className="shortGrid">
              <Skeletons shorts count={4} />
            </div>
          ))
        ))}
    </section>
  );
}
