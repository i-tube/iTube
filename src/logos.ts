import { Constants } from "youtubei.js/web";
import type { Video } from "./browser";

export const shortTitles = new Map<string, string>();
export type Logo = string | string[];
const known = new Map<string, Logo>();
const pending = new Map<string, Promise<Logo | undefined>>();
const waiting: (() => void)[] = [];
let running = 0;
const validChannel = /^UC[\w-]{22}$/;
const fields =
  "contents/singleColumnWatchNextResults/results/results/contents/itemSectionRenderer/contents/videoMetadataRenderer";
const ownerFields =
  "owner/videoOwnerRenderer(thumbnail,avatarStack/avatarStackViewModel/avatars/avatarViewModel/image/sources)";
export function imageUrl(value: unknown) {
  if (typeof value !== "string") return;
  const url = value.startsWith("//") ? "https:" + value : value;
  if (/^https:\/\/yt3\.(ggpht|googleusercontent)\.com\//.test(url)) return url;
}
function normalize(value: unknown): Logo | undefined {
  if (!Array.isArray(value)) return imageUrl(value);
  const urls = [
    ...new Set(value.map(imageUrl).filter((url): url is string => !!url)),
  ];
  return urls.length > 1 ? urls : urls[0];
}
export function stackedAvatars(stack: any) {
  if (!Array.isArray(stack?.avatars)) return;
  return normalize(
    stack.avatars.map((entry: any) => {
      const sources = entry?.avatarViewModel?.image?.sources;
      if (Array.isArray(sources))
        return sources.map((s) => imageUrl(s?.url)).find(Boolean);
    }),
  );
}
function key(v: Video) {
  // Collaborations share the uploader's channel ID, but have a distinct byline.
  return validChannel.test(v.channel) && v.by ? v.channel + ":" + v.by : v.id;
}
export function cachedLogo(v: Video) {
  if (v.avatar) return v.avatar;
  return read(v.id) || (key(v) !== v.id ? read(key(v)) : undefined);
}
function read(id: string) {
  if (known.has(id)) return known.get(id);
  try {
    const saved = JSON.parse(
      localStorage.getItem("itube:logo:" + id) || "null",
    );
    if (saved?.expires > Date.now()) return normalize(saved.url);
  } catch {}
}
function cache(id: string, url: Logo) {
  known.set(id, url);
  try {
    localStorage.setItem(
      "itube:logo:" + id,
      JSON.stringify({ url, expires: Date.now() + 7 * 86400000 }),
    );
  } catch {}
}
// A public partial response avoids downloading recommendations for each card.
// Use the existing relay without the signed-in client's OAuth or visitor headers.
async function lookup(v: Video) {
  const { NAME: clientName, VERSION: clientVersion } = Constants.CLIENTS.TV;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch("/relay", {
      method: "POST",
      headers: { "X-iTube": "1", "Content-Type": "application/json" },
      redirect: "error",
      signal: controller.signal,
      body: JSON.stringify({
        method: "POST",
        url:
          "https://www.youtube.com/youtubei/v1/next?" +
          new URLSearchParams({
            fields: v.short
              ? fields + "(title," + ownerFields + ")"
              : fields + "/" + ownerFields,
          }),
        headers: {
          "x-youtube-client-name": "7",
          "x-youtube-client-version": clientVersion,
        },
        body: JSON.stringify({
          context: { client: { clientName, clientVersion } },
          videoId: v.id,
        }),
      }),
    });
    if (!response.ok) return;
    const sections =
      (await response.json()).contents?.singleColumnWatchNextResults?.results
        ?.results?.contents || [];
    for (const section of sections) {
      for (const row of section.itemSectionRenderer?.contents || []) {
        const text = row.videoMetadataRenderer?.title;
        const title =
          text?.simpleText ||
          text?.runs?.map((t: { text: string }) => t.text).join("");
        if (v.short && title) {
          if (shortTitles.size >= 100)
            shortTitles.delete(shortTitles.keys().next().value!);
          shortTitles.set(v.id, title);
        }
        const owner = row.videoMetadataRenderer?.owner?.videoOwnerRenderer;
        const images = owner?.thumbnail?.thumbnails;
        const src =
          stackedAvatars(owner?.avatarStack?.avatarStackViewModel) ||
          (Array.isArray(images)
            ? imageUrl(
                (images.find((i) => i.width >= 80) || images.at(-1))?.url,
              )
            : undefined);
        if (!src) continue;
        // The same uploader can have multiple videos credited to “and others”.
        cache(Array.isArray(src) ? v.id : key(v), src);
        return src;
      }
    }
  } finally {
    clearTimeout(timer);
  }
}
function pump() {
  while (running < 2 && waiting.length) waiting.shift()!();
}
export function loadLogo(
  v: Video,
  active: () => boolean,
): Promise<Logo | undefined> {
  return new Promise<Logo | undefined>((resolve) => {
    waiting.push(() => {
      if (!active() || document.hidden) return resolve(undefined);
      const cached = cachedLogo(v);
      if (cached && (!v.short || shortTitles.has(v.id))) return resolve(cached);
      const id = key(v);
      let job = pending.get(id);
      if (job) {
        // Only a solo logo can be shared across different videos.
        resolve(
          job.then((src) =>
            Array.isArray(src) && !cachedLogo(v) ? loadLogo(v, active) : src,
          ),
        );
        return;
      }
      running++;
      job = lookup(v)
        .catch(() => undefined)
        .finally(() => {
          pending.delete(id);
          running--;
          pump();
        });
      pending.set(id, job);
      resolve(job);
    });
    pump();
  });
}
