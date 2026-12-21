import { test, expect } from "@playwright/test";
import {
  cachedLogo,
  clearLogos,
  loadLogo,
  shortTitles,
  rememberLogo,
} from "../src/logos";
import { videos, watch, type Client, type Video } from "../src/browser";
import {
  thumbnails,
  rememberThumbnail,
  clearThumbnails,
} from "../src/thumbnails";

const channel = "UCabcdefghijklmnopqrstuv";
const logo = "https://yt3.ggpht.com/alpha";
const v: Video = {
  id: "abcdefghijk",
  channel,
  by: "Alpha",
  title: "A",
  progress: 0,
  duration: "",
  stats: "",
};
const other = { ...v, id: "12345678901" };
test.beforeEach(() => {
  clearLogos();
  clearThumbnails();
});

test("inline, watch and recommendation images prime the next lookup without mixing collaborators", async () => {
  const thumbnail = { thumbnails: [{ url: logo, width: 88 }] };
  videos({
    videoRenderer: {
      videoId: v.id,
      title: { simpleText: v.title },
      ownerText: {
        runs: [
          {
            text: v.by,
            navigationEndpoint: { browseEndpoint: { browseId: channel } },
          },
        ],
      },
      channelThumbnail: thumbnail,
    },
  });
  expect(cachedLogo({ ...v, channel: "" })).toBe(logo);
  expect(cachedLogo({ ...other, by: "@alpha" })).toBe(logo);
  expect(cachedLogo({ ...other, by: "Alpha and Beta" })).toBeUndefined();
  clearLogos();
  const owner = {
    title: { simpleText: v.by },
    navigationEndpoint: { browseEndpoint: { browseId: channel } },
    thumbnail,
  };
  const client = {
    actions: {
      execute: async () => ({
        data: {
          videoMetadataRenderer: { owner: { videoOwnerRenderer: owner } },
        },
      }),
    },
  } as unknown as Client;
  await watch(client, v.id);
  expect(cachedLogo(other)).toBe(logo);
  const pair = [logo, "https://yt3.ggpht.com/beta"];
  rememberLogo({ ...other, by: "Alpha and Beta", avatar: pair });
  expect(cachedLogo({ ...other, channel: "" })).toEqual(pair);
  expect(cachedLogo({ ...v, id: "99999999999" })).toBe(logo);
});

test("simultaneous Shorts share only same-video title lookups", async () => {
  const original = globalThis.fetch;
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    value: { hidden: false },
    configurable: true,
  });
  let calls = 0;
  globalThis.fetch = async (_, options) => {
    calls++;
    const videoId = JSON.parse(JSON.parse(String(options?.body)).body).videoId;
    const videoMetadataRenderer = {
      title: { simpleText: videoId },
      owner: {
        videoOwnerRenderer: {
          thumbnail: { thumbnails: [{ url: logo, width: 88 }] },
        },
      },
    };
    const results = {
      contents: [
        { itemSectionRenderer: { contents: [{ videoMetadataRenderer }] } },
      ],
    };
    return Response.json({
      contents: { singleColumnWatchNextResults: { results: { results } } },
    });
  };
  try {
    const open = (item: Video) =>
      loadLogo({ ...item, short: true, title: "Short" }, () => true);
    await Promise.all([open(v), open(v), open(other)]);
    expect(calls).toBe(2);
    expect(shortTitles.get(v.id)).toBe(v.id);
    expect(shortTitles.get(other.id)).toBe(other.id);
    await open(other);
    expect(calls).toBe(2);
  } finally {
    globalThis.fetch = original;
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
});
test("thumbnail choices are separate for portrait and landscape, and fall back again", () => {
  const urls = thumbnails(v.id);
  rememberThumbnail(v.id, false, urls[1]);
  expect(thumbnails(v.id)[0]).toBe(urls[1]);
  expect(thumbnails(v.id, true)[0]).toContain("oardefault.webp");
  expect(thumbnails(v.id).slice(1)).toContain(urls[0]);
  clearThumbnails();
  expect(thumbnails(v.id)).toEqual(urls);
});

test("avatar aliases and thumbnail choices expire during a long session", () => {
  const now = Date.now;
  const start = now();
  try {
    rememberLogo({ ...v, avatar: logo });
    const urls = thumbnails(v.id);
    rememberThumbnail(v.id, false, urls[1]);
    Date.now = () => start + 31 * 60000;
    expect(thumbnails(v.id)).toEqual(urls);
    expect(cachedLogo(v)).toBe(logo);
    Date.now = () => start + 8 * 86400000;
    expect(cachedLogo(v)).toBeUndefined();
  } finally {
    Date.now = now;
  }
});
