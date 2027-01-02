import { tr } from "./locale";
import { useEffect, useState, useMemo, useRef } from "react";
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
  mark?: number;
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
const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();
function Reader({
  book,
  save,
  query,
}: {
  book: Book;
  save: (next: Book) => void;
  query: string;
}) {
  const lines = book.lines!;
  const find = (time: number) => {
    const i = lines.findIndex((l) => l.start >= time);
    return i < 0 ? lines.length - 1 : i;
  };
  const [start, go] = useState(() =>
    book.mark === undefined ? 0 : find(book.mark),
  );
  const [term, type] = useState(() =>
    query && lines.some((l) => fold(l.text).includes(fold(query))) ? query : "",
  );
  const [index, select] = useState(0);
  const hits = useMemo(
    () =>
      fold(term)
        ? lines.flatMap((l, i) =>
            fold(l.text).includes(fold(term)) ? [i] : [],
          )
        : [],
    [lines, term],
  );
  const first = hits[index] ?? start;
  const page = lines.slice(first, first + 12);
  const panel = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  function jump(i: number) {
    moved.current = true;
    type("");
    select(0);
    go(Math.max(0, Math.min(lines.length - 1, i)));
  }
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const parent = el.closest("details");
    if (parent && (moved.current || first > 0))
      parent.scrollTop +=
        el.getBoundingClientRect().top - parent.getBoundingClientRect().top;
    moved.current = false;
  }, [first, term]);
  return (
    <div className="bookReader" ref={panel}>
      <input
        type="search"
        aria-label={tr("Find in saved transcript")}
        placeholder={tr("Find in saved transcript")}
        value={term}
        onChange={(e) => {
          type(e.target.value);
          select(0);
        }}
      />
      {fold(term) && (
        <div>
          <button disabled={!index} onClick={() => select(index - 1)}>
            {tr("Previous match")}
          </button>
          <small role="status">
            {hits.length
              ? index + 1 + " / " + hits.length
              : tr("No matching lines")}
          </small>
          <button
            disabled={index + 1 >= hits.length}
            onClick={() => select(index + 1)}
          >
            {tr("Next match")}
          </button>
        </div>
      )}
      {!!book.chapters?.length && (
        <select
          aria-label={tr("Jump to saved chapter")}
          value=""
          onChange={(e) => jump(find(Number(e.target.value)))}
        >
          <option disabled value="">
            {tr("Jump to saved chapter")}
          </option>
          {book.chapters.map((c) => (
            <option key={c.time} value={c.time}>
              {clock(c.time)} · {c.title}
            </option>
          ))}
        </select>
      )}
      <div>
        <button onClick={() => save({ ...book, mark: lines[first].start })}>
          {tr("Bookmark page")} · {clock(lines[first].start)}
        </button>
        {book.mark !== undefined && (
          <>
            <button onClick={() => jump(find(book.mark!))}>
              {tr("Go to bookmark")} · {clock(book.mark)}
            </button>
            <button onClick={() => save({ ...book, mark: undefined })}>
              {tr("Clear bookmark")}
            </button>
          </>
        )}
      </div>
      <small>
        {first + 1}–{first + page.length} / {lines.length}
      </small>
      {page.map((line, i) => (
        <p
          key={i}
          className={hits[index] === first + i ? "readingHit" : undefined}
        >
          <time>{clock(line.start)}</time> · {line.text}
        </p>
      ))}
      <div>
        <button disabled={!first} onClick={() => jump(first - 12)}>
          {tr("Previous page")}
        </button>
        <button
          disabled={first + 12 >= lines.length}
          onClick={() => jump(first + 12)}
        >
          {tr("Next page")}
        </button>
      </div>
    </div>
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
  const [query, search] = useState("");
  const [kind, filter] = useState("");
  const [order, sort] = useState("");
  const [message, tell] = useState("");
  const key = useRef(profileKey("reading"));
  function update(book: Book, next?: Book) {
    if (
      key.current !== profileKey("reading") ||
      JSON.stringify(items) !== JSON.stringify(books())
    ) {
      tell(tr("Library changed. Reopen to refresh."));
      return;
    }
    const result = next
      ? items.map((b) => (b === book ? next : b))
      : items.filter((b) => b !== book);
    if (JSON.stringify(result).length > 1200000 || !write("reading", result)) {
      tell(tr("Could not save on this device."));
      return;
    }
    tell("");
    set(result);
    if (!next) open("");
  }
  const sizes = useMemo(
    () => new Map(items.map((b) => [b, JSON.stringify(b).length])),
    [items],
  );
  const visible = useMemo(() => {
    if (!expanded) return [];
    const q = fold(query);
    const list: Book[] = videos
      ? videos.map((v) => items.find((b) => b.v.id === v.id) ?? { v })
      : items;
    const filtered = list.filter((b) => {
      if (
        (kind === "lines" && !b.lines?.length) ||
        (kind === "mark" && b.mark === undefined) ||
        (kind === "picture" && !b.picture) ||
        (kind === "missing" && sizes.has(b))
      )
        return false;
      return (
        !q ||
        fold([b.v.title, b.v.by, b.description].join(" ")).includes(q) ||
        b.chapters?.some((c) => fold(c.title).includes(q)) ||
        b.lines?.some((l) => fold(l.text).includes(q))
      );
    });
    if (order === "title")
      filtered.sort((a, b) => a.v.title.localeCompare(b.v.title));
    if (order === "size") {
      filtered.sort((a, b) => (sizes.get(b) ?? 0) - (sizes.get(a) ?? 0));
    }
    return filtered;
  }, [expanded, items, videos, kind, query, order, sizes]);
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
        {Math.round(
          (Array.from(sizes.values()).reduce((a, b) => a + b, 0) +
            items.length +
            1) /
            1000,
        )}
        {tr(" / 1200 k characters")}
        {space}
        {tr(
          ". Save descriptions and transcripts separately. Video playback requires a connection.",
        )}
      </small>
      <select
        aria-label={tr("Offline collection")}
        value={folder}
        onChange={(e) => {
          pick(e.target.value);
          filter("");
          open("");
        }}
      >
        <option value="">{tr("All offline reading")}</option>
        <option value="saved">{tr("Saved videos")}</option>
        {folders.map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        ))}
      </select>
      <input
        type="search"
        value={query}
        aria-label={tr("Search offline library")}
        placeholder={tr("Search offline library")}
        onChange={(e) => {
          search(e.target.value);
          open("");
        }}
      />
      <select
        aria-label={tr("Reading filter")}
        value={kind}
        onChange={(e) => {
          filter(e.target.value);
          open("");
        }}
      >
        <option value="">{tr("All")}</option>
        <option value="lines">{tr("With transcripts")}</option>
        <option value="mark">{tr("Bookmarked pages")}</option>
        <option value="picture">{tr("With thumbnails")}</option>
        {folder && (
          <option value="missing">{tr("Missing offline copy")}</option>
        )}
      </select>
      <select
        aria-label={tr("Reading order")}
        value={order}
        onChange={(e) => sort(e.target.value)}
      >
        <option value="">{tr("Original order")}</option>
        <option value="title">{tr("Title")}</option>
        <option value="size">{tr("Largest first")}</option>
      </select>
      {message && <small role="alert">{message}</small>}
      {expanded && !visible.length && <small>{tr("No matches")}</small>}
      {visible.map((book) => {
        const { v, picture, description, lines, chapters } = book;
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
              {book.mark !== undefined && <small> · {clock(book.mark)}</small>}
              {order === "size" && sizes.has(book) && (
                <small> · {Math.ceil(sizes.get(book)! / 1000)}k</small>
              )}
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
                {!!lines?.length && (
                  <Reader
                    book={book}
                    query={query}
                    save={(next) => update(book, next)}
                  />
                )}
                {picture && (
                  <button
                    onClick={() =>
                      update(book, { ...book, picture: undefined })
                    }
                  >
                    {tr("Remove thumbnail only")} ·{" "}
                    {Math.ceil(picture.length / 1000)}k
                  </button>
                )}
                {sizes.has(book) && (
                  <button onClick={() => update(book)}>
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
