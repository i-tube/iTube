import "./launch.mjs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

import { createHash } from "node:crypto";
const { version } = JSON.parse(await readFile("package.json", "utf8"));
await writeFile("dist/version", version);
const files = [
  "/",
  "/icon.svg",
  "/manifest.webmanifest",
  "/apple.png",
  ...(await readdir("dist/assets"))
    .filter((f) => /\.(js|css)$/.test(f) && !f.startsWith("hls-"))
    .sort()
    .map((f) => "/assets/" + f),
];
const hash = createHash("sha256");
for (const file of files)
  hash.update(await readFile(file === "/" ? "dist/index.html" : "dist" + file));
await writeFile(
  "dist/sw.js",
  (await readFile("worker.js", "utf8"))
    .replace("__FILES__", JSON.stringify(files))
    .replace("__VERSION__", hash.digest("hex").slice(0, 20)),
);

// Do the CPU-intensive work in the build stage, never on a cold request.
for (const name of await readdir("dist", { recursive: true })) {
  if (!/\.(html|webmanifest|css|js|svg)$/.test(name)) continue;
  const path = "dist/" + name;
  const content = await readFile(path);
  await writeFile(
    path + ".br",
    brotliCompressSync(content, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 10 },
    }),
  );
  await writeFile(path + ".gz", gzipSync(content, { level: 9 }));
}
