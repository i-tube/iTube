import { useState } from "react";
import { Play } from "lucide-react";
export function thumbnails(id: string, short = false) {
  const base = "https://i.ytimg.com/vi/" + id + "/";
  const hd = [base + "hq720.jpg", base + "maxresdefault.jpg"];
  return [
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
}

// Missing i.ytimg.com variants can decode successfully as a tiny placeholder.
export function placeholder(image: HTMLImageElement) {
  return image.naturalWidth === 120 && image.naturalHeight === 90;
}
export function Thumbnail({
  short = false,
  id,
  alternative,
}: {
  id: string;
  short?: boolean;
  alternative?: string;
}) {
  const [quality, set] = useState(0);
  const [failed, bad] = useState(false);
  const image = !failed && alternative;
  const src = image || thumbnails(id, short)[quality];
  function next() {
    if (image) bad(true);
    else set((q) => q + 1);
  }
  return src ? (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={next}
      onLoad={(e) => {
        if (placeholder(e.currentTarget)) next();
      }}
    />
  ) : (
    <Play />
  );
}
