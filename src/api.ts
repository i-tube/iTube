export type Clip = {
  id: string;
  title: string;
  channel?: string;
  channelId?: string;
  views?: string;
  duration?: string;
  live?: boolean;
};
export type Page = {
  items: Clip[];
  token: string;
  kind: string;
  channel: string;
  empty: string;
};
export type Position = { t?: number; d?: number; p?: number };
export type Stream = Clip & {
  hls?: string;
  video?: string;
  audio?: string;
  track?: string;
  resume?: Position;
};
export const valid = (id: string) => /^[\w-]{11}$/.test(id);
export async function get<T>(
  url: string,
  signal: AbortSignal,
  html = false,
): Promise<T> {
  const response = await fetch(url, {
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw Error("Request failed (" + response.status + ").");
  if (!html && !response.headers.get("content-type")?.includes("json"))
    throw Error("Your session may have expired. Reload to sign in.");
  return html ? ((await response.text()) as T) : response.json();
}
// Read only text and identifiers out of an inert template. Never insert server markup into the page.
export function parse(
  text: string,
  kind: string,
  channel = "",
  next = "",
): Page {
  const tpl = document.createElement("template");
  tpl.innerHTML = text;
  const doc = tpl.content;
  const items: Clip[] = [];
  for (const a of doc.querySelectorAll<HTMLAnchorElement>("a.card[href]")) {
    const id =
      new URL(a.getAttribute("href")!, location.origin).searchParams.get(
        "id",
      ) || "";
    if (!valid(id)) continue;
    const [by, ...stats] = (a.querySelector(".c")?.textContent || "").split(
      " · ",
    );
    items.push({
      id,
      title: a.querySelector(".t")?.textContent || "Untitled",
      duration: a.querySelector(".dur")?.textContent || "",
      live: !!a.querySelector(".live"),
      channel: a.dataset.channelName || by,
      channelId: a.dataset.channel,
      views: stats.join(" · "),
    });
  }
  const more = doc.querySelector<HTMLElement>("#more")?.dataset;
  return {
    items,
    token: next || more?.token || "",
    kind: more?.kind || kind,
    channel: more?.channel || channel,
    empty: doc.querySelector(".empty")?.textContent || "No videos found.",
  };
}
export async function loadPage(
  route: string,
  arg: string,
  signal: AbortSignal,
  prev?: Page,
) {
  if (prev) {
    const params = new URLSearchParams({ kind: prev.kind, token: prev.token });
    if (prev.channel) params.set("channel", prev.channel);
    const result = await get<{ html: string; token?: string; error?: string }>(
      "/api/more?" + params,
      signal,
    );
    if (result.error) throw Error("Could not load more videos.");
    return parse(result.html, prev.kind, prev.channel, result.token);
  }
  const url =
    route === "search"
      ? "/search?q=" + encodeURIComponent(arg)
      : route === "channel"
        ? "/channel?id=" + encodeURIComponent(arg)
        : route === "home"
          ? "/feed"
          : "/" + route;
  return parse(
    await get<string>(url, signal, true),
    route,
    route === "channel" ? arg : "",
  );
}
export function local(id: string): Position | undefined {
  try {
    return JSON.parse(localStorage.getItem("pos:" + id) || "null");
  } catch {
    return;
  }
}
export function ratio(pos?: Position) {
  return pos?.t && pos.d ? pos.t / pos.d : (pos?.p || 0) / 100;
}
