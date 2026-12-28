import { tr } from "./locale";
import { useEffect, useState } from "react";
import { profileKey } from "./profileStorage";
import type { Video } from "./browser";
import { clock, type Chapter } from "./chapters";
export type TextLine = { start: number; text: string };
type Book = {
  v: Video;
  chapters?: Chapter[];
  lines?: TextLine[];
  description?: string;
  picture?: string;
};
function get<T>(name: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem(profileKey(name)) || "null") ?? fallback
    );
  } catch {
    return fallback;
  }
}
function write(name: string, value: unknown) {
  try {
    localStorage.setItem(profileKey(name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export const books = () => get<Book[]>("reading", []);
export function hasReading() {
  return !!(
    books().length ||
    get("folders", []).length ||
    get("saved", []).length
  );
}
export const pendingQueue = () => get<Video[]>("offlineQueue", []);
export function SaveReading({
  v,
  chapters,
  lines,
  description,
}: Omit<Book, "picture">) {
  const [state, set] = useState("");
  async function save() {
    const key = profileKey("reading");
    set("Saving…");
    let picture = books().find((b) => b.v.id === v.id)?.picture;
    if (!picture && navigator.onLine)
      try {
        const r = await fetch(
          "https://i.ytimg.com/vi/" + v.id + "/mqdefault.jpg",
          {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(4500),
          },
        );
        if (r.ok && r.headers.get("content-type") === "image/jpeg") {
          const img = await createImageBitmap(await r.blob());
          const canvas = document.createElement("canvas");
          canvas.width = 240;
          canvas.height = 135;
          canvas.getContext("2d")!.drawImage(img, 0, 0, 240, 135);
          img.close();
          picture = canvas.toDataURL("image/jpeg", 0.7);
        }
      } catch {}
    if (profileKey("reading") !== key) return;
    const prev = books();
    const old = prev.find((b) => b.v.id === v.id);
    const entry = {
      ...old,
      v,
      picture,
      description: description?.slice(0, 10000) || old?.description,
      chapters: chapters?.length ? chapters : old?.chapters,
      lines: lines?.map(({ start, text }) => ({ start, text })) || old?.lines,
    };
    const next = [entry, ...prev.filter((b) => b !== old)];
    if (JSON.stringify(next).length > 1200000 || !write("reading", next))
      set("Storage full. Remove an item in Offline library.");
    else set(picture ? "Saved for offline reading" : "Saved without thumbnail");
  }
  return (
    <button disabled={state === "Saving…"} onClick={save}>
      {state ||
        (lines ? "Save transcript offline" : "Save for offline reading")}
    </button>
  );
}
export function Reading({ offline = false }: { offline?: boolean }) {
  const [items, set] = useState(books),
    [space, estimate] = useState(""),
    [queue, change] = useState(pendingQueue);
  const [folder, pick] = useState("");
  const [expanded, expand] = useState(false);
  const [active, open] = useState("");
  const folders = get<{ name: string; id: string; items: Video[] }[]>(
    "folders",
    [],
  );
  const saved = get<Video[]>("saved", []);
  const videos =
    folder === "saved" ? saved : folders.find((f) => f.id === folder)?.items;
  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then(({ usage, quota }) => {
        if (usage && quota)
          estimate(
            " · Site " +
              (usage / 1048576).toFixed(1) +
              " of " +
              Math.round(quota / 1048576) +
              " MB",
          );
      })
      .catch(() => {});
  }, []);
  return (
    <details
      className="lab reading"
      onToggle={(e) => expand(e.currentTarget.open)}
    >
      <summary data-setting="offline">
        {tr("Offline library · ")}
        {items.length}
      </summary>
      <small>
        {Math.round(JSON.stringify(items).length / 1000)}
        {tr(" / 1200 k characters")}
        {space}
        {tr(
          ". Save descriptions and transcripts separately. Video playback requires a connection.",
        )}
      </small>
      <select
        aria-label={tr("Offline collection")}
        value={folder}
        onChange={(e) => pick(e.target.value)}
      >
        <option value="">{tr("All offline reading")}</option>
        <option value="saved">{tr("Saved videos")}</option>
        {folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      {expanded &&
        (videos
          ? videos.map(
              (v) => items.find((b) => b.v.id === v.id) || ({ v } as Book),
            )
          : items
        ).map(({ v, picture, description, lines, chapters }) => {
          const queued = queue.some((x) => x.id === v.id);
          return (
            <details key={v.id} open={active === v.id}>
              <summary
                onClick={(e) => {
                  e.preventDefault();
                  open(active === v.id ? "" : v.id);
                }}
              >
                {v.title}
              </summary>
              {active === v.id && (
                <>
                  {picture && <img alt="" width="160" src={picture} />}
                  <p>
                    {v.by} · {v.duration}
                  </p>
                  {offline && !v.short && (
                    <button
                      onClick={() => {
                        const next = queued
                          ? queue.filter((x) => x.id !== v.id)
                          : [...queue, v];
                        if (write("offlineQueue", next)) change(next);
                        else alert(tr("Storage full"));
                      }}
                    >
                      {queued
                        ? tr("Cancel queued addition")
                        : tr("Add to queue on reconnect")}
                    </button>
                  )}
                  {chapters?.map((c) => (
                    <p key={c.time}>
                      {clock(c.time)} · {c.title}
                    </p>
                  ))}
                  <p>{description}</p>
                  {lines?.map((l, i) => (
                    <p key={i}>
                      {clock(l.start)} · {l.text}
                    </p>
                  ))}
                  {items.some((b) => b.v.id === v.id) && (
                    <button
                      onClick={() => {
                        const next = items.filter((b) => b.v.id !== v.id);
                        if (write("reading", next)) set(next);
                      }}
                    >
                      {tr("Remove offline copy")}
                    </button>
                  )}
                </>
              )}
            </details>
          );
        })}
    </details>
  );
}
