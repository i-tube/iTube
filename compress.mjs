import { readdir, readFile, writeFile } from "node:fs/promises";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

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
