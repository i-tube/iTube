import { Constants } from "youtubei.js/web";
import { imageStats } from "./imageStats";
import type { Video } from "./browser";

export const shortOwners = new Map<string, Pick<Video, "channel" | "by">>();
export const shortTitles = new Map<string, string>();
export type Logo = string | string[];
type Entry = { url: Logo; expires: number; by?: string; inferred?: boolean };
type Owner = Pick<Video, "id" | "by" | "channel" | "avatar">;
const known = new Map<string, Entry>();
const prefix = "itube:logo:";
const limit = 600;
let generation = 0;
let writes = 0;
const pending = new Map<string, Promise<Logo | undefined>>();
const waiting: (() => void)[] = [];
let running = 0;
const validChannel = /^UC[\w-]{22}$/;
const fields =
  "contents/singleColumnWatchNextResults/results/results/contents/itemSectionRenderer/contents/videoMetadataRenderer";
const ownerFields =
  "owner/videoOwnerRenderer(title,thumbnail,navigationEndpoint/browseEndpoint/browseId,subscribeButton/subscribeButtonRenderer/channelId,avatarStack/avatarStackViewModel/avatars/avatarViewModel/image/sources)";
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
function remember(id: string, entry: Entry) {
  if (known.size >= limit) known.delete(known.keys().next().value!);
  known.set(id, entry);
}
function read(id: string): Entry | undefined {
  const hit = known.get(id);
  if (hit && hit.expires > Date.now()) return hit;
  known.delete(id);
  try {
    const raw = localStorage.getItem(prefix + id);
    if (!raw) return;
    const saved = JSON.parse(raw);
    const url = normalize(saved?.url);
    if (url && saved.expires > Date.now()) {
      const entry = { url, expires: saved.expires, by: saved.by };
      remember(id, entry);
      return entry;
    }
    localStorage.removeItem(prefix + id);
  } catch {}
}
function put(id: string, entry: Entry) {
  remember(id, entry);
  try {
    localStorage.setItem(prefix + id, JSON.stringify(entry));
    if (writes++ % 64 === 0) {
      const keys = Object.keys(localStorage).filter((k) =>
        k.startsWith(prefix),
      );
      // Drop old entries in batches, never touch preferences or grants.
      if (keys.length > limit) {
        const ordered = keys
          .map((key) => ({
            key,
            expires:
              JSON.parse(localStorage.getItem(key) || "null")?.expires || 0,
          }))
          .sort((a, b) => a.expires - b.expires);
        for (const { key } of ordered.slice(0, keys.length - limit))
          localStorage.removeItem(key);
      }
    }
  } catch {}
}
const handle = /^@[^\s]+$/u;
function matches(owner: Owner, entry: Entry) {
  // A different byline on the same uploader may indicate a collaboration.
  return (
    !Array.isArray(entry.url) &&
    (owner.by === entry.by || handle.test(owner.by))
  );
}
const logoListeners = new Map<string, Set<(logo: Logo) => void>>();
export function watchLogo(owner: Owner, receive: (logo: Logo) => void) {
  const listeners = logoListeners.get(owner.id) ?? new Set();
  listeners.add(receive);
  logoListeners.set(owner.id, listeners);
  const known = cachedLogo(owner);
  if (known) receive(known);
  return () => {
    listeners.delete(receive);
    if (!listeners.size) logoListeners.delete(owner.id);
  };
}

// A Shorts tile has no avatar element to fetch and decode the image.
const portraits = new Map<string, HTMLImageElement>();
export function warmLogo(logo: Logo) {
  const urls = Array.isArray(logo)
    ? logo.slice(0, logo.length > 4 ? 3 : 4)
    : [logo];
  for (const url of urls) {
    if (!imageUrl(url) || portraits.has(url)) continue;
    if (portraits.size >= 24) portraits.delete(portraits.keys().next().value!);
    const image = new Image();
    portraits.set(url, image);
    image.fetchPriority = "low";
    image.onerror = () => {
      if (portraits.get(url) === image) portraits.delete(url);
    };
    image.src = url;
    void image.decode?.().catch(() => {});
  }
}
export function rememberLogo(owner: Owner) {
  const url = normalize(owner.avatar);
  if (!url) return;
  logoListeners.get(owner.id)?.forEach((receive) => receive(url));
  const entry = { url, expires: Date.now() + 7 * 86400000, by: owner.by };
  // For solo uploads the channel is the durable key. Keep the extra video
  // alias in memory so visiting a channel doesn't persist a list of its videos.
  if (owner.id) {
    if (!Array.isArray(url) && validChannel.test(owner.channel))
      remember(owner.id, entry);
    else put(owner.id, entry);
  }
  if (!Array.isArray(url) && validChannel.test(owner.channel)) {
    const prior = read(owner.channel);
    if (handle.test(owner.by) && prior?.by) entry.by = prior.by;
    if (
      prior?.url !== url ||
      prior.by !== entry.by ||
      prior.expires - Date.now() < 86400000
    )
      put(owner.channel, entry);
  }
}
export function cachedLogo(v: Owner): Logo | undefined {
  if (v.avatar) return v.avatar;
  const exact = read(v.id);
  // A channel hit is provisional. If a later surface names co-creators,
  // look up this video before assuming the uploader is the only author.
  if (exact && (!exact.inferred || !v.by || matches(v, exact)))
    return exact.url;
  if (!validChannel.test(v.channel)) return;
  const channel = read(v.channel);
  if (channel && matches(v, channel)) {
    remember(v.id, { ...channel, inferred: true });
    return channel.url;
  }
  // Migrate entries produced by 1.5.4–1.5.6 on first use.
  const old = read(v.channel + ":" + v.by);
  if (old && !Array.isArray(old.url)) {
    remember(v.id, { ...old, by: v.by, inferred: true });
    remember(v.channel, { ...old, by: v.by });
    return old.url;
  }
}
export function clearLogos() {
  generation++;
  known.clear();
  portraits.clear();
  logoListeners.clear();
  shortTitles.clear();
  shortOwners.clear();
  pending.clear();
}
export function rememberTitle(
  id: string,
  title: string,
  channel?: string,
  by?: string,
) {
  if (channel || by) {
    if (shortOwners.size >= 100)
      shortOwners.delete(shortOwners.keys().next().value!);
    shortOwners.set(id, { channel: channel || "", by: by || "" });
  }
  if (shortTitles.size >= 100)
    shortTitles.delete(shortTitles.keys().next().value!);
  shortTitles.set(id, title);
}
// A public partial response avoids downloading recommendations for each card.
// Use the existing relay without the signed-in client's OAuth or visitor headers.
export async function pasteDetails(v: Video, signal: AbortSignal) {
  let item = v;
  await lookup(v, generation, {
    signal,
    update: (next) => {
      item = next;
    },
  });
  return item;
}
async function lookup(
  v: Video,
  epoch: number,
  preview?: { signal: AbortSignal; update: (v: Video) => void },
) {
  const { NAME: clientName, VERSION: clientVersion } = Constants.CLIENTS.TV;
  const controller = new AbortController();
  const abort = () => controller.abort();
  preview?.signal.addEventListener("abort", abort);
  const timer = setTimeout(abort, 6000);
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
            fields:
              preview || v.short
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
    if (epoch !== generation) return;
    for (const section of sections) {
      for (const row of section.itemSectionRenderer?.contents || []) {
        const text = row.videoMetadataRenderer?.title;
        const title =
          text?.simpleText ||
          text?.runs?.map((t: { text: string }) => t.text).join("");

        const owner =
          row.videoMetadataRenderer?.owner?.videoOwnerRenderer ?? {};
        const images = owner?.thumbnail?.thumbnails;
        const src =
          stackedAvatars(owner?.avatarStack?.avatarStackViewModel) ||
          (Array.isArray(images)
            ? imageUrl(
                (images.find((i) => i.width >= 80) || images.at(-1))?.url,
              )
            : undefined);
        if (!preview && !src && !v.short) continue;
        const channel =
          owner.subscribeButton?.subscribeButtonRenderer?.channelId ||
          owner.navigationEndpoint?.browseEndpoint?.browseId ||
          v.channel;
        const by =
          owner.title?.simpleText ||
          owner.title?.runs?.map((t: { text: string }) => t.text).join("") ||
          v.by;
        if (v.short && title) rememberTitle(v.id, title, channel, by);
        if (preview && (title || by))
          preview.update({
            ...v,
            title: title || v.title,
            by,
            channel,
            avatar: src,
          });
        if (!src) continue;
        rememberLogo({ ...v, by, channel, avatar: src });
        return src;
      }
    }
  } finally {
    preview?.signal.removeEventListener("abort", abort);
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
  const epoch = generation;
  return new Promise<Logo | undefined>((resolve) => {
    waiting.push(() => {
      if (epoch !== generation || !active() || document.hidden)
        return resolve(undefined);
      const cached = cachedLogo(v);
      const needsTitle =
        v.short && v.title === "Short" && !shortTitles.has(v.id);
      if (cached && !needsTitle) return resolve(cached);
      // A Short's title always belongs to its own video. Only pool requests
      // by uploader when we need a logo alone and the bylines agree.
      const videoKey = needsTitle ? "title:" + v.id : v.id;
      const key =
        !needsTitle && validChannel.test(v.channel) && v.by
          ? v.channel + ":" + v.by
          : videoKey;
      const job = pending.get(videoKey) || pending.get(key);
      if (job) {
        imageStats.shared++;
        resolve(
          job.then((src) => {
            if (epoch !== generation) return;
            if (Array.isArray(src) && !cachedLogo(v))
              return loadLogo(v, active);
            if (src && !Array.isArray(src)) rememberLogo({ ...v, avatar: src });
            return src;
          }),
        );
        return;
      }
      running++;
      const request = lookup(v, epoch)
        .catch(() => undefined)
        .finally(() => {
          if (pending.get(key) === request) pending.delete(key);
          if (pending.get(videoKey) === request) pending.delete(videoKey);
          running--;
          pump();
        });
      pending.set(key, request);
      pending.set(videoKey, request);
      resolve(request);
    });
    pump();
  });
}
