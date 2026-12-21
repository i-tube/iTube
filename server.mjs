import codes from "./error-codes.json" with { type: "json" };
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { createBrotliCompress, createGzip, constants } from "node:zlib";
import { readdir, readFile } from "node:fs/promises";
import { extname } from "node:path";
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};
const version = await readFile("dist/version", "utf8");
const files = new Map();
for (const name of await readdir("dist", { recursive: true })) {
  const type = mime[extname(name)];
  if (!type) continue;
  const path = "dist/" + name;
  const identity = await readFile(path);
  const etag =
    'W/"' + createHash("sha256").update(identity).digest("base64url") + '"';
  const variants = { identity };
  if (type !== "image/png") {
    variants.br = await readFile(path + ".br");
    variants.gzip = await readFile(path + ".gz");
  }
  const cache = /^assets\/[\w-]+-[\w-]{8,}\.(js|css)$/.test(name)
    ? "public, max-age=31536000, immutable"
    : name === "sw.js"
      ? "private, no-store"
      : type === "text/html"
        ? "public, no-cache, must-revalidate"
        : type === "application/manifest+json"
          ? "public, max-age=300, must-revalidate"
          : "public, max-age=86400";
  files.set("/" + name, { type, etag, cache, variants });
}
function encoding(req, available) {
  const weights = new Map();
  for (const part of (req.headers["accept-encoding"] || "")
    .toLowerCase()
    .split(",")) {
    const [name, quality] = part.trim().split(/\s*;\s*q=/);
    weights.set(name, quality === undefined ? 1 : Number(quality));
  }
  let result = null,
    best = 0;
  for (const name of available) {
    const q = weights.get(name) ?? weights.get("*") ?? 0;
    if (q > best && q <= 1) {
      result = name;
      best = q;
    }
  }
  if (!result && !weights.has("identity") && weights.get("*") !== 0)
    return "identity";
  return result;
}
function serve(req, res, file) {
  const { type, etag, cache, variants } = file;
  const format = encoding(
    req,
    ["br", "gzip", "identity"].filter((key) => key in variants),
  );
  if (!format) return res.writeHead(406).end();
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", cache);
  res.setHeader("ETag", etag);
  if (variants.br) res.setHeader("Vary", "Accept-Encoding");
  if (format !== "identity") res.setHeader("Content-Encoding", format);
  const tags = req.headers["if-none-match"]?.split(/\s*,\s*/);
  if (
    tags?.includes(etag) ||
    tags?.includes("*") ||
    tags?.includes(etag.slice(2))
  )
    return res.writeHead(304).end();
  res.setHeader("Content-Length", variants[format].length);
  res.end(req.method === "HEAD" ? undefined : variants[format]);
}
const authenticated = new Set(
  [
    "like/like",
    "like/dislike",
    "like/removelike",
    "comment/create_comment",
    "comment/create_comment_reply",
    "comment/perform_comment_action",
    "playlist/get_add_to_playlist",
    "browse/edit_playlist",
    "feedback",
  ].map((path) => "/youtubei/v1/" + path),
);
const allowed = new Map([
  ...Array.from(authenticated, (path) => [path, "POST"]),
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

  ["/youtubei/v1/subscription/subscribe", "POST"],
  ["/youtubei/v1/subscription/unsubscribe", "POST"],
  ["/api/stats/playback", "GET"],
  ["/api/stats/watchtime", "GET"],
]);
const tv = "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/Version";
function invalidRequest(req) {
  return (
    req.method !== "POST" ||
    req.headers["x-itube"] !== "1" ||
    req.headers["content-type"] !== "application/json" ||
    !["same-origin", undefined].includes(req.headers["sec-fetch-site"])
  );
}
// A per-process ceiling also bounds log volume across ingress clients.
let windowStart = 0,
  accepted = 0;
const base = ["consent", "version", "code", "standalone", "online", "hidden"];
const playback = [
  "engine",
  "resuming",
  "paused",
  "seeking",
  "ready",
  "network",
  "mediaError",
];
function validPerformance(data) {
  const keys = [
    "consent",
    "version",
    "code",
    "prepared",
    "timing",
    "startMs",
    "apiMs",
    "stalls",
    "waitMs",
    "stallsPerMinute",
  ];
  const count = (n) => Number.isInteger(n) && n >= 0 && n <= 999;
  // Accept summaries from older tabs during a rolling update.
  if (Object.hasOwn(data, "failures")) {
    keys.push("failures", "imageHitPercent", "reused");
    if (
      !count(data.failures) ||
      typeof data.reused !== "boolean" ||
      !(
        data.imageHitPercent === null ||
        (count(data.imageHitPercent) && data.imageHitPercent <= 100)
      )
    )
      return false;
  }
  return (
    Object.keys(data).length === keys.length &&
    keys.every((k) => Object.hasOwn(data, k)) &&
    typeof data.prepared === "boolean" &&
    ["playing", "frame"].includes(data.timing) &&
    [data.startMs, data.apiMs, data.waitMs].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 600000 && n % 100 === 0,
    ) &&
    count(data.stalls) &&
    (data.stallsPerMinute === null || count(data.stallsPerMinute))
  );
}
function validReport(data) {
  if (
    !data ||
    data.consent !== true ||
    typeof data.version !== "string" ||
    !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(data.version) ||
    typeof data.code !== "string" ||
    (data.code !== "performance" && !Object.hasOwn(codes, data.code))
  )
    return false;
  if (data.code === "performance") return validPerformance(data);
  const media = Object.hasOwn(data, "engine");
  const keys = media ? [...base, ...playback] : base;
  if (
    Object.keys(data).length !== keys.length ||
    !keys.every((k) => Object.hasOwn(data, k))
  )
    return false;
  const flags = media
    ? ["standalone", "online", "hidden", "resuming", "paused", "seeking"]
    : ["standalone", "online", "hidden"];
  if (!flags.every((k) => typeof data[k] === "boolean")) return false;
  const bounded = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  return (
    !media ||
    (["hls", "native", "audio"].includes(data.engine) &&
      bounded(data.ready, 4) &&
      bounded(data.network, 3) &&
      bounded(data.mediaError, 4))
  );
}
async function diagnostics(req, res) {
  if (invalidRequest(req)) return res.writeHead(403).end();
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 1024) return res.writeHead(413).end();
    chunks.push(part);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    return res.writeHead(400).end();
  }
  if (!validReport(data)) return res.writeHead(400).end();
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now();
    accepted = 0;
  }
  if (accepted++ >= 60) return res.writeHead(429).end();
  console.log(
    JSON.stringify({
      event:
        data.code === "performance"
          ? "itube.performance"
          : "itube.client_error",
      ...data,
    }),
  );
  res.writeHead(204).end();
}
async function relay(req, res) {
  if (invalidRequest(req)) return res.writeHead(403).end();
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > 65536) return res.writeHead(413).end();
    chunks.push(part);
  }
  let input, u;
  try {
    input = JSON.parse(Buffer.concat(chunks).toString());
    u = new URL(input.url);
  } catch {
    return res.writeHead(400).end();
  }
  const { method, headers = {} } = input;
  let { body } = input;
  if (
    !headers ||
    typeof headers !== "object" ||
    (body != null && typeof body !== "string")
  )
    return res.writeHead(400).end();
  const suggestion =
    u.origin === "https://suggestqueries-clients6.youtube.com" &&
    u.pathname === "/complete/search" &&
    u.searchParams.get("ds") === "yt" &&
    u.searchParams.get("client") === "youtube";
  const script = /^\/s\/_\/kabuki\/_\/js\/[\w.,=/+-]+$/.test(u.pathname);
  if (
    (!suggestion && u.origin !== "https://www.youtube.com") ||
    u.username ||
    u.password ||
    method !== (script || suggestion ? "GET" : allowed.get(u.pathname)) ||
    !["GET", "POST"].includes(method)
  )
    return res.writeHead(403).end();
  if (
    authenticated.has(u.pathname) &&
    !/^Bearer \S+$/i.test(headers.authorization || "")
  )
    return res.writeHead(403).end();
  if (u.pathname.startsWith("/youtubei/v1/like/")) {
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return res.writeHead(400).end();
    }
    // Installed clients through 1.15.2 send the video ID as a string.
    const id =
      typeof data?.target === "string" ? data.target : data?.target?.videoId;
    if (typeof id !== "string" || !/^[-\w]{11}$/.test(id))
      return res.writeHead(403).end();
    data.target = { videoId: id };
    body = JSON.stringify(data);
  }
  if (u.pathname === "/youtubei/v1/browse/edit_playlist") {
    let data;
    try {
      data = JSON.parse(body);
    } catch {
      return res.writeHead(400).end();
    }
    const action = data?.actions?.[0];
    if (
      !/^[-\w]{2,100}$/.test(data?.playlistId || "") ||
      !Array.isArray(data.actions) ||
      data.actions.length !== 1 ||
      !(
        (action?.action === "ACTION_ADD_VIDEO" &&
          /^[-\w]{11}$/.test(action.addedVideoId || "")) ||
        (action?.action === "ACTION_REMOVE_VIDEO_BY_VIDEO_ID" &&
          /^[-\w]{11}$/.test(action.removedVideoId || ""))
      )
    )
      return res.writeHead(403).end();
  }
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
  // Avoid compression of credential responses and transformations at the edge.
  const credentials = u.pathname.startsWith("/o/oauth2/");
  if (credentials)
    res.setHeader("Cache-Control", "private, no-store, no-transform");
  const format = encoding(
    req,
    credentials ? ["identity"] : ["br", "gzip", "identity"],
  );
  if (!format) return res.writeHead(406).end();
  const controller = new AbortController();
  res.once("close", () => controller.abort());
  const r = await fetch(u, {
    method,
    headers: upstream,
    body: method === "POST" ? body : undefined,
    redirect: "error",
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
  });
  res.statusCode = r.status;
  res.setHeader("Content-Type", "application/json");
  if (!r.body) return res.end();
  res.setHeader("Vary", "Accept-Encoding");
  if (format === "identity") return pipeline(r.body, res);
  res.setHeader("Content-Encoding", format);
  const compress =
    format === "br"
      ? createBrotliCompress({
          params: { [constants.BROTLI_PARAM_QUALITY]: 3 },
        })
      : createGzip({ level: 3 });
  await pipeline(r.body, compress, res);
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
    const path = req.url.split("?", 1)[0];
    if (req.url === "/diagnostics") return await diagnostics(req, res);
    if (path === "/relay" && req.url === path) return await relay(req, res);
    if (path === "/") res.setHeader("X-iTube-Version", version);
    const file = files.get(path === "/" ? "/index.html" : path);
    if (!file || !["GET", "HEAD"].includes(req.method))
      return res.writeHead(404).end();
    serve(req, res, file);
  } catch {
    if (res.headersSent || res.destroyed) return res.destroy();
    res.removeHeader("Content-Encoding");
    res.writeHead(502).end();
  }
}).listen(Number(process.env.PORT || 8080), process.env.HOST || "127.0.0.1");
