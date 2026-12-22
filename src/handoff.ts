import type Hls from "hls.js";
import type { streamFor } from "./playback";

export type WarmVideo = {
  video: HTMLVideoElement;
  hls?: Hls;
  stream: Awaited<ReturnType<typeof streamFor>>;
  kind: "preview" | "short";
  deadline?: number;
  claimed?: boolean;
  onTake?: () => void;
};

// The feed and player are siblings in different React trees. Keep an offer
// alive through the commit so layout effects can take ownership of the
// decoder and its MediaSource before the outgoing tree releases them.
const offers = new Map<string, WarmVideo>();
export function offer(id: string, slot: WarmVideo) {
  offers.set(id, slot);
  return () => {
    if (offers.get(id) === slot) offers.delete(id);
    if (slot.claimed) return;
    slot.video.pause();
    slot.hls?.destroy();
    slot.video.removeAttribute("src");
    slot.video.load();
  };
}
export function hasOffer(id: string) {
  const slot = offers.get(id);
  return (
    !!slot &&
    !slot.video.error &&
    !slot.video.ended &&
    (slot.deadline ?? Infinity) > Date.now()
  );
}
export function readyShort(id: string) {
  const slot = offers.get(id);
  if (slot?.kind === "short" && !slot.video.error && slot.video.readyState >= 2)
    return slot.video;
}
export function take(id: string, kind: WarmVideo["kind"]) {
  const slot = offers.get(id);
  if (!slot || slot.kind !== kind || !hasOffer(id) || document.hidden) return;
  offers.delete(id);
  slot.claimed = true;
  slot.onTake?.();
  slot.onTake = undefined;
  return slot;
}
