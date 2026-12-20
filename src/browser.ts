import { Innertube, Log } from "youtubei.js/web";
Log.setLevel();
export type Video = {
  id: string;
  title: string;
  by: string;
  duration: string;
  progress: number;
};
export async function connect() {
  return Innertube.create({
    retrieve_player: false,
    retrieve_innertube_config: false,
    enable_session_cache: false,
    fail_fast: true,
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const headers = Object.fromEntries(new Headers(init?.headers));
      const method =
        init?.method || (input instanceof Request ? input.method : "GET");
      const response = await fetch("/relay", {
        method: "POST",
        headers: { "X-iTube": "1", "Content-Type": "application/json" },
        redirect: "error",
        cache: "no-store",
        body: JSON.stringify({
          url: url.href,
          method,
          headers,
          body: init?.body,
        }),
      });
      if (response.status >= 500) throw Error("Relay unavailable");
      return response;
    },
  });
}
// TV feeds contain several renderer shapes. Extract plain text only.
function label(x: any): string {
  return String(
    x?.simpleText ||
      x?.content ||
      x?.runs?.map((r: any) => r.text).join("") ||
      "",
  );
}
function field(node: any, key: string): any {
  if (!node || typeof node !== "object") return;
  if (Object.hasOwn(node, key)) return node[key];
  for (const child of Object.values(node)) {
    const value = field(child, key);
    if (value !== undefined) return value;
  }
}
export function videos(data: unknown) {
  const out = new Map<string, Video>();
  function visit(node: any) {
    if (
      !node ||
      typeof node !== "object" ||
      node.adSlotRenderer ||
      node.promotedVideoRenderer ||
      node.adPlacementRenderer
    )
      return;
    const v =
      node.tileRenderer ||
      node.videoRenderer ||
      node.gridVideoRenderer ||
      node.compactVideoRenderer ||
      node.lockupViewModel ||
      node.playlistVideoRenderer;
    if (!v) {
      Object.values(node).forEach(visit);
      return;
    }
    const id =
      v.contentId ||
      v.videoId ||
      v.onSelectCommand?.watchEndpoint?.videoId ||
      field(v, "videoId");
    const meta =
      v.metadata?.tileMetadataRenderer ||
      v.metadata?.lockupMetadataViewModel ||
      v;
    const title = label(meta.title);
    if (!/^[\w-]{11}$/.test(id) || !title || out.has(id)) return;
    const by =
      label(v.shortBylineText) ||
      label(v.ownerText) ||
      label(field(meta.lines?.[0], "text")) ||
      label(field(meta.metadata, "text"));
    const duration =
      label(v.lengthText) ||
      label(field(v, "thumbnailOverlayTimeStatusRenderer")?.text);
    out.set(id, {
      id,
      title,
      by,
      duration,
      progress: Number(field(v, "percentDurationWatched") || 0),
    });
  }
  visit(data);
  return [...out.values()];
}
export const feeds = {
  Home: "FEwhat_to_watch",
  Subscriptions: "FEsubscriptions",
  History: "FEhistory",
};
export async function browse(
  yt: Innertube,
  tab: keyof typeof feeds,
  query = "",
) {
  const r = query
    ? await yt.actions.execute("/search", { client: "TV", query })
    : await yt.actions.execute("/browse", {
        client: "TV",
        browseId: feeds[tab],
      });
  if (
    !yt.session.logged_in ||
    r.data.responseContext?.mainAppWebResponseContext?.loggedOut === true ||
    field(r.data, "logged_out") === "1"
  )
    throw Error("Signed out");
  return videos(r.data);
}
export async function direct(yt: Innertube, id: string) {
  const info = await yt.getBasicInfo(id, { client: "VISIONOS" });
  const url = new URL(info.streaming_data?.hls_manifest_url || "");
  if (url.protocol !== "https:" || !url.hostname.endsWith(".googlevideo.com"))
    throw Error("Missing direct playlist");
  return url.href;
}
