import { test, expect } from "@playwright/test";
import { resolveStream } from "../src/preparedStream";
import { offer, readyShort, type WarmVideo } from "../src/handoff";
test("1.29 · a player and preview share one retry after a failed preload", async () => {
  let requests = 0;
  let entry = {
    expires: Infinity,
    stream: Promise.reject<{ url: string }>(Error("unavailable")),
  };
  const start = () =>
    resolveStream(
      () => entry,
      () => {
        requests++;
        return (entry = {
          expires: Infinity,
          stream: Promise.resolve({ url: "replacement" }),
        });
      },
    );
  const streams = await Promise.all([start(), start(), start()]);
  expect(requests).toBe(1);
  expect(streams.map((s) => s.url)).toEqual([
    "replacement",
    "replacement",
    "replacement",
  ]);
  expect((await start()).prepared).toBe(true);
});
test("1.29 · never animate a stale or ended Short", () => {
  const video = {
    readyState: 2,
    ended: false,
    pause() {},
    load() {},
    removeAttribute() {},
  };
  const slot = {
    kind: "short",
    deadline: Infinity,
    video,
  } as unknown as WarmVideo;
  const release = offer("clip", slot);
  expect(readyShort("clip")).toBe(video);
  slot.deadline = Date.now() - 1;
  expect(readyShort("clip")).toBeUndefined();
  slot.deadline = Infinity;
  video.ended = true;
  expect(readyShort("clip")).toBeUndefined();
  release();
});
