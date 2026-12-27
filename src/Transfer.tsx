import { tr } from "./locale";
import { useEffect, useRef, useState } from "react";
import { read, type Position, Thumbnail } from "./library";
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
  function send(all: boolean) {
    const el = document.querySelector<HTMLMediaElement>(
      ":is(.watch,.mini)[data-audio] audio,:is(.watch,.mini):not([data-audio]) video",
    );
    const list: Video[] = current
      ? [{ ...current, queueStart: Math.floor(el?.currentTime || 0) }]
      : [];
    if (all) list.push(...items);
    set(location.origin + "/#queue=" + list.map(encode).join(","));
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
          <button
            onClick={() =>
              Promise.resolve()
                .then(() => navigator.clipboard.writeText(value))
                .then(
                  () => tell(tr("Copied")),
                  () => tell(tr("Select and copy the link below.")),
                )
            }
          >
            {tr("Copy transfer link")}
          </button>
          <input readOnly value={value} onFocus={(e) => e.target.select()} />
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
  accept,
}: {
  items: Video[];
  accept: (list: Video[], start: boolean) => void;
}) {
  const first = items[0],
    local = read<Position | null>("pos:" + first.id, null)?.time || 0,
    remote = first.queueStart || 0;
  const [here, pick] = useState(false);
  return (
    <div className="lab">
      <Thumbnail id={first.id} />
      <strong>
        {items.length === 1 ? tr("One video") : items.length + " videos"} ·{" "}
        {first.queueStart === undefined
          ? tr("Automatic resume")
          : clock(remote)}
      </strong>
      {first.queueStart !== undefined && Math.abs(local - remote) > 5 && (
        <label>
          {tr("Use this device’s position (")}
          {clock(local)})
          <input
            type="checkbox"
            checked={here}
            onChange={(e) => pick(e.target.checked)}
          />
        </label>
      )}
      <button
        onClick={() =>
          accept(
            [
              { ...first, queueStart: here ? local : first.queueStart },
              ...items.slice(1),
            ],
            true,
          )
        }
      >
        {tr("Play and replace queue")}
      </button>
      <button onClick={() => accept(items, false)}>
        {tr("Append to queue")}
      </button>
    </div>
  );
}
