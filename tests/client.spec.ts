import { test, expect } from "@playwright/test";
const card =
  '<a class="card" href="/watch?id=abcdef12345"><img src="/trap"><div class="t">A day on the coast</div><div class="c">Blue · 100 views</div><span class="dur">8:21</span></a>';
test.beforeEach(async ({ page }) => {
  await page.route("**/feed", (r) =>
    r.fulfill({
      body: card + '<div id="more" data-kind="home" data-token="next"></div>',
    }),
  );
  await page.route("**/api/thumb**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect fill="skyblue" width="640" height="360"/></svg>',
    }),
  );
  await page.route("**/api/related**", (r) =>
    r.fulfill({ json: { videos: [] } }),
  );
  await page.route("**/api/play**", (r) =>
    r.fulfill({
      json: r.request().url().includes("muxed")
        ? { video: "/api/media/secret/video" }
        : { hls: "/api/hls/master?tok=secret" },
    }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "vendor", {
      value: location.search === "?mse" ? "Google Inc." : "Apple Computer, Inc.",
      configurable:true,
    });
    const m = HTMLMediaElement.prototype;
    m.canPlayType = () => "probably";
    Object.defineProperty(m, "src", {
      set(value) {
        this.dataset.url = value;
      },
    });
    m.play = async function () {
      this.dispatchEvent(new Event("playing"));
    };
  });
});
test("navigation cancels pagination, native HLS falls back and diagnostics are redacted", async ({
  page,
}) => {
  const logs: string[] = [],
    requests: string[] = [];
  await page.route("**/api/log", (r) => {
    logs.push(r.request().postData()!);
    return r.fulfill({ body: "" });
  });
  page.on("request", (r) => requests.push(r.url()));
  await page.addInitScript(() => {
    const orig = window.fetch;
    window.fetch = (url, init) => {
      if (String(url).includes("/api/more")) {
        document.body.dataset.more = "loading";
        init?.signal?.addEventListener(
          "abort",
          () => (document.body.dataset.more = "aborted"),
        );
        return new Promise(() => {});
      }
      return orig(url, init);
    };
  });
  await page.goto("/");
  await expect(page.locator("body")).toHaveAttribute("data-more", "loading");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await page.getByText("A day on the coast").click();
  await expect(page.locator("body")).toHaveAttribute("data-more", "aborted");
  const video = page.locator("video");
  await expect(video).toHaveAttribute("data-url", "/api/hls/master?tok=secret");
  await page.getByLabel("Diagnostics").click();
  await expect(page.getByText(/native-hls/)).toBeVisible();
  await video.evaluate((v) => {
    Object.defineProperty(v, "error", { value: { code: 3 } });
    v.dispatchEvent(new Event("error"));
  });
  await expect(video).toHaveAttribute("data-url", "/api/media/secret/video");
  await expect.poll(() => logs.length).toBeGreaterThan(1);
  expect(logs.join("")).not.toMatch(/secret|abcdef12345|coast|\/api/);
  expect(requests.join("")).not.toMatch(/\/trap|assets\/hls-/);
});
test("tap to start and reject split tracks", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = async function () {
      throw new DOMException("", "NotAllowedError");
    };
  });
  await page.goto("/#watch/abcdef12345");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.route("**/api/play**", (r) =>
    r.fulfill({
      json: { video: "/api/media/a/video", audio: "/api/media/a/audio" },
    }),
  );
  await page.reload();
  await expect(page.getByRole("alert")).toBeVisible();
});
test("pagination deduplicates cards and saved items persist", async ({
  page,
}) => {
  await page.route("**/api/more**", (r) =>
    r.fulfill({
      json: {
        html:
          card +
          card.replace("abcdef12345", "abcdef12346").replace("coast", "lake"),
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(2);
  await page.getByLabel("Save video").first().click();
  await page.getByRole("link", { name: "Saved" }).click();
  await page.reload();
  await expect(page.locator("article")).toHaveCount(1);
});
test("loads hls.js on Chromium and requests the master playlist", async ({
  page,
}) => {
  await page.route("**/api/hls/master**", (r) =>
    r.fulfill({ body: "#EXTM3U\n#EXT-X-ENDLIST" }),
  );
  const manifest = page.waitForRequest("**/api/hls/master**", {
    timeout: 5000,
  });
  await page.goto("/?mse#watch/abcdef12345");
  await manifest;
});
