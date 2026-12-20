import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};
const allowed = new Map([
  ["/tv", "GET"],
  ["/sw.js_data", "GET"],
  ["/o/oauth2/device/code", "POST"],
  ["/o/oauth2/token", "POST"],
  ["/youtubei/v1/browse", "POST"],
  ["/youtubei/v1/account/accounts_list", "POST"],
  ["/youtubei/v1/reel/reel_watch_sequence", "POST"],
  ["/youtubei/v1/player", "POST"],
  ["/youtubei/v1/search", "POST"],
  ["/youtubei/v1/next", "POST"],
  ["/youtubei/v1/like/like", "POST"],
  ["/youtubei/v1/like/dislike", "POST"],
  ["/youtubei/v1/like/removelike", "POST"],
  ["/youtubei/v1/subscription/subscribe", "POST"],
  ["/youtubei/v1/subscription/unsubscribe", "POST"],
  ["/api/stats/playback", "GET"],
  ["/api/stats/watchtime", "GET"],
]);
const tv = "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version";
async function relay(req, res) {
  if (
    req.method !== "POST" ||
    req.headers["x-itube"] !== "1" ||
    req.headers["content-type"] !== "application/json" ||
    !["same-origin", undefined].includes(req.headers["sec-fetch-site"])
  )
    return res.writeHead(403).end();
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 65536) return res.writeHead(413).end();
    chunks.push(part);
  }
  const { url, method, headers, body } = JSON.parse(
    Buffer.concat(chunks).toString(),
  );
  const u = new URL(url);
  const script = /^\/s\/_\/kabuki\/_\/js\/[\w.,=/+-]+$/.test(u.pathname);
  if (
    u.origin !== "https://www.youtube.com" ||
    u.username ||
    u.password ||
    method !== (script ? "GET" : allowed.get(u.pathname)) ||
    !["GET", "POST"].includes(method)
  )
    return res.writeHead(403).end();
  const upstream = new Headers({
    "accept-language": "en-US",
    "user-agent": tv,
  });
  if (u.pathname === "/sw.js_data")
    upstream.set(
      "user-agent",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
    );
  if (method === "POST") upstream.set("content-type", "application/json");
  if (
    u.pathname.startsWith("/youtubei/") ||
    u.pathname.startsWith("/api/stats/")
  ) {
    for (const key of [
      "authorization",
      "x-youtube-client-name",
      "x-youtube-client-version",
      "x-goog-visitor-id",
      "user-agent",
    ]) {
      if (headers[key]) upstream.set(key, headers[key]);
    }
    if (headers["x-youtube-client-name"] === "7")
      upstream.set("user-agent", tv);
  }
  const r = await fetch(u, {
    method,
    headers: upstream,
    body: method === "POST" ? body : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  res.writeHead(r.status, { "content-type": "application/json" });
  res.end(Buffer.from(await r.arrayBuffer()));
}
createServer(async (req, res) => {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; connect-src 'self' https://sponsor.ajay.app https://*.googlevideo.com; worker-src 'self' blob:; img-src 'self' https://dearrow-thumb.ajay.app https://i.ytimg.com https://yt3.ggpht.com https://yt3.googleusercontent.com; media-src blob: https://*.googlevideo.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  );
  try {
    if (req.url === "/relay") return await relay(req, res);
    const file = req.url === "/" ? "/index.html" : req.url;
    if (
      req.method !== "GET" ||
      !/^\/(assets\/)?[\w-]+\.[a-z]+$/.test(file) ||
      !Object.hasOwn(mime, extname(file))
    )
      return res.writeHead(404).end();
    const data = await readFile("dist" + file);
    res.writeHead(200, { "content-type": mime[extname(file)] }).end(data);
  } catch {
    res.writeHead(req.url === "/relay" ? 502 : 404).end();
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || "127.0.0.1");
