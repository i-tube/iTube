import { imageStats } from "./imageStats";
import { useState, useEffect } from "react";
import { Play } from "lucide-react";
// Keep only the winning public URL for each aspect ratio. Recheck later
// because YouTube may publish higher quality variants after an upload.
const choices = new Map<string, { url: string; until: number }>();
function key(id: string, short: boolean) {
  return (short ? "short:" : "video:") + id;
}
export function clearThumbnails() {
  choices.clear();
}
function preferred(id: string, short: boolean) {
  const k = key(id, short);
  const hit = choices.get(k);
  if (hit && hit.until > Date.now()) return hit.url;
  choices.delete(k);
}
export function rememberThumbnail(id: string, short: boolean, url: string) {
  if (!url.startsWith("https://i.ytimg.com/")) return;
  const k = key(id, short);
  if (preferred(id, short) === url) return;
  if (choices.size >= 500) choices.delete(choices.keys().next().value!);
  choices.set(k, { url, until: Date.now() + 30 * 60000 });
}
export function thumbnails(id: string, short = false) {
  const base = "https://i.ytimg.com/vi/" + id + "/";
  const hd = [base + "hq720.jpg", base + "maxresdefault.jpg"];
  const urls = [
    ...(short
      ? [
          "https://i.ytimg.com/vi_webp/" + id + "/oardefault.webp",
          base + "oardefault.jpg",
        ]
      : []),
    ...hd,
    ...(short ? [base + "frame0.jpg"] : []),
    base + "sddefault.jpg",
    base + "hqdefault.jpg",
    base + "mqdefault.jpg",
  ];
  const first = preferred(id, short);
  return first ? [first, ...urls.filter((url) => url !== first)] : urls;
}

// Missing i.ytimg.com variants can decode successfully as a tiny placeholder.
export function placeholder(image: HTMLImageElement) {
  return image.naturalWidth === 120 && image.naturalHeight === 90;
}
export function Thumbnail({
  short = false,
  id,
  alternative,
  priority,
}: {
  id: string;
  short?: boolean;
  alternative?: string;
  priority?: boolean;
}) {
  return (
    <ThumbnailImage
      key={key(id, short)}
      short={short}
      id={id}
      alternative={alternative}
      priority={priority}
    />
  );
}
function ThumbnailImage({
  id,
  short,
  alternative,
  priority,
}: {
  id: string;
  short: boolean;
  alternative?: string;
  priority?: boolean;
}) {
  // Freeze the fallback sequence for this mount so a parallel load cannot
  // shift its index while an image is decoding.
  const [urls] = useState(() => thumbnails(id, short));
  useEffect(() => {
    if (preferred(id, short)) imageStats.thumbnailHits++;
    else imageStats.thumbnailMisses++;
  }, [id, short]);
  const [quality, set] = useState(0);
  const [failed, bad] = useState(false);
  const image = !failed && alternative;
  const src = image || urls[quality];
  function next() {
    if (image) bad(true);
    else set((q) => q + 1);
  }
  return src ? (
    <img
      src={src}
      alt=""
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={next}
      onLoad={(e) => {
        if (placeholder(e.currentTarget)) next();
        else if (!image) rememberThumbnail(id, short, src);
      }}
    />
  ) : (
    <Play />
  );
}
