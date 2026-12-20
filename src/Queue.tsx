import { ChevronUp, ChevronDown, X, Play } from "lucide-react";
import type { Video } from "./browser";
import { Thumbnail, Sheet } from "./library";
export function Queue({
  items,
  play,
  update,
  close,
}: {
  items: Video[];
  play: (v: Video) => void;
  update: (items: Video[]) => void;
  close: () => void;
}) {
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
            <div className="row">
              <button onClick={() => play(items[0])}>
                <Play size={18} />
                Play next
              </button>
              <button onClick={() => update([])}>Clear queue</button>
            </div>
            {items.map((v, i) => (
              <div key={v.id} className="queueItem">
                <button onClick={() => play(v)}>
                  <Thumbnail id={v.id} />
                  <strong>{v.title}</strong>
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
