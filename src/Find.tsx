import { useContext, useEffect, useState } from "react";
import { Context, read, store, Thumbnail } from "./library";
import type { Video, Client } from "./browser";
import { tr } from "./locale";
import { clock } from "./chapters";
import { snapshot } from "./session";

const discussion = new WeakMap<
  Client,
  Map<string, { video: Video; text: string[] }>
>();
export function indexDiscussion(
  user: Client,
  id: string,
  title: string,
  text: string[],
) {
  const entries = discussion.get(user) ?? new Map();
  entries.delete(id);
  entries.set(id, {
    video: {
      id,
      title,
      by: "",
      channel: "",
      stats: "",
      duration: "",
      progress: 0,
    },
    text: text.slice(-100).map((t) => t.slice(0, 512)),
  });
  if (entries.size > 12) entries.delete(entries.keys().next().value!);
  discussion.set(user, entries);
}
export function languageMatch(v: Video, lang: string) {
  if (!lang) return true;
  if (v.language) return v.language.toLowerCase().split("-")[0] === lang;
  const title = v.title.toLowerCase();
  return lang === "de"
    ? /[äöüß]|\b(der|die|das|mit|und|wie|für|ein|eine|ist|warum|nicht|ich|wir|von|den|auf)\b/.test(
        title,
      )
    : /\b(the|and|how|this|that|why|you|your|are|with|for|from|what|when|who|is|of)\b/.test(
        title,
      );
}
type Hit = { video: Video; label: string; note?: string; time?: number };
export function LocalMatches({
  query,
  selection,
  language,
  results,
}: {
  query: string;
  selection?: string;
  language: string;
  results: Video[];
}) {
  const { user, saved, play } = useContext(Context);
  const [key] = useState(() => JSON.stringify([query, selection]));
  const [last] = useState(
    () => read<Record<string, string[]>>("searchSeen", {})[key],
  );
  const pinned = read<{ term: string; selection?: string }[]>(
    "searchPins",
    [],
  ).some((p) => p.term === query && p.selection === selection);
  useEffect(() => {
    if (!pinned || !results.length) return;
    const prev = read<Record<string, string[]>>("searchSeen", {});
    delete prev[key];
    store(
      "searchSeen",
      Object.fromEntries([
        ...Object.entries(prev).slice(-29),
        [key, results.slice(0, 60).map((v) => v.id)],
      ]),
    );
  }, [key, pinned, results]);
  const words = query.trim().toLowerCase().split(/\s+/);
  const matches = (s: string) =>
    words.every((w) => s.toLowerCase().includes(w));
  const hits: Hit[] = [];
  if (last && pinned)
    for (const video of results
      .slice(0, 60)
      .filter((v) => !last.includes(v.id) && languageMatch(v, language))
      .slice(0, 6))
      hits.push({ video, label: "New result" });
  for (const { video, text } of discussion.get(user)?.values() || []) {
    const note = text.find(matches);
    if (note) hits.push({ video, note, label: "Comments" });
  }
  for (const { video, lines } of read<
    { video: Video; lines: { text: string; start: number }[] }[]
  >("transcriptIndex", [])) {
    const l = lines.find((l) => matches(l.text));
    if (l)
      hits.push({ video, note: l.text, time: l.start, label: "Transcripts" });
  }
  for (const video of [
    ...saved,
    ...snapshot("resume"),
    ...read<Video[]>("history", []),
  ]) {
    if (hits.length >= 24) break;
    if (
      matches(video.title + " " + video.by) &&
      !hits.some((h) => h.video.id === video.id)
    )
      hits.push({ video, label: "Library" });
  }
  return (
    <>
      {!!hits.length && (
        <details className="localHits lab">
          <summary>
            {tr("Library & new results")} · {hits.length}
            {hits.some((h) => h.label === "New result")
              ? " • " + tr("New")
              : ""}
          </summary>
          {hits.map(({ video, label, note, time }, i) => (
            <button
              className="episodeRow"
              key={i}
              onClick={() => play(video, undefined, time)}
            >
              <Thumbnail id={video.id} />
              <span>
                <small>
                  {tr(label)} {time !== undefined && clock(time)}
                </small>
                {video.title}
                {note && <small>{note}</small>}
              </span>
            </button>
          ))}
        </details>
      )}
    </>
  );
}
