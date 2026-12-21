import { chapters } from "./chapters";
import { imageUrl, stackedAvatars, rememberLogo, type Logo } from "./logos";
import { Innertube, Log } from "youtubei.js/web";
Log.setLevel();
export type Video = {
  id: string;
  title: string;
  by: string;
  duration: string;
  progress: number;
  stats: string;
  channel: string;
  avatar?: Logo;
  live?: boolean;
  short?: boolean;
};
export type Client = Innertube;
let feedRequest: AbortController | undefined;
export function cancelFeed() {
  feedRequest?.abort();
  feedRequest = undefined;
}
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
      const feed =
        url.hostname === "www.youtube.com" &&
        /\/(browse|search)$/.test(url.pathname);
      if (feed) {
        cancelFeed();
        feedRequest = new AbortController();
      }
      const response = await fetch("/relay", {
        method: "POST",
        headers: { "X-iTube": "1", "Content-Type": "application/json" },
        redirect: "error",
        signal: feed ? feedRequest?.signal : undefined,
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
  function visit(node: any, inShortShelf = false) {
    if (
      !node ||
      typeof node !== "object" ||
      node.adSlotRenderer ||
      node.promotedVideoRenderer ||
      node.adPlacementRenderer ||
      node.promotedSparklesWebRenderer
    )
      return;
    const v =
      node.shortsLockupViewModel ||
      node.reelItemRenderer ||
      node.tileRenderer ||
      node.videoRenderer ||
      node.gridVideoRenderer ||
      node.compactVideoRenderer ||
      node.lockupViewModel ||
      node.playlistVideoRenderer;
    if (!v) {
      const shorts =
        inShortShelf ||
        !!node.reelShelfRenderer ||
        node.shelfRenderer?.tvhtml5ShelfRendererType ===
          "TVHTML5_SHELF_RENDERER_TYPE_SHORTS" ||
        node.shelfRenderer?.shelfType === "TVHTML5_SHELF_RENDERER_TYPE_SHORTS";
      Object.values(node).forEach((child) => visit(child, shorts));
      return;
    }
    const id =
      v.onSelectCommand?.watchEndpoint?.videoId ||
      field(v, "reelWatchEndpoint")?.videoId ||
      v.contentId ||
      v.videoId ||
      field(v, "videoId");
    const meta =
      v.metadata?.tileMetadataRenderer ||
      v.metadata?.lockupMetadataViewModel ||
      v;
    const short = !!(
      inShortShelf ||
      field(v, "thumbnailOverlayTimeStatusRenderer")?.style === "SHORTS" ||
      node.shortsLockupViewModel ||
      node.reelItemRenderer ||
      /SHORT/i.test(v.contentType || "") ||
      field(v, "reelWatchEndpoint")
    );
    const title =
      label(meta.title) ||
      label(v.headline) ||
      label(v.overlayMetadata?.primaryText) ||
      (short ? "Short" : "");
    if (!/^[\w-]{11}$/.test(id) || !title || out.has(id)) return;
    const by =
      label(v.shortBylineText) ||
      label(v.ownerText) ||
      label(field(meta.lines?.[0], "text")) ||
      label(field(meta.metadata, "text"));
    const duration =
      label(v.lengthText) ||
      label(field(v, "thumbnailOverlayTimeStatusRenderer")?.text);
    const rows = meta.metadata?.contentMetadataViewModel?.metadataRows;
    const details = meta.lines?.[1]?.lineRenderer?.items?.map((i: any) =>
      label(i.lineItemRenderer?.text),
    ) ||
      rows?.[1]?.metadataParts?.map((p: any) => label(p.text)) || [
        label(v.viewCountText),
        label(v.publishedTimeText),
      ];
    const stats = details
      .filter((p: string) => p && !/^[•·]$/.test(p))
      .join(" · ");
    const badge = label(field(v, "thumbnailBadgeViewModel")?.text);
    out.set(id, {
      id,
      title,
      short,
      by,
      stats,
      channel: field(v, "browseId") || "",
      duration: duration || badge,
      avatar:
        stackedAvatars(field(v, "avatarStackViewModel")) ||
        avatar(v.channelThumbnail) ||
        avatar(v.channelThumbnailSupportedRenderers) ||
        avatar(field(v, "avatarViewModel")) ||
        avatar(field(v, "authorThumbnail")),
      live:
        field(v, "thumbnailOverlayTimeStatusRenderer")?.style === "LIVE" ||
        duration === "LIVE",
      progress: Number(field(v, "percentDurationWatched") || 0),
    });
  }
  visit(data);
  for (const item of out.values()) if (item.avatar) rememberLogo(item);
  return [...out.values()];
}
function avatar(node: any) {
  const images = node?.thumbnails || node?.image?.sources;
  if (Array.isArray(images)) {
    const best = images.find((i) => i.width >= 80);
    return (
      imageUrl(best?.url) || images.map((i) => imageUrl(i.url)).find(Boolean)
    );
  }
  return imageUrl(field(node, "url"));
}
export const feeds = {
  Home: "FEwhat_to_watch",
  Subscriptions: "FEsubscriptions",
  History: "FEhistory",
  Liked: "VLLL",
  "Watch later": "VLWL",
};
export type Page = { items: Video[]; token: string };
function continuation(data: any): string {
  let token = "";
  function visit(n: any) {
    if (!n || typeof n !== "object") return;
    const next =
      n.nextContinuationData?.continuation ||
      n.continuationItemRenderer?.continuationEndpoint?.continuationCommand
        ?.token;
    if (next) token = next;
    else Object.values(n).forEach(visit);
  }
  // Prefer a page continuation over a token for a nested horizontal shelf.
  const section =
    field(data, "sectionListContinuation") ||
    field(data, "sectionListRenderer");
  const pageToken = section?.continuations?.find(
    (c: any) => c.nextContinuationData,
  )?.nextContinuationData?.continuation;
  if (pageToken) return pageToken;
  visit(data);
  return token;
}
export async function browse(
  yt: Client,
  tab: string,
  arg: string,
  token?: string,
): Promise<Page> {
  const search = tab === "Search";
  const browseId = tab === "Channel" ? arg : feeds[tab as keyof typeof feeds];
  if (!search && !browseId) throw Error();
  const r = await yt.actions.execute(search ? "/search" : "/browse", {
    client: "TV",
    ...(token
      ? { continuation: token }
      : search
        ? { query: arg }
        : { browseId }),
  });
  if (
    !yt.session.logged_in ||
    r.data.responseContext?.mainAppWebResponseContext?.loggedOut === true ||
    r.data.error
  )
    throw Error();
  return { items: videos(r.data), token: continuation(r.data) };
}
export async function watch(yt: Client, id: string) {
  const { data } = await yt.actions.execute("/next", {
    client: "TV",
    videoId: id,
  });
  const v = field(data, "videoMetadataRenderer");
  const owner = v?.owner?.videoOwnerRenderer;
  const sub = owner?.subscribeButton?.subscribeButtonRenderer;
  const likes = field(data, "likeButtonRenderer");
  const entry = field(data, "commentsEntryPointRenderer");
  const desc = field(data, "expandableVideoDescriptionBodyRenderer");
  const sorts: { title: string; token: string }[] = [];
  for (const item of field(data, "sortFilterSubMenuRenderer")?.subMenuItems ||
    []) {
    const token = item.continuation?.reloadContinuationData?.continuation;
    if (typeof token === "string" && typeof item.title === "string")
      sorts.push({ title: item.title, token });
  }
  const creator = {
    id,
    by: label(owner?.title),
    channel: String(
      sub?.channelId ||
        owner?.navigationEndpoint?.browseEndpoint?.browseId ||
        "",
    ),
    avatar:
      stackedAvatars(owner?.avatarStack?.avatarStackViewModel) ||
      avatar(owner?.thumbnail),
  };
  rememberLogo(creator);
  return {
    ...creator,
    title: label(v?.title),
    subscribers: label(owner?.subscriberCountText),
    subscribed: sub?.subscribed as boolean | undefined,
    rating: String(likes?.likeStatus || "INDIFFERENT"),
    likes: label(likes?.likeCountText),
    stats: [label(field(v?.viewCount, "viewCount")), label(v?.dateText)]
      .filter(Boolean)
      .join(" · "),
    description: label(desc?.descriptionBodyText),
    chapters: chapters(data, id, label(desc?.descriptionBodyText)),
    comment: label(entry?.contentText),
    commentAvatar: avatar(entry?.authorThumbnail),
    count:
      String(
        entry?.commentCount?.accessibility?.accessibilityData?.label || "",
      ).match(/^([\d.,\s]+)\s+comments?$/i)?.[1] || label(entry?.commentCount),
    sorts,
    comments:
      sorts[0]?.token ||
      (field(data, "reloadContinuationData")?.continuation as
        string | undefined),
    related: videos(data).filter((x) => x.id !== id),
  };
}
export type Details = Awaited<ReturnType<typeof watch>>;
export async function comments(yt: Client, token: string) {
  const { data } = await yt.actions.execute("/next", {
    client: "TV",
    continuation: token,
  });
  if (data.error) throw Error();
  const items: {
    id: string;
    author: string;
    body: string;
    age: string;
    avatar?: string;
    likes: string;
    pinned: string;
    replyCount: number;
    replyToken?: string;
    creator: boolean;
    liked: boolean;
  }[] = [];
  function visit(n: any) {
    if (!n || typeof n !== "object") return;
    const c = n.commentRenderer;
    if (c) {
      items.push({
        id: c.commentId || "",
        author: label(c.authorText),
        body: label(c.contentText),
        age: label(c.publishedTimeText),
        avatar: avatar(c.authorThumbnail),
        likes: label(c.voteCount),
        liked: !!c.isLiked,
        creator: !!c.authorIsChannelOwner,
        pinned: label(c.pinnedCommentBadge?.pinnedCommentBadgeRenderer?.label),
        replyCount: Number(c.replyCount) || 0,
        replyToken: field(c.detailViewEndpoint, "reloadContinuationData")
          ?.continuation,
      });
    } else Object.values(n).forEach(visit);
  }
  const page = field(data, "itemSectionContinuation");
  visit(page?.contents || data);
  return { items, token: continuation(page?.continuations || data) };
}
export async function direct(yt: Client, id: string) {
  const info = await yt.getBasicInfo(id, { client: "VISIONOS" });
  const url = new URL(info.streaming_data?.hls_manifest_url || "");
  if (url.protocol !== "https:" || !url.hostname.endsWith(".googlevideo.com"))
    throw Error();
  const track = info.streaming_data?.adaptive_formats?.find(
    (f) => f.has_audio && f.is_original && f.audio_track,
  );
  const language = track?.language || track?.audio_track?.id?.split(".")[0];
  const audio = info.streaming_data?.adaptive_formats
    ?.filter(
      (f) =>
        f.has_audio &&
        !f.has_video &&
        f.mime_type?.startsWith("audio/mp4") &&
        (f.is_original || !f.audio_track) &&
        f.url,
    )
    .sort((a, b) => b.bitrate - a.bitrate)[0]?.url;
  const audioURL =
    audio && /^https:\/\/[\w.-]+\.googlevideo\.com\//.test(audio)
      ? audio
      : undefined;
  const boards =
    info.storyboards && "boards" in info.storyboards
      ? info.storyboards.boards
      : [];
  const board = boards
    .filter(
      (b) =>
        b.type === "vod" &&
        b.columns > 0 &&
        b.rows > 0 &&
        b.thumbnail_count > 0 &&
        b.thumbnail_width > 0 &&
        b.thumbnail_height > 0 &&
        b.template_url.startsWith("https://i.ytimg.com/"),
    )
    .at(-1);
  return {
    url: url.href,
    language,
    audioURL,
    board: board?.type === "vod" ? board : undefined,
  };
}
