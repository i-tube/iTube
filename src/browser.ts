import { cdnUrl, selectFile } from "./directMedia";
import { markGuest, isGuest } from "./guest";
import { HistoryResponseError } from "./watchHistory";
import { reportError } from "./diagnostics";
import { chapters, heatmap } from "./chapters";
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
  collaborators?: { id: string; title: string }[];
  live?: boolean;
  upcoming?: number;
  short?: boolean;
  sectionEnd?: number;
  podcast?: string;
  language?: string;
  queueStart?: number;
};
export type Client = Innertube;
let feedRequest: AbortController | undefined;
export function cancelFeed() {
  feedRequest?.abort();
  feedRequest = undefined;
}
// Retry only read-only playback lookups. A dropped connection to the origin
// can otherwise hold the player until the edge returns 522 after about 19s.
async function lookup(body: string, path: string, signal?: AbortSignal | null) {
  for (const timeout of [4000, 9000]) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    signal?.addEventListener("abort", cancel, { once: true });
    const timer = setTimeout(cancel, timeout);
    try {
      const response = await relay(body, controller.signal);
      if (response.status < 500 && response.status !== 408) return response;
      void response.body?.cancel().catch(() => {});
    } catch (error) {
      if (signal?.aborted || !navigator.onLine) throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", cancel);
    }
  }
  reportError(path === "/sw.js_data" ? "lookup_session" : "lookup_player");
  throw Error("Playback lookup unavailable");
}
function relay(body: string, signal?: AbortSignal | null) {
  return fetch("/relay", {
    method: "POST",
    headers: { "X-iTube": "1", "Content-Type": "application/json" },
    redirect: "error",
    signal,
    cache: "no-store",
    body,
  });
}
export async function connect(guest = false) {
  const client = await Innertube.create({
    retrieve_player: false,
    retrieve_innertube_config: false,
    enable_session_cache: false,
    fail_fast: true,
    fetch: async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const headers = Object.fromEntries(new Headers(init?.headers));
      const method =
        init?.method || (input instanceof Request ? input.method : "GET");
      if (
        guest &&
        (headers.authorization ||
          (/\/youtubei\/v1\//.test(url.pathname) &&
            !/^\/youtubei\/v1\/(browse|search|player|next|get_transcript|reel\/reel_watch_sequence|live_chat\/get_live_chat(?:_replay)?)$/.test(
              url.pathname,
            )) ||
          url.pathname.startsWith("/api/stats/") ||
          url.pathname.startsWith("/o/oauth2/"))
      )
        throw Error("Account required");
      // Only history lookups use a signed-in player request. Skip stream metadata.
      const history =
        url.pathname === "/youtubei/v1/player" && !!headers.authorization;
      if (history)
        url.searchParams.set(
          "fields",
          "playabilityStatus(status),playbackTracking(videostatsPlaybackUrl(baseUrl),videostatsWatchtimeUrl(baseUrl)),videoDetails(videoId)",
        );
      const feed =
        url.hostname === "www.youtube.com" &&
        /\/(browse|search)$/.test(url.pathname);
      if (feed) {
        cancelFeed();
        feedRequest = new AbortController();
      }
      const body = JSON.stringify({
        url: url.href,
        method,
        headers,
        body: init?.body,
      });
      if (
        !headers.authorization &&
        (url.pathname === "/sw.js_data" ||
          url.pathname === "/youtubei/v1/player")
      )
        return lookup(body, url.pathname, init?.signal);
      const response = await relay(
        body,
        feed ? feedRequest?.signal : init?.signal,
      ).catch((error) => {
        if (history) throw new HistoryResponseError(0);
        throw error;
      });
      if (history && !response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new HistoryResponseError(response.status);
      }
      if (response.status >= 500) throw Error("Relay unavailable");
      return response;
    },
  });
  if (guest) markGuest(client);
  return client;
}
// A successful HTTP status can still carry an account error or signed-out shell.
export function accepted(r: { success: boolean; data: any }) {
  const data = r.data;
  return !!(
    r.success &&
    data &&
    !data.error &&
    data.responseContext?.mainAppWebResponseContext?.loggedOut !== true &&
    (!data.status || data.status === "STATUS_SUCCEEDED") &&
    !data.alerts?.some(
      (a: any) =>
        a.alertRenderer?.type === "ERROR" ||
        a.alertWithButtonRenderer?.type === "ERROR",
    )
  );
}
// TV feeds contain several renderer shapes. Extract plain text only.
function sourceTitle(t: unknown) {
  return (typeof t === "string" ? t : label(t)).trim();
}
export function label(x: any): string {
  return String(
    x?.simpleText ||
      x?.content ||
      x?.runs?.map((r: any) => r.text).join("") ||
      "",
  );
}
export function field(node: any, key: string): any {
  if (!node || typeof node !== "object") return;
  if (Object.hasOwn(node, key)) return node[key];
  for (const child of Object.values(node)) {
    const value = field(child, key);
    if (value !== undefined) return value;
  }
}
export type HomeRow =
  | { kind: "video"; id: string }
  | { kind: "shorts"; ids: string[] }
  | {
      kind: "post";
      id: string;
      by: string;
      text: string;
      picture?: string;
      images?: string[];
      age: string;
    }
  | {
      kind: "playlist" | "mix";
      id: string;
      title: string;
      cover?: string;
      by: string;
    };

// Keep render order separate from the video index. Never persist raw commands.
function extraRow(n: any): HomeRow | undefined {
  const post = n.backstagePostRenderer || n.postRenderer;
  if (post) {
    const text = label(post.contentText) || label(post.content);
    const attachment = post.backstageAttachment || post.attachment;
    const sources = attachment?.postMultiImageRenderer?.images;
    const attachments = Array.isArray(sources)
      ? sources.slice(0, 10)
      : [attachment];
    const images = attachments.flatMap((entry: any) => {
      const thumbs = entry?.backstageImageRenderer?.image?.thumbnails;
      if (!Array.isArray(thumbs)) return [];
      const url = thumbs
        .slice()
        .sort((a, b) => (b?.width || 0) - (a?.width || 0))
        .map((t) => imageUrl(t?.url))
        .find(Boolean);
      return url ? [url] : [];
    });
    if ((text || images.length) && /^[\w-]{5,160}$/.test(post.postId || ""))
      return {
        kind: "post",
        id: post.postId,
        by: label(post.authorText),
        picture: avatar(post.authorThumbnail),
        images,
        text,
        age: label(post.publishedTimeText),
      };
    return;
  }
  const lock = n.lockupViewModel || n.tileRenderer;
  const collection =
    n.radioRenderer ||
    n.playlistRenderer ||
    n.gridPlaylistRenderer ||
    n.compactPlaylistRenderer ||
    n.compactRadioRenderer ||
    (/PLAYLIST|RADIO|MIX/.test(lock?.contentType || lock?.style || "")
      ? lock
      : undefined);
  if (!collection) return;
  const endpoint =
    collection.onSelectCommand?.watchEndpoint ||
    collection.navigationEndpoint?.watchEndpoint ||
    collection.rendererContext?.commandContext?.onTap?.innertubeCommand
      ?.watchEndpoint;
  const id =
    collection.playlistId ||
    endpoint?.playlistId ||
    collection.contentId ||
    field(collection, "playlistId");
  const title =
    label(collection.title) || label(field(collection.metadata, "title"));
  if (typeof id !== "string" || !/^[-\w]{2,100}$/.test(id) || !title) return;
  const cover =
    (endpoint?.playlistId === id && endpoint.videoId) ||
    field(collection, "firstVideoId") ||
    field(collection, "videoId");
  return {
    kind:
      id.startsWith("RD") || n.radioRenderer || n.compactRadioRenderer
        ? "mix"
        : "playlist",
    id,
    title,
    cover: /^[\w-]{11}$/.test(cover || "") ? cover : undefined,
    by: label(collection.shortBylineText) || label(collection.longBylineText),
  };
}

// Only retain item-specific write handles in memory.
export const playlistEntries = new WeakMap<Video, string>();
export const historyRemoval = new WeakMap<Video, string>();
export function videos(data: unknown, layout?: HomeRow[]) {
  const out = new Map<string, Video>();
  function visit(node: any, inShortShelf = false, group?: string[]) {
    if (
      !node ||
      typeof node !== "object" ||
      node.adSlotRenderer ||
      node.promotedVideoRenderer ||
      node.adPlacementRenderer ||
      node.promotedSparklesWebRenderer ||
      node.inFeedAdLayoutRenderer ||
      node.displayAdRenderer
    )
      return;
    if (layout) {
      const extra = extraRow(node);
      if (extra) {
        layout.push(extra);
        return;
      }
      if (node.backstagePostRenderer || node.postRenderer) return;
    }
    if (node.channelVideoPlayerRenderer) {
      visit({ videoRenderer: node.channelVideoPlayerRenderer });
    }
    const v =
      node.shortsLockupViewModel ||
      node.reelItemRenderer ||
      node.tileRenderer ||
      node.videoRenderer ||
      node.videoWithContextRenderer ||
      node.gridVideoRenderer ||
      node.compactVideoRenderer ||
      node.lockupViewModel ||
      node.playlistPanelVideoRenderer ||
      node.playlistVideoRenderer;
    if (!v) {
      const shorts =
        inShortShelf ||
        !!node.reelShelfRenderer ||
        node.shelfRenderer?.tvhtml5ShelfRendererType ===
          "TVHTML5_SHELF_RENDERER_TYPE_SHORTS" ||
        node.shelfRenderer?.shelfType === "TVHTML5_SHELF_RENDERER_TYPE_SHORTS";
      const shelf =
        node.reelShelfRenderer || node.richShelfRenderer || node.shelfRenderer;
      const section = layout && shelf && !group ? [] : group;
      const forced = shorts || /SHORTS/.test(shelf?.icon?.iconType || "");
      Object.values(node).forEach((child) => visit(child, forced, section));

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
      sourceTitle(v.originalTitle) ||
      sourceTitle(meta.originalTitle) ||
      (typeof meta.title === "string" ? meta.title : label(meta.title)) ||
      label(v.headline) ||
      label(v.title) ||
      label(v.overlayMetadata?.primaryText) ||
      (short ? "Short" : "");
    if (
      typeof id !== "string" ||
      !/^[\w-]{11}$/.test(id) ||
      !title ||
      out.has(id)
    )
      return;
    if (layout) {
      if (short) {
        if (group) {
          if (!group.length) layout.push({ kind: "shorts", ids: group });
          group.push(id);
        } else layout.push({ kind: "shorts", ids: [id] });
      } else layout.push({ kind: "video", id });
    }
    const by =
      label(v.shortBylineText) ||
      label(v.longBylineText) ||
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
    const overlay = field(v, "thumbnailBadgeViewModel");
    const badge =
      typeof overlay?.text === "string" ? overlay.text : label(overlay?.text);
    const scheduled = Number(field(v, "upcomingEventData")?.startTime) * 1000;
    const runs =
      v.shortBylineText?.runs || v.longBylineText?.runs || v.ownerText?.runs;
    const creators = new Map<string, string>();
    if (Array.isArray(runs))
      for (const r of runs) {
        const cid = r.navigationEndpoint?.browseEndpoint?.browseId;
        if (
          /^UC[-\w]{22}$/.test(cid) &&
          typeof r.text === "string" &&
          r.text.trim()
        )
          creators.set(cid, r.text.trim());
      }
    out.set(id, {
      language:
        typeof v.defaultAudioLanguage === "string"
          ? v.defaultAudioLanguage
          : undefined,
      collaborators:
        creators.size > 1
          ? [...creators].map(([id, title]) => ({ id, title }))
          : undefined,
      id,
      title,
      upcoming:
        scheduled > Date.now() && scheduled < 8640000000000000
          ? scheduled
          : undefined,
      short,
      by,
      stats,
      channel:
        field(
          v.shortBylineText || v.longBylineText || v.ownerText,
          "browseId",
        ) ||
        field(v, "browseId") ||
        "",
      duration: duration || badge,
      avatar:
        stackedAvatars(field(v, "avatarStackViewModel")) ||
        avatar(v.channelThumbnail) ||
        avatar(v.channelThumbnailSupportedRenderers) ||
        avatar(field(v, "avatarViewModel")) ||
        avatar(field(v, "authorThumbnail")),
      live:
        field(v, "thumbnailOverlayTimeStatusRenderer")?.style === "LIVE" ||
        duration === "LIVE" ||
        badge === "LIVE" ||
        overlay?.badgeStyle === "THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE" ||
        field(v, "metadataBadgeRenderer")?.style ===
          "BADGE_STYLE_TYPE_LIVE_NOW",
      progress: Number(field(v, "percentDurationWatched") || 0),
    });
    const entry =
      v.setVideoId ||
      field(v, "playlistEditEndpoint")?.actions?.[0]?.setVideoId;
    if (typeof entry === "string") playlistEntries.set(out.get(id)!, entry);
    if (
      v.buttons ||
      v.menu ||
      v.onLongPressCommand ||
      v.metadata?.lockupMetadataViewModel?.menuButton ||
      v.onFocusCommand ||
      v.onSelectCommand
    ) {
      const options = choices(v);
      const removal = options.find((o) =>
        /^remove from watch history$/i.test(o.title),
      );
      if (removal) historyRemoval.set(out.get(id)!, removal.token);
      if (options.length)
        feedback.set(
          out.get(id)!,
          options.filter((o) => o !== removal),
        );
    }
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

export const sections = [
  "Featured",
  "Videos",
  "Shorts",
  "Live",
  "Playlists",
  "Podcasts",
  "Community",
] as const;
type ChannelInfo = {
  related?: Destination[];
  featured?: string;
  handle?: string;
  name: string;
  picture?: string;
  banner?: string;
  uploads?: string;
  description: string;
  subscribers: string;
  params: Record<string, string>;
};
function channelInfo(data: any, id: string): ChannelInfo {
  const metadata = data.metadata?.channelMetadataRenderer;
  const header =
    data.header?.c4TabbedHeaderRenderer ||
    data.header?.pageHeaderRenderer ||
    data.header?.tvChannelHeaderRenderer ||
    data.header;
  const params: Record<string, string> = {};
  const tabs = field(data.contents, "tabs");
  if (Array.isArray(tabs))
    for (const item of tabs) {
      const tab = item.tabRenderer || item.expandableTabRenderer;
      const endpoint = tab?.endpoint?.browseEndpoint;
      const key = String(tab?.tabIdentifier || tab?.title || "").toLowerCase();
      const title = String(tab?.title || "").toLowerCase();
      const section =
        sections.find(
          (s) => s.toLowerCase() === key || s.toLowerCase() === title,
        ) ||
        (["posts", "community"].includes(key) ? "Community" : undefined) ||
        (["streams", "livestreams"].includes(key) ? "Live" : undefined);
      if (
        section &&
        endpoint?.browseId === id &&
        typeof endpoint.params === "string" &&
        endpoint.params.length < 2000
      )
        params[section] = endpoint.params;
    }
  const trailer = field(data.contents, "channelVideoPlayerRenderer");
  const handle = String(metadata?.vanityChannelUrl || "").match(
    /\/(@[^/?#]+)/,
  )?.[1];
  const banner = field(header, "banner");
  const images = banner?.thumbnails || field(banner, "sources");
  const metadataParts: string[] = (
    field(header, "contentMetadataViewModel")?.metadataRows || []
  ).flatMap((row: any) =>
    (row.metadataParts || []).map((part: any) => label(part.text)),
  );
  return {
    featured: trailer?.videoId,
    handle: handle || metadataParts.find((p) => p.startsWith("@")),
    uploads:
      label(field(header, "videosCountText")) ||
      metadataParts.find((p) => /videos?\b/i.test(p)),
    name:
      label(header?.title) ||
      (typeof metadata?.title === "string" ? metadata.title : ""),
    picture:
      avatar(metadata?.avatar) ||
      avatar(header?.avatar) ||
      avatar(field(header, "avatarViewModel")),
    banner:
      (Array.isArray(images)
        ? [...images]
            .sort((a, b) => b.width - a.width)
            .map((i) => imageUrl(i.url))
            .find(Boolean)
        : undefined) || avatar(banner),
    subscribers:
      label(field(header, "subscriberCountText")) ||
      metadataParts.find((p) => /subscribers?/i.test(p)) ||
      "",
    description:
      typeof metadata?.description === "string"
        ? metadata.description.slice(0, 600)
        : "",
    params,
  };
}
export type Page = {
  clipLibrary?: boolean;
  following?: boolean;
  recommendationBreaks?: number[];
  channelInfo?: ChannelInfo;
  editable?: boolean;
  canDelete?: boolean;
  canReorder?: boolean;
  authenticated?: boolean;
  extras?: number;
  layout?: HomeRow[];
  breaks?: number[];
  fetchedAt?: number;
  client?: "TV" | "MWEB" | "WEB";
  items: Video[];
  token: string;
  shelf?: Page;
  links?: Destination[];
  topics?: [string, string][];
};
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
    field(data, "richGridRenderer") ||
    field(data, "appendContinuationItemsAction") ||
    field(data, "sectionListContinuation") ||
    field(data, "sectionListRenderer");
  const pageToken = section?.continuations?.find(
    (c: any) => c.nextContinuationData,
  )?.nextContinuationData?.continuation;
  if (pageToken) return pageToken;
  const entries = section?.contents || section?.continuationItems;
  if (Array.isArray(entries)) {
    const tail = entries.find((x) => x.continuationItemRenderer);
    const command = field(tail, "continuationCommand");
    if (typeof command?.token === "string") return command.token;
  }
  visit(data);
  return token;
}
// A generated playlist ID is not necessarily derived from a video.
export function mixSeed(id: string, seed?: string) {
  if (seed && /^[\w-]{11}$/.test(seed)) return seed;
  return /^RD[\w-]{11}$/.test(id) ? id.slice(2) : undefined;
}

function mixItems(data: any, id: string) {
  const watch =
    data?.contents?.twoColumnWatchNextResults ??
    data?.contents?.singleColumnWatchNextResults;
  const container = watch?.playlist;
  const panel =
    container?.playlist ??
    container?.playlistPanelRenderer ??
    data?.playlistPanelRenderer;
  if (
    !Array.isArray(panel?.contents) ||
    (panel.playlistId && panel.playlistId !== id)
  )
    return [];
  // Related recommendations and secondary videos in the panel are not tracks.
  const entries = panel.contents.flatMap((entry: any) => {
    const v =
      entry?.playlistPanelVideoRenderer ??
      entry?.playlistPanelVideoWrapperRenderer?.primaryRenderer
        ?.playlistPanelVideoRenderer;
    return v &&
      v.isPlayable !== false &&
      !v.unplayableText &&
      typeof v.videoId === "string" &&
      /^[\w-]{11}$/.test(v.videoId)
      ? [{ playlistPanelVideoRenderer: v }]
      : [];
  });
  return videos(entries);
}

// TV puts playlist metadata and tracks in different branches. Other shelves
// contain unrelated suggestions even when they follow the same renderer shape.
function tvMixItems(data: any, id: string) {
  const watch = data?.contents?.singleColumnWatchNextResults;
  const reported = watch?.playlist?.playlist?.playlistId;
  const sections = watch?.pivot?.sectionListRenderer?.contents;
  if ((reported && reported !== id) || !Array.isArray(sections)) return [];
  const matches = sections.flatMap((section: any) => {
    const rows = section?.shelfRenderer?.content?.horizontalListRenderer?.items;
    if (!Array.isArray(rows)) return [];
    return rows.filter((entry: any) => {
      const tile = entry?.tileRenderer;
      const target = tile?.onSelectCommand?.watchEndpoint;
      return (
        target?.playlistId === id &&
        typeof target.videoId === "string" &&
        /^[\w-]{11}$/.test(target.videoId) &&
        tile.isPlayable !== false &&
        !tile.unplayableText
      );
    });
  });
  return videos(matches);
}

async function mixPage(
  yt: Client,
  playlistId: string,
  selection: string,
): Promise<Page> {
  const videoId = mixSeed(playlistId, selection);
  const clients = isGuest(yt)
    ? (["WEB", "MWEB"] as const)
    : (["TV", "WEB", "MWEB"] as const);
  for (const client of clients) {
    if (client !== clients[0] && (!navigator.onLine || document.hidden)) break;
    try {
      const { data } = await yt.actions.execute("/next", {
        client,
        playlistId,
        ...(videoId ? { videoId } : {}),
      });
      if (
        !isGuest(yt) &&
        (!yt.session.logged_in ||
          data?.responseContext?.mainAppWebResponseContext?.loggedOut === true)
      )
        continue;
      if (data?.error) continue;
      const shelf = client === "TV" ? tvMixItems(data, playlistId) : [];
      const items = shelf.length ? shelf : mixItems(data, playlistId);
      if (items.length) {
        if (client !== clients[0]) reportError("mix_fallback");
        return { items, token: "", client };
      }
    } catch {
      /* The other client can expose a usable panel. */
    }
  }
  throw Error("Mix unavailable");
}

export async function browse(
  yt: Client,
  tab: string,
  arg: string,
  token?: string,
  selection = "All",
  client: "TV" | "MWEB" | "WEB" = "TV",
): Promise<Page> {
  if (
    isGuest(yt) &&
    !["Home", "Search", "Channel", "Playlist", "Mix"].includes(tab)
  )
    throw Error("Sign in required");
  const search = tab === "Search";
  const channel = tab === "Channel";
  const tags = search
    ? selection.split("|").flatMap((x) => searchTypes.get(x) ?? [])
    : [];
  const params = tags?.length
    ? encodeURIComponent(btoa(String.fromCharCode(18, tags.length, ...tags)))
    : undefined;
  const browseId =
    tab === "Playlists"
      ? "FEplaylist_aggregation"
      : tab === "Playlist"
        ? "VL" + arg
        : tab === "Channel"
          ? arg
          : feeds[tab as keyof typeof feeds];
  if (tab === "Mix") return mixPage(yt, arg, selection);
  if (!search && !browseId) throw Error();
  const r = await yt.actions.execute(search ? "/search" : "/browse", {
    client,
    ...(token
      ? { continuation: token }
      : search
        ? { query: arg, params }
        : {
            browseId,
            ...(channel && selection !== "All" ? { params: selection } : {}),
          }),
  });
  if (
    (!isGuest(yt) &&
      (!yt.session.logged_in ||
        r.data.responseContext?.mainAppWebResponseContext?.loggedOut ===
          true)) ||
    r.data.error
  )
    throw Error();
  const context = r.data.responseContext;
  const targets =
    search || tab === "Playlists" || channel ? destinations(r.data) : [];
  const links = targets.filter(
    (l) => !channel || l.tab === "Playlist" || l.tab === "Mix",
  );
  const related = targets
    .filter((l) => l.tab === "Channel" && l.id !== arg)
    .slice(0, 20);
  const layout: HomeRow[] | undefined =
    tab === "Home" || channel ? [] : undefined;
  const items =
    tab === "Playlists" ||
    (search && ["Channels", "Playlists"].includes(selection))
      ? []
      : videos(r.data, layout);
  const header =
    tab === "Playlist" ? field(r.data, "playlistHeaderRenderer") : undefined;
  const playlist =
    tab === "Playlist" ? field(r.data, "playlistVideoListRenderer") : undefined;
  const deletion =
    tab === "Playlist" &&
    field(r.data, "deletePlaylistEndpoint")?.playlistId === arg;
  return {
    items,
    canDelete: header?.editableDetails?.canDelete ?? deletion,
    canReorder: playlist?.canReorder,
    editable:
      tab === "Playlist" &&
      /^PL[-\w]+$/.test(arg) &&
      (header?.isEditable === true ||
        playlist?.isEditable === true ||
        field(r.data, "playlistSidebarPrimaryInfoRenderer")?.isEditable ===
          true ||
        deletion),
    channelInfo:
      channel && !token ? { ...channelInfo(r.data, arg), related } : undefined,
    layout,
    client,
    fetchedAt: Date.now(),
    extras: layout?.filter(
      (row) => row.kind !== "video" && row.kind !== "shorts",
    ).length,
    authenticated:
      context?.mainAppWebResponseContext?.loggedOut === false ||
      context?.serviceTrackingParams?.some((group: any) =>
        group.params?.some(
          (p: any) => p.key === "logged_in" && p.value === "1",
        ),
      ),
    links,
    topics: tab === "Home" ? topics(r.data) : [],
    token: continuation(r.data),
  };
}
const reads = new WeakMap<Client, Map<string, ReturnType<typeof fetchWatch>>>();
export function watch(yt: Client, id: string) {
  const map = reads.get(yt) ?? new Map<string, ReturnType<typeof fetchWatch>>();
  reads.set(yt, map);
  const current = map.get(id);
  if (current) return current;
  const task = fetchWatch(yt, id).finally(() => map.delete(id));
  map.set(id, task);
  return task;
}
async function fetchWatch(yt: Client, id: string) {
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
  const description =
    label(desc?.descriptionBodyText) ||
    label(v?.description) ||
    field(data, "attributedDescription")?.content ||
    "";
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
    transcript: field(data.engagementPanels, "getTranscriptEndpoint")
      ?.params as string | undefined,
    music:
      label(
        field(data, "reelPlayerOverlayRenderer")
          ?.reelPlayerOverlayActionRenderer?.soundMetadata?.title,
      ) ||
      label(field(data, "soundMetadata")?.title) ||
      label(
        field(data, "reelPlayerOverlayRenderer")?.soundButton
          ?.reelSoundButtonRenderer?.title,
      ),
    title: sourceTitle(v?.originalTitle) || label(v?.title),
    subscribers: label(owner?.subscriberCountText),
    subscribed: sub?.subscribed as boolean | undefined,
    rating: String(likes?.likeStatus || ""),
    likes: label(likes?.likeCountText),
    stats: [label(field(v?.viewCount, "viewCount")), label(v?.dateText)]
      .filter(Boolean)
      .join(" · "),
    description,
    chapters: chapters(data, id, description),
    replay: field(data, "liveChatRenderer")?.continuations?.[0]
      ?.liveChatReplayContinuationData?.continuation as string | undefined,
    heat: heatmap(data),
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
        | string
        | undefined),
    related: videos(data).filter((x) => x.id !== id),
  };
}
export type Details = Awaited<ReturnType<typeof watch>>;
export async function comments(
  yt: Client,
  token: string,
  requireAccount = false,
) {
  const response = await yt.actions.execute("/next", {
    client: "TV",
    continuation: token,
  });
  const { data } = response;
  if (data.error || (requireAccount && !accepted(response))) throw Error();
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
    heart: boolean;
    creator: boolean;
    liked: boolean;
    disliked: boolean;
    sourceToken: string;
    neutral: boolean;
    commands: ReturnType<typeof commentCommands>;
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
        liked: !!c.isLiked || c.voteStatus === "LIKE",
        disliked: c.voteStatus === "DISLIKE" || !!c.isDisliked,
        sourceToken: token,
        neutral: c.voteStatus === "INDIFFERENT" || c.voteStatus === "NONE",
        commands: commentCommands(c),
        heart: !!(
          c.actionButtons?.commentActionButtonsRenderer?.creatorHeart ||
          c.creatorHeart
        ),
        creator: !!c.authorIsChannelOwner,
        pinned: label(c.pinnedCommentBadge?.pinnedCommentBadgeRenderer?.label),
        replyCount: Number(c.replyCount) || 0,
        replyToken:
          field(c.detailViewEndpoint, "reloadContinuationData")?.continuation ||
          field(c.detailViewEndpoint, "nextContinuationData")?.continuation,
      });
    } else Object.values(n).forEach(visit);
  }
  const page = field(data, "itemSectionContinuation");
  visit(page?.contents || data);
  return { items, token: continuation(page?.continuations || data) };
}
export async function direct(
  yt: Client,
  id: string,
  excluded?: ReadonlySet<string>,
) {
  const info = await yt.getBasicInfo(id, { client: "VISIONOS" });
  const manifest = excluded?.has("hls")
    ? undefined
    : cdnUrl(info.streaming_data?.hls_manifest_url);
  const checking = performance.now();
  const file = info.basic_info.is_live
    ? undefined
    : selectFile(
        [
          ...(info.streaming_data?.adaptive_formats ?? []),
          ...(info.streaming_data?.formats ?? []),
        ],
        manifest,
        info.basic_info.channel_id,
        excluded,
      );
  const formatMs = Math.round(performance.now() - checking);
  const url = file?.selected.url ?? manifest;
  if (!url) throw Error("No playable stream");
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
    url,
    formatMs,
    live: !!info.basic_info.is_live,
    channel: info.basic_info.channel_id,
    file,
    language,
    audioURL,
    board: board?.type === "vod" ? board : undefined,
  };
}

export async function playlistOptions(user: Client, id: string) {
  const { data, success } = await user.actions.execute(
    "/playlist/get_add_to_playlist",
    { videoIds: [id], excludeWatchLater: false },
  );
  if (!accepted({ success, data }) || !Array.isArray(data.playlists))
    throw Error();
  const lists = new Map<
    string,
    { id: string; title: string; selected: boolean }
  >();
  for (const entry of data.playlists) {
    const p = entry.playlistAddToOptionRenderer;
    if (!p || !/^[-\w]+$/.test(p.playlistId || "")) continue;
    lists.set(p.playlistId, {
      id: p.playlistId,
      title: label(p.title) || p.playlistId,
      selected:
        p.containsSelectedVideos === "ALL" ||
        p.containsSelectedVideos === "CONTAINS_SELECTED_VIDEOS_ALL" ||
        p.containsSelectedVideos === true,
    });
  }
  if (!lists.has("WL"))
    lists.set("WL", { id: "WL", title: "Watch later", selected: false });
  return [...lists.values()].sort(
    (a, b) => Number(b.id === "WL") - Number(a.id === "WL"),
  );
}

function commentCommands(c: any) {
  const toolbar = c.actionButtons || c;
  const button = (key: string, undo = false) => {
    const toggle = field(toolbar, key)?.toggleButtonRenderer;
    const endpoint = field(
      toggle?.[undo ? "toggledServiceEndpoint" : "defaultServiceEndpoint"],
      "performCommentActionEndpoint",
    );
    const token = endpoint?.action || endpoint?.actions?.[0];
    if (typeof token === "string") return token;
  };
  const reply = field(toolbar, "createCommentReplyEndpoint")?.createReplyParams;
  return {
    like: button("likeButton"),
    unlike: button("likeButton", true),
    dislike: button("dislikeButton"),
    undislike: button("dislikeButton", true),
    reply: typeof reply === "string" ? reply : undefined,
  };
}

// SearchFilter.filters (field 2), with one optional tag/value from YouTube.js.
export const searchTypes = new Map<string, number[]>([
  ["All", []],
  ["Videos", [16, 1]],
  ["Shorts", [16, 9]],
  ["Channels", [16, 2]],
  ["Playlists", [16, 3]],
  ["Last hour", [8, 1]],
  ["Today", [8, 2]],
  ["This year", [8, 5]],
  ["This week", [8, 3]],
  ["This month", [8, 4]],
  ["Live", [64, 1]],
  ["Under 4 min", [24, 1]],
  ["4–20 min", [24, 3]],
  ["Over 20 min", [24, 2]],
  ["Subtitles", [40, 1]],
]);
// One value per filter field. Channel and playlist searches stand alone.
export function toggleFilter(current: string | undefined, choice: string) {
  if (choice === "All") return;
  const exclusive = ["Channels", "Playlists"];
  if (exclusive.includes(choice))
    return current === choice ? undefined : choice;
  const selected = (current || "").split("|");
  const keep = [...searchTypes.keys()].filter(
    (k) =>
      k !== "All" &&
      !exclusive.includes(k) &&
      (k === choice
        ? !selected.includes(k)
        : selected.includes(k) &&
          searchTypes.get(k)![0] !== searchTypes.get(choice)![0]),
  );
  return keep.join("|") || undefined;
}
type Destination = {
  summary?: string;
  id: string;
  tab: "Channel" | "Playlist" | "Mix";
  seed?: string;
  title: string;
  picture?: string;
};
function destinations(data: any) {
  const out = new Map<string, Destination>();
  function visit(n: any) {
    if (
      !n ||
      typeof n !== "object" ||
      n.adSlotRenderer ||
      n.promotedVideoRenderer
    )
      return;
    const music = n.lockupViewModel;
    const endpoint =
      music?.rendererContext?.commandContext?.onTap?.innertubeCommand
        ?.watchEndpoint;
    if (
      music?.contentType === "LOCKUP_CONTENT_TYPE_MUSIC" &&
      /^RD[\w-]{1,98}$/.test(endpoint?.playlistId || "") &&
      /^[\w-]{11}$/.test(endpoint.videoId || "")
    ) {
      const title = label(music.metadata?.lockupMetadataViewModel?.title);
      if (title)
        out.set(endpoint.playlistId, {
          id: endpoint.playlistId,
          title,
          seed: endpoint.videoId,
          tab: "Mix",
        });
      return;
    }
    const collection = extraRow(n);
    if (collection?.kind === "mix") {
      out.set(collection.id, {
        id: collection.id,
        title: collection.title,
        seed: collection.cover,
        tab: "Mix",
        summary: collection.by,
      });
      return;
    }
    const v =
      n.channelRenderer ||
      n.playlistRenderer ||
      n.gridPlaylistRenderer ||
      n.lockupViewModel ||
      n.tileRenderer;
    if (!v) {
      Object.values(n).forEach(visit);
      return;
    }
    const browse =
      v.onSelectCommand?.browseEndpoint?.browseId ||
      v.navigationEndpoint?.browseEndpoint?.browseId ||
      "";
    const id =
      v.channelId || v.playlistId || v.contentId || browse.replace(/^VL/, "");
    if (typeof id !== "string" || !/^[-\w]{12,100}$/.test(id)) return;
    const title = label(v.title) || label(field(v.metadata, "title"));
    if (title && (/^(UC|PL|UU|RD|OLAK|FL)/.test(id) || v.playlistId))
      out.set(id, {
        id,
        title,
        tab: id.startsWith("UC")
          ? "Channel"
          : id.startsWith("RD")
            ? "Mix"
            : "Playlist",
        picture: avatar(v.thumbnail || v.contentImage),
        summary: [
          label(v.subscriberCountText) || label(v.shortBylineText),
          label(v.videoCountText),
        ]
          .filter(Boolean)
          .join(" · "),
      });
  }
  visit(data);
  return [...out.values()];
}

type Feedback = { title: string; token: string };
export const feedback = new WeakMap<Video, Feedback[]>();
function choices(v: any) {
  const result: Feedback[] = [];
  function visit(n: any) {
    if (!n || typeof n !== "object") return;
    const option =
      n.menuServiceItemRenderer ||
      n.listItemViewModel ||
      n.menuNavigationItemRenderer ||
      n.buttonRenderer;
    if (!option) {
      Object.values(n).forEach(visit);
      return;
    }
    const title = (
      label(option.text || option.title) ||
      String(
        option.tooltip ||
          option.accessibilityData?.accessibilityData?.label ||
          "",
      )
    ).replace(/’/g, "'");
    const token = field(option, "feedbackEndpoint")?.feedbackToken;
    const removal =
      /^(?:aus (?:dem )?wiedergabeverlauf entfernen|aus verlauf entfernen|remove from watch history)$/i.test(
        title,
      );
    if (
      typeof token === "string" &&
      token.length > 0 &&
      (removal || /^(not interested|don't recommend channel)$/i.test(title)) &&
      !result.some((r) => r.title === title)
    )
      result.push({
        title: removal ? "Remove from watch history" : title,
        token,
      });
  }
  visit(v);
  return result;
}
function topics(data: any) {
  const result = new Map<string, string>();
  const chips =
    field(data, "feedFilterChipBarRenderer")?.contents ||
    field(data, "chipCloudRenderer")?.chips ||
    [];
  for (const chip of chips) {
    const c = chip.chipCloudChipRenderer;
    const title = label(c?.text),
      token = field(c?.navigationEndpoint, "continuationCommand")?.token;
    if (title && typeof token === "string" && !c.isSelected)
      result.set(title, token);
  }
  return [...result];
}
