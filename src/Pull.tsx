import { tr } from "./locale";
import { feedY } from "./feedScroll";
import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";

const threshold = 62;
export function Pull({
  busy,
  refresh,
}: {
  busy: boolean;
  refresh: () => Promise<void>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [height, set] = useState(0);
  const [pending, wait] = useState(false);
  const action = useRef(refresh);
  action.current = refresh;
  useEffect(() => {
    const main = ref.current!.closest("main")!;
    let origin: Touch | undefined,
      pull = 0,
      vertical = false;
    function cancel() {
      origin = undefined;
      pull = 0;
      vertical = false;
      set(0);
    }
    function start(e: TouchEvent) {
      cancel();
      if (
        busy ||
        feedY() > 0 ||
        e.touches.length !== 1 ||
        (e.target as Element).closest("header,nav,.chips,input,dialog")
      )
        return;
      const t = e.touches[0];
      if (t.clientX > 20 && t.clientX < innerWidth - 20) origin = t;
    }
    function move(e: TouchEvent) {
      if (!origin) return;
      if (e.touches.length !== 1 || feedY() > 0) return cancel();
      const t = e.touches[0],
        dx = Math.abs(t.clientX - origin.clientX),
        dy = t.clientY - origin.clientY;
      if (!vertical) {
        if (dy <= 0 || dx > dy) return cancel();
        if (!e.cancelable) return cancel();
        vertical = true;
      }
      if (e.cancelable) e.preventDefault();
      pull = Math.max(0, dy * 0.58);
      if (pull > threshold)
        pull = threshold + 64 * (1 - Math.exp(-(pull - threshold) / 64));
      set(pull);
    }
    function end() {
      const trigger = pull >= threshold && feedY() <= 0;
      cancel();
      if (trigger) {
        wait(true);
        void action.current().finally(() => wait(false));
      }
    }
    main.addEventListener("touchstart", start, { passive: true });
    main.addEventListener("touchmove", move, { passive: false });
    main.addEventListener("touchcancel", cancel);
    main.addEventListener("touchend", end);
    return () => {
      main.removeEventListener("touchstart", start);
      main.removeEventListener("touchmove", move);
      main.removeEventListener("touchcancel", cancel);
      main.removeEventListener("touchend", end);
    };
  }, [busy]);
  return (
    <div
      ref={ref}
      className={"pull" + (pending ? " refreshing" : height ? " pulling" : "")}
      style={{ height: pending ? 54 : height }}
      role="status"
      aria-label={
        pending
          ? tr("Refreshing")
          : height >= threshold
            ? tr("Release to refresh")
            : tr("Pull to refresh")
      }
    >
      {(pending || height > 0) && (
        <LoaderCircle
          aria-hidden
          size={22}
          style={
            pending
              ? undefined
              : {
                  opacity: Math.min(height / threshold, 1),
                  transform: "rotate(" + height * 5 + "deg)",
                }
          }
        />
      )}
    </div>
  );
}
