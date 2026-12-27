import { tr } from "./locale";
import { useEffect, useMemo, useRef, useState } from "react";
import { read, type Position } from "./library";
import type { Video } from "./browser";
import { cache } from "./navigation";
import { clock } from "./chapters";
function encode(v: Video) {
  return (
    (v.short ? "s" : "v") +
    v.id +
    (v.queueStart !== undefined ? ":" + Math.floor(v.queueStart) : "")
  );
}
export function incomingQueue(value = location.href) {
  try {
    const u = new URL(value);
    if (
      u.origin !== location.origin ||
      !u.hash.startsWith("#queue=") ||
      u.hash.length > 100000
    )
      return;
    const rows = u.hash.slice(7).split(",");
    if (!rows.length || rows.length > 5000) return;
    const known = new Map<string, Video>();
    for (const page of cache.values())
      for (const item of page.items) known.set(item.id, item);
    return rows.map((row) => {
      const parts = /^([sv])([\w-]{11})(?::(\d{1,7}))?$/.exec(row);
      if (!parts) throw Error();
      return {
        id: parts[2],
        title: known.get(parts[2])?.title || parts[2],
        by: known.get(parts[2])?.by || "",
        channel: "",
        stats: "",
        duration: "",
        progress: 0,
        short: parts[1] === "s",
        queueStart: parts[3] === undefined ? undefined : Number(parts[3]),
      } as Video;
    });
  } catch {
    return;
  }
}
function Code({ value }: { value: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, set] = useState(false);
  useEffect(() => {
    let active = true;
    import("qrcode")
      .then((q) => {
        if (active && ref.current)
          return q.toCanvas(ref.current, value, {
            width: 800,
            errorCorrectionLevel: "L",
          });
      })
      .catch(() => {
        if (active) set(true);
      });
    return () => {
      active = false;
    };
  }, [value]);
  return failed ? (
    <small>{tr("Copy the link instead.")}</small>
  ) : (
    <canvas aria-label={tr("Queue QR code")} ref={ref} />
  );
}
export function Transfer({
  items,
  current,
  receive,
}: {
  items: Video[];
  current?: Video;
  receive: (v: Video[]) => void;
}) {
  const [value, set] = useState(""),
    [status, tell] = useState("");
  const [privateTimes, hideTimes] = useState(false);
  function send(all: boolean, waitingOnly = false) {
    const el = document.querySelector<HTMLMediaElement>(
      ":is(.watch,.mini)[data-audio] audio,:is(.watch,.mini):not([data-audio]) video",
    );
    const list: Video[] =
      current && !waitingOnly
        ? [{ ...current, queueStart: Math.floor(el?.currentTime || 0) }]
        : [];
    if (all) list.push(...items);
    const hash =
      "#queue=" +
      list
        .map((v) => encode(privateTimes ? { ...v, queueStart: undefined } : v))
        .join(",");
    if (list.length > 5000 || hash.length > 100000) {
      set("");
      tell(tr("Too many videos to transfer"));
      return;
    }
    set(location.origin + "/" + hash);
    tell("");
  }
  async function scan(file: File) {
    try {
      const { default: decode } = await import("jsqr");
      const img = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.close();
      const result = decode(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        canvas.width,
        canvas.height,
      );
      accept(result?.data || "");
    } catch {
      tell(tr("Couldn’t read this image. Paste the transfer link instead."));
    }
  }
  function accept(text: string) {
    const list = incomingQueue(text.trim());
    if (list) receive(list);
    else tell(tr("Choose a queue from this iTube site."));
  }
  return (
    <details className="lab">
      <summary>{tr("Transfer between devices")}</summary>
      <p>
        {tr(
          "Only video IDs and start times are included. Anyone with the link can see them.",
        )}
      </p>
      {(current || items.length > 0) && (
        <label>
          {tr("Omit start times")}
          <input
            type="checkbox"
            checked={privateTimes}
            onChange={(e) => {
              hideTimes(e.target.checked);
              set("");
              tell("");
            }}
          />
        </label>
      )}
      {current && items.length > 0 && (
        <button onClick={() => send(true, true)}>
          {tr("Send waiting videos only")}
        </button>
      )}
      {current && (
        <button onClick={() => send(false)}>
          {tr("Send current position")}
        </button>
      )}
      {!!items.length && (
        <button onClick={() => send(true)}>{tr("Send entire queue")}</button>
      )}
      {value && (
        <>
          {value.length < 2600 ? (
            <Code key={value} value={value} />
          ) : (
            <p>{tr("Queue too large for one QR. Copy the full link.")}</p>
          )}
          {typeof navigator.share === "function" && (
            <button
              onClick={async () => {
                try {
                  await navigator.share({ url: value });
                  tell("");
                } catch (err) {
                  if ((err as Error)?.name !== "AbortError")
                    tell(tr("Select and copy the link below."));
                }
              }}
            >
              {tr("Share transfer link")}
            </button>
          )}
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(value);
                tell(tr("Copied"));
              } catch {
                tell(tr("Select and copy the link below."));
              }
            }}
          >
            {tr("Copy transfer link")}
          </button>
          <input
            aria-label={tr("Transfer link")}
            readOnly
            value={value}
            onFocus={(e) => e.target.select()}
          />
        </>
      )}
      <label>
        {tr("Read QR photo")}
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void scan(f);
            e.target.value = "";
          }}
        />
      </label>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          accept(String(new FormData(e.currentTarget).get("link")));
        }}
      >
        <input name="link" placeholder={tr("Paste transfer link")} />
        <button>{tr("Review transfer")}</button>
      </form>
      <small role="status">{tr(status)}</small>
    </details>
  );
}
export function Review({
  items,
  queued,
  current,
  accept,
}: {
  items: Video[];
  queued: Video[];
  current?: Video;
  accept: (list: Video[], mode: "play" | "next" | "append") => void;
}) {
  const unique = useMemo(() => {
    const seen = new Set<string>();
    return items.filter((v) => !seen.has(v.id) && seen.add(v.id));
  }, [items]);
  const [excluded, omit] = useState(new Set<string>());
  const [positions, pick] = useState(new Map<string, number>());
  const [first, prioritize] = useState("");
  const [query, search] = useState("");
  const [limit, more] = useState(15);
  const waiting = new Set(queued.map((v) => v.id));
  const ordered = first
    ? [
        ...unique.filter((v) => v.id === first),
        ...unique.filter((v) => v.id !== first),
      ]
    : unique;
  const selected = ordered
    .filter((v) => !excluded.has(v.id))
    .map((v) =>
      positions.has(v.id) ? { ...v, queueStart: positions.get(v.id) } : v,
    );
  const additions = selected.filter(
    (v) => v.id !== current?.id && !waiting.has(v.id),
  );
  const matches = ordered.filter((v) =>
    [v.title, v.by, v.id]
      .join(" ")
      .toLocaleLowerCase()
      .includes(query.trim().toLocaleLowerCase()),
  );
  function toggle(rows: Video[], include: boolean) {
    const next = new Set(excluded);
    for (const row of rows)
      if (include) next.delete(row.id);
      else next.add(row.id);
    omit(next);
  }
  return (
    <div className="lab transferReview">
      <strong role="status">
        {tr("Selected")} · {selected.length} / {unique.length}
      </strong>
      {items.length > unique.length && (
        <small>
          {tr("Duplicates skipped")} · {items.length - unique.length}
        </small>
      )}
      {unique.length > 1 && (
        <>
          <input
            type="search"
            aria-label={tr("Find transferred videos")}
            placeholder={tr("Title, channel or video ID")}
            value={query}
            onChange={(e) => {
              search(e.target.value);
              more(15);
            }}
          />
          <div className="labRow">
            <button
              disabled={!matches.length}
              onClick={() => toggle(matches, true)}
            >
              {tr("Select matches")}
            </button>
            <button
              disabled={!matches.length}
              onClick={() => toggle(matches, false)}
            >
              {tr("Exclude matches")}
            </button>
          </div>
        </>
      )}
      {!matches.length && <small>{tr("No matches")}</small>}
      {matches.slice(0, limit).map((v) => {
        const local = read<Position | null>("pos:" + v.id, null);
        const here = Math.floor(local?.time || 0);
        const checked = !excluded.has(v.id);
        const conflict =
          here > 0 &&
          Number.isFinite(here) &&
          (!local?.length || here < local.length) &&
          here !== v.queueStart;
        return (
          <section className="transferEntry" key={v.id}>
            <label>
              <input
                type="checkbox"
                checked={checked}
                aria-label={tr("Include video") + " " + v.id}
                onChange={(e) => toggle([v], e.target.checked)}
              />
              <span>
                <strong>{v.title}</strong>
                {v.by && <small>{v.by}</small>}
                <small>
                  {v.short ? tr("Shorts") : tr("Video")} ·{" "}
                  {v.queueStart === undefined
                    ? tr("Automatic resume")
                    : clock(v.queueStart)}
                </small>
                {v.id === current?.id ? (
                  <small>{tr("Now playing")}</small>
                ) : (
                  waiting.has(v.id) && <small>{tr("Already queued")}</small>
                )}
              </span>
            </label>
            {checked && conflict && (
              <label>
                <input
                  type="checkbox"
                  checked={positions.has(v.id)}
                  onChange={(e) => {
                    const next = new Map(positions);
                    if (e.target.checked) next.set(v.id, here);
                    else next.delete(v.id);
                    pick(next);
                  }}
                />
                <span>
                  {tr("Use this device’s position (")}
                  {clock(here)})
                </span>
              </label>
            )}
            {checked && selected.length > 1 && (
              <button
                disabled={selected[0]?.id === v.id}
                onClick={() => {
                  prioritize(v.id);
                  search("");
                  more(15);
                }}
              >
                {tr(
                  selected[0]?.id === v.id
                    ? "First in transfer"
                    : "Move to front",
                )}
              </button>
            )}
          </section>
        );
      })}
      {matches.length > limit && (
        <button onClick={() => more(limit + 15)}>
          {tr("Load more")} · {matches.length - limit}
        </button>
      )}
      <small>
        {tr("New queue entries")} · {additions.length}
      </small>
      <button
        disabled={!additions.length}
        onClick={() => accept(additions, "next")}
      >
        {tr("Insert next")}
      </button>
      <button
        disabled={!additions.length}
        onClick={() => accept(additions, "append")}
      >
        {tr("Append to queue")}
      </button>
      <small>
        {tr(
          "Replacing starts the first selection and discards the waiting queue.",
        )}
      </small>
      <button
        disabled={!selected.length}
        onClick={() => accept(selected, "play")}
      >
        {tr("Play and replace queue")}
      </button>
    </div>
  );
}
