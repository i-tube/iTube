import { tr } from "./locale";
import { Transfer } from "./Transfer";
import { GripVertical, Repeat, Shuffle } from "lucide-react";
import { NewPlaylist } from "./Playlists";
import { isGuest } from "./guest";
import { Context, read, type Position } from "./library";
import { clock } from "./chapters";
import { useEffect, useContext, useState } from "react";
import { shuffled } from "./Collections";
import { ChevronUp, ChevronDown, X, Play } from "lucide-react";
import type { Video } from "./browser";
import { progress } from "./library";
import { Thumbnail, Sheet } from "./library";
function QueueTime({ items, repeat }: { items: Video[]; repeat: boolean }) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const presets = read("speedPresets", { regular: 1, long: 1, short: 1 });
  const channels = read<Record<string, number>>("channelSpeeds", {});
  const rates = new Set<number>();
  let seconds = 0,
    missing = 0;
  for (const v of items) {
    const saved = read<Position | null>("pos:" + v.id, null);
    const length =
      saved?.length ||
      (/^([0-9]+:){1,2}[0-9]{2}$/.test(v.duration)
        ? v.duration.split(":").reduce((n, t) => n * 60 + Number(t), 0)
        : 0);
    if (v.live || !length) {
      missing++;
      continue;
    }
    const position = saved?.time ?? (v.progress * length) / 100;
    const start =
      v.queueStart ?? (position >= 10 && position < length - 10 ? position : 0);
    const speed =
      channels[v.channel] ??
      presets[v.short ? "short" : length >= 1800 ? "long" : "regular"];
    const rate =
      Number.isFinite(speed) && speed >= 0.5 && speed <= 2 ? speed : 1;
    rates.add(rate);
    seconds += Math.max(0, length - start) / rate;
  }
  const pace = rates.size > 1 ? "saved speeds" : [...rates][0] + "×";
  return (
    <div className="queueTime">
      <strong>
        {items.length}
        {tr(" queued ·")}{" "}
        {seconds
          ? clock(seconds) + (missing ? "+" : "")
          : tr("Duration unknown")}
      </strong>
      <small>
        {missing
          ? missing + " without a known duration"
          : repeat
            ? "Per loop at " + pace
            : "Finish around " +
              new Date(now + seconds * 1000).toLocaleTimeString(
                document.documentElement.lang,
                {
                  hour: "2-digit",
                  minute: "2-digit",
                },
              ) +
              " if started now at " +
              pace}
      </small>
    </div>
  );
}
export function Queue({
  current,
  receive,
  items,
  listen,
  repeat,
  cycle,
  play,
  update,
  close,
}: {
  current?: Video;
  receive: (v: Video[]) => void;
  items: Video[];
  listen: () => void;
  repeat: boolean;
  cycle: (v: boolean) => void;
  play: (v: Video) => void;
  update: (items: Video[]) => void;
  close: () => void;
}) {
  const { user, saved } = useContext(Context);
  const channels = new Set(read<string[]>("listenChannels", []));
  const ids = new Set([current?.id, ...items.map((x) => x.id)]);
  const episodes = saved
    .filter((v) => {
      if (
        !channels.has(v.channel) ||
        ids.has(v.id) ||
        v.live ||
        v.short ||
        v.upcoming ||
        progress(v) >= 95
      )
        return false;
      ids.add(v.id);
      return true;
    })
    .slice(0, Math.max(0, 100 - items.length));
  const [drag, dragTo] = useState<{ from: number; to: number }>();
  const [undo, remember] = useState<{
    before: Video[];
    after: Video[];
    repeat: boolean;
  }>();
  function remove(after: Video[]) {
    remember({ before: items, after, repeat });
    update(after);
  }
  function move(i: number, d: number) {
    const next = items.slice();
    next.splice(i + d, 0, ...next.splice(i, 1));
    update(next);
  }
  return (
    <Sheet title={tr("Queue")} close={close}>
      <div className="upNext">
        <Transfer current={current} items={items} receive={receive} />
        {episodes.length > 0 && (
          <button
            className="channelMore"
            onClick={() => remove([...items, ...episodes])}
          >
            {tr("Append ")}
            {episodes.length}
            {tr(" saved from listening channels")}
          </button>
        )}
        {undo?.after === items && (
          <button
            className="undoQueue"
            onClick={() => {
              update(undo.before);
              if (!items.length) cycle(undo.repeat);
              remember(undefined);
            }}
          >
            {undo.before.length < items.length
              ? tr("Undo addition")
              : tr("Undo removal")}
          </button>
        )}
        {items.length ? (
          <>
            <QueueTime items={items} repeat={repeat} />
            {!items[0].short && !items[0].live && (
              <button className="undoQueue" onClick={listen}>
                {tr("Listen to queue")}
              </button>
            )}
            {!isGuest(user) &&
              (items.length <= 100 ? (
                <NewPlaylist queue={items} done={close} />
              ) : (
                <small>
                  {tr("Save up to 100 queued videos as a private playlist.")}
                </small>
              ))}
            {items.some((v) => progress(v) >= 98) && (
              <button
                onClick={() => remove(items.filter((v) => progress(v) < 98))}
              >
                {tr("Remove finished videos")}
              </button>
            )}
            <div className="row">
              <button onClick={() => play(items[0])}>
                <Play size={18} />
                {tr("Play next")}
              </button>
              <button
                aria-label={tr("Shuffle queue")}
                onClick={() => update(shuffled(items))}
              >
                <Shuffle size={19} />
              </button>
              <button
                aria-label={tr("Repeat queue")}
                aria-pressed={repeat}
                onClick={() => cycle(!repeat)}
              >
                <Repeat size={19} />
              </button>
              <button onClick={() => remove([])}>{tr("Clear queue")}</button>
            </div>
            {items.map((v, i) => (
              <div
                key={v.id}
                data-index={i}
                data-target={drag?.to === i}
                className="queueItem"
              >
                <button onClick={() => play(v)}>
                  <Thumbnail id={v.id} />
                  <strong>{v.title}</strong>
                </button>
                <button
                  className="sortGrip"
                  aria-label={"Drag " + v.title}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    dragTo({ from: i, to: i });
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const dialog = e.currentTarget.closest("dialog")!;
                    const rect = dialog.getBoundingClientRect();
                    if (e.clientY > rect.bottom - 42) dialog.scrollTop += 15;
                    if (e.clientY < rect.top + 90) dialog.scrollTop -= 15;
                    const target = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.closest<HTMLElement>(".queueItem");
                    if (target)
                      dragTo({ from: i, to: Number(target.dataset.index) });
                  }}
                  onPointerUp={() => {
                    if (drag && drag.from !== drag.to)
                      move(drag.from, drag.to - drag.from);
                    dragTo(undefined);
                  }}
                  onLostPointerCapture={() => dragTo(undefined)}
                >
                  <GripVertical size={19} />
                </button>
                <button
                  aria-label={"Move up " + v.title}
                  disabled={!i}
                  onClick={() => move(i, -1)}
                >
                  <ChevronUp />
                </button>
                <button
                  aria-label={"Move down " + v.title}
                  disabled={i === items.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ChevronDown />
                </button>
                <button
                  aria-label={"Remove " + v.title}
                  onClick={() => remove(items.filter((x) => x.id !== v.id))}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </>
        ) : (
          <p>{tr("Open a video’s menu to add it to the queue.")}</p>
        )}
      </div>
    </Sheet>
  );
}
