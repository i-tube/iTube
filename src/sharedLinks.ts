import type { Video } from "./browser";
function sharedVideo(term: string): Video | undefined {
  try {
    if (!/^https?:\/\//i.test(term)) return;
    const u = new URL(term);
    if (
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.port
    )
      return;
    const [, kind, value] = u.pathname.split("/");
    if (kind === "embed" && value === "videoseries") return;
    const short = kind === "shorts";
    const id =
      kind === "embed" &&
      ["youtube-nocookie.com", "www.youtube-nocookie.com"].includes(u.hostname)
        ? value
        : u.hostname === "youtu.be"
          ? kind
          : [
                "youtube.com",
                "www.youtube.com",
                "m.youtube.com",
                "music.youtube.com",
              ].includes(u.hostname)
            ? kind === "watch"
              ? u.searchParams.get("v")
              : short || kind === "live" || kind === "embed"
                ? value
                : null
            : null;
    if (id && /^[-\w]{11}$/.test(id))
      return {
        id,
        short,
        title: short ? "Short" : "Video",
        by: "",
        channel: "",
        stats: "",
        duration: "",
        progress: 0,
      };
  } catch {}
}

export function linkTime(value: string) {
  const text = value.trim().toLowerCase();
  if (!text) return;
  const colon = /^(?:([0-9]+):)?([0-9]+):([0-5][0-9])$/.exec(text);
  const units = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(text);
  const match = colon || units;
  if (!match || (colon?.[1] && Number(colon[2]) >= 60)) return;
  const seconds =
    Number(match[1] || 0) * 3600 +
    Number(match[2] || 0) * 60 +
    Number(match[3] || 0);
  return seconds <= 604800 ? seconds : undefined;
}
export function fromSharedText(input: string | null) {
  for (const token of input?.slice(0, 4096).split(/\s+/) ?? []) {
    let word = token.replace(/^[<("'“]+|[>"'”.,!?)]+$/g, "");
    if (word.startsWith(location.origin + "/#share=")) {
      word =
        new URLSearchParams(word.slice(word.indexOf("#") + 1)).get("share") ||
        "";
    }
    const video = sharedVideo(word);
    if (!video) continue;
    const url = new URL(word);
    const params = url.searchParams;
    const time = linkTime(
      params.get("t") ||
        params.get("start") ||
        new URLSearchParams(url.hash.slice(1)).get("t") ||
        "",
    );
    const end = linkTime(params.get("end") || "");
    if (!video.short && end !== undefined && end > (time ?? 0))
      video.sectionEnd = end;
    return { video, time: time ?? (video.sectionEnd ? 0 : undefined) };
  }
}
