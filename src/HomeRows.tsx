import { useState, useLayoutEffect } from "react";
import { ListVideo, Radio, ChevronRight } from "lucide-react";
import type { HomeRow, Page, Video } from "./browser";
import { Card, Avatar, Thumbnail } from "./library";
import { Shorts } from "./Shorts";

export function mergeRows(rows: HomeRow[]) {
  const ids = new Set<string>();
  function fresh(id: string) {
    if (ids.has(id)) return false;
    ids.add(id);
    return true;
  }
  const out: HomeRow[] = [];
  for (const row of rows) {
    if (row.kind === "shorts") {
      const clips = row.ids.filter((id) => fresh("video:" + id));
      if (clips.length) out.push({ ...row, ids: clips });
    } else if (fresh(row.kind + ":" + row.id)) out.push(row);
  }
  return out;
}

function Post({ row }: { row: Extract<HomeRow, { kind: "post" }> }) {
  const [expanded, toggle] = useState(false);
  return (
    <section className="homePost">
      <div>
        <Avatar name={row.by} url={row.picture} />
        <strong>{row.by}</strong>
        <small>{row.age}</small>
      </div>
      <p>
        {expanded ? row.text : row.text.slice(0, 320)}
        {!expanded && row.text.length > 320 ? "…" : ""}
      </p>
      {row.text.length > 320 && (
        <button onClick={() => toggle(!expanded)}>
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
      <a
        href={"https://www.youtube.com/post/" + encodeURIComponent(row.id)}
        target="_blank"
        rel="noreferrer"
      >
        View post on YouTube <ChevronRight size={16} />
      </a>
    </section>
  );
}

export function HomeRows({
  page,
  items,
  preview,
  visible,
  open,
}: {
  page: Page;
  items: Video[];
  preview?: string;
  visible: boolean;
  open: (tab: string, arg: string, title: string) => void;
}) {
  const index = new Map(items.map((v) => [v.id, v]));
  // Snapshots, hidden channels and duplicate removal can all leave single
  // clips. Pair them in feed order without changing the saved layout.
  const shelves = new Map<HomeRow, Video[]>();
  let single: Video[] | undefined;
  for (const row of page.layout || []) {
    if (row.kind !== "shorts") continue;
    const clips = row.ids.flatMap((id) => index.get(id) || []);
    if (clips.length === 1 && single) {
      single.push(clips[0]);
      single = undefined;
    } else {
      if (clips.length) single = clips.length === 1 ? clips : undefined;
      shelves.set(row, clips);
    }
  }
  type Collection = Extract<HomeRow, { kind: "mix" | "playlist" }>;
  const rows: (HomeRow | Collection[])[] = [];
  for (const row of page.layout || []) {
    const last = rows.at(-1);
    if (row.kind !== "mix") rows.push(row);
    else if (Array.isArray(last)) last.push(row);
    else if (last?.kind === "mix") rows[rows.length - 1] = [last, row];
    else rows.push(row);
  }
  return rows.map((row) => {
    if (Array.isArray(row))
      return (
        <section
          className="mixShelf"
          aria-label="Mixes"
          key={"mixes:" + row[0].id}
        >
          <h2>Mixes</h2>
          <div className="mixStrip">
            {row.map((mix) => (
              <button
                key={mix.id}
                onClick={() => open("Mix", mix.id, mix.title)}
              >
                <div className="thumb">
                  {mix.cover ? (
                    <Thumbnail id={mix.cover} />
                  ) : (
                    <Radio size={36} />
                  )}
                  <b>
                    <Radio size={14} /> Mix
                  </b>
                </div>
                <strong dir="auto">{mix.title}</strong>
                {mix.by && <small dir="auto">{mix.by}</small>}
              </button>
            ))}
          </div>
        </section>
      );

    if (row.kind === "shorts") {
      const clips = shelves.get(row) || [];
      return clips.length ? (
        <Shorts
          key={"s" + row.ids[0]}
          home={page}
          embedded={clips}
          expanded={false}
          visible={visible}
        />
      ) : null;
    }
    const key = row.kind + ":" + row.id;
    if (row.kind === "video") {
      const v = index.get(row.id);
      return v ? (
        <Card key={key} video={v} preview={!v.live && preview === v.id} />
      ) : null;
    }
    if (row.kind === "post") return <Post key={key} row={row} />;
    const mix = row.kind === "mix";
    return (
      <button
        key={key}
        className="homeCollection"
        onClick={() => open(mix ? "Mix" : "Playlist", row.id, row.title)}
      >
        {row.cover ? (
          <div className="thumb">
            <Thumbnail id={row.cover} />
          </div>
        ) : mix ? (
          <Radio />
        ) : (
          <ListVideo />
        )}
        <span>
          <strong>{row.title}</strong>
          <small>
            {[mix ? "Mix" : "Playlist", row.by].filter(Boolean).join(" · ")}
          </small>
        </span>
        <ChevronRight />
      </button>
    );
  });
}

// Keep the safe area clear while the two sticky rows slide out together.
export function useHomeHeader(home: boolean) {
  useLayoutEffect(() => {
    if (!home) return;
    const main = document.querySelector("main");
    if (!main) return;
    let last = scrollY,
      travel = 0;
    const update = () => {
      const y = Math.max(
        0,
        Math.min(scrollY, document.documentElement.scrollHeight - innerHeight),
      );
      const delta = y - last;
      last = y;
      if (Math.sign(delta) !== Math.sign(travel)) travel = 0;
      travel += delta;
      if (y < 90 || travel < -14) main.classList.remove("readingHome");
      else if (y > 126 && travel > 24) main.classList.add("readingHome");
    };
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      main.classList.remove("readingHome");
    };
  }, [home]);
}
