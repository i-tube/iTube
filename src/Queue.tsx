import { GripVertical, Repeat, Shuffle } from "lucide-react";
import { useState } from "react";
import { shuffled } from "./Collections";
import { ChevronUp, ChevronDown, X, Play } from "lucide-react";
import type { Video } from "./browser";
import { progress } from "./library";
import { Thumbnail, Sheet } from "./library";
export function Queue({
  items,
  repeat,
  cycle,
  play,
  update,
  close,
}: {
  items: Video[];
  repeat: boolean;
  cycle: (v: boolean) => void;
  play: (v: Video) => void;
  update: (items: Video[]) => void;
  close: () => void;
}) {
  const [drag, dragTo] = useState<{ from: number; to: number }>();
  function move(i: number, d: number) {
    const next = items.slice();
    next.splice(i + d, 0, ...next.splice(i, 1));
    update(next);
  }
  return (
    <Sheet title="Queue" close={close}>
      <div className="upNext">
        {items.length ? (
          <>
            {items.some((v) => progress(v) >= 98) && (
              <button
                onClick={() => update(items.filter((v) => progress(v) < 98))}
              >
                Remove finished videos
              </button>
            )}
            <div className="row">
              <button onClick={() => play(items[0])}>
                <Play size={18} />
                Play next
              </button>
              <button
                aria-label="Shuffle queue"
                onClick={() => update(shuffled(items))}
              >
                <Shuffle size={19} />
              </button>
              <button
                aria-label="Repeat queue"
                aria-pressed={repeat}
                onClick={() => cycle(!repeat)}
              >
                <Repeat size={19} />
              </button>
              <button onClick={() => update([])}>Clear queue</button>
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
                  onClick={() => update(items.filter((x) => x.id !== v.id))}
                >
                  <X size={18} />
                </button>
              </div>
            ))}
          </>
        ) : (
          <p>Open a video’s menu to add it to the queue.</p>
        )}
      </div>
    </Sheet>
  );
}
