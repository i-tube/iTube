import { test, expect } from "@playwright/test";
test("relay rejects media, foreign hosts, unexpected methods and missing CSRF header", async ({
  request,
}) => {
  for (const url of [
    "https://example.com/tv",
    "https://rr.googlevideo.com/videoplayback",
    "https://www.youtube.com/o/oauth2/token",
  ]) {
    const r = await request.post("/relay", {
      headers: { "x-itube": "1" },
      data: { url, method: "GET", headers: {} },
    });
    expect(r.status()).toBe(403);
  }
  expect((await request.post("/relay", { data: {} })).status()).toBe(403);
});
test("browser loads authenticated TV feed and points video at CDN", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        access_token: "test",
        refresh_token: "dummy",
        expiry_date: "2099-01-01",
      }),
    );
    HTMLMediaElement.prototype.canPlayType = () => "probably";
  });
  let signed = false,
    anonymous = false;
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url, body, headers } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    const req = JSON.parse(body);
    if (req.browseId) {
      signed =
        headers.authorization === "Bearer test" &&
        req.context.client.clientName === "TVHTML5";
      return r.fulfill({
        json: {
          contents: [
            {
              tileRenderer: {
                onSelectCommand: { watchEndpoint: { videoId: "abcdefghijk" } },
                metadata: {
                  tileMetadataRenderer: {
                    title: { simpleText: "Ocean sunset" },
                  },
                },
              },
            },
          ],
        },
      });
    }
    if (req.context.client.clientName === "VISIONOS")
      anonymous = !headers.authorization;
    return r.fulfill({
      json: {
        playabilityStatus: { status: "OK" },
        videoDetails: { videoId: "abcdefghijk", title: "Ocean sunset" },
        streamingData: {
          formats: [],
          adaptiveFormats: [],
          hlsManifestUrl: "https://test.googlevideo.com/stream.m3u8",
        },
      },
    });
  });
  await page.goto("/");
  await page.getByText("Ocean sunset").click({ timeout: 4000 });
  expect(signed).toBe(true);
  await expect(page.locator("video")).toHaveAttribute(
    "src",
    "https://test.googlevideo.com/stream.m3u8",
  );
  expect(anonymous).toBe(true);
});
for (const mode of ["clipboard blocked", "popup blocked", "normal"]) {
  test("activation keeps iTube open, " + mode, async ({ page }) => {
    const blocked = mode === "clipboard blocked";
    if (mode === "popup blocked")
      await page.addInitScript(() => {
        window.open = () => null;
      });
    let issued = 0,
      approved = false;
    await page.addInitScript((blocked) => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            if (blocked) throw Error();
            sessionStorage.setItem("test-copy", text);
          },
        },
      });
    }, blocked);
    await page.route("https://**/*", (r) => r.abort());
    await page
      .context()
      .route("https://www.google.com/device", (r) =>
        r.fulfill({ contentType: "text/html", body: "Approve" }),
      );
    await page.route("**/relay", (r) => {
      const { url } = r.request().postDataJSON();
      const path = new URL(url).pathname;
      if (path === "/sw.js_data")
        return r.fulfill({
          body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
        });
      if (path === "/tv")
        return r.fulfill({
          body: '<script id="base-js" src="/s/_/kabuki/_/js/test"></script>',
        });
      if (path.startsWith("/s/"))
        return r.fulfill({ body: 'clientId:"test",clientSecret:"fixture"' });
      if (path.endsWith("/code")) {
        issued++;
        return r.fulfill({
          json: {
            user_code: "TEST-CODE",
            device_code: "grant",
            interval: 1,
            expires_in: 300,
            verification_url: "https://www.google.com/device",
          },
        });
      }
      if (path.endsWith("/token"))
        return r.fulfill({
          json: approved
            ? {
                access_token: "test",
                refresh_token: "fixture",
                expires_in: 600,
              }
            : { error: "authorization_pending" },
        });
      return r.fulfill({ json: { contents: [] } });
    });
    await page.goto("/");
    await page.getByText("Sign in to YouTube").click();

    const opened = page.context().waitForEvent("page", { timeout: 5000 });
    await page.getByText("Copy code and open Google").click({ timeout: 3000 });
    if (blocked) await page.getByText("Continue to Google").click();
    if (mode === "popup blocked")
      await page.getByText("Code copied · Open Google").click();
    const google = await opened;
    await expect(google).toHaveURL("https://www.google.com/device");
    expect(await google.evaluate(() => window.opener === null)).toBe(true);
    await expect(page).toHaveURL("/");
    if (blocked) {
      await google.close();
      await page.reload();
    }
    approved = true;
    await expect(
      page.getByText("Subscriptions", { exact: true }),
    ).toBeVisible();
    if (!blocked) await google.close();
    await expect(page).toHaveURL("/");
    expect(issued).toBe(1);
    expect(
      await page.evaluate(() => sessionStorage.getItem("itube-activation")),
    ).toBeNull();
    if (!blocked)
      expect(
        await page.evaluate(() => sessionStorage.getItem("test-copy")),
      ).toBe("TEST-CODE");
  });
}

import type { Page } from "@playwright/test";
async function fixture(page: Page, mode: string) {
  await page.addInitScript((mode) => {
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        access_token: "test",
        refresh_token: "dummy",
        expiry_date: "2099-01-01",
      }),
    );
    localStorage.setItem("itube:skip", JSON.stringify(mode));
    const m = HTMLMediaElement.prototype;
    m.canPlayType = () => "probably";
    Object.defineProperty(m, "src", {
      set(value) {
        this.setAttribute("data-stream", value);
      },
    });
    Object.defineProperty(m, "duration", {
      get() {
        return 200;
      },
    });
    Object.defineProperty(m, "paused", {
      get() {
        return false;
      },
    });
    Object.defineProperty(m, "currentTime", {
      get() {
        return Number(this.dataset.time || 0);
      },
      set(value) {
        this.dataset.time = value;
      },
    });
    m.play = async function () {
      this.dispatchEvent(new Event("playing"));
    };
  }, mode);
  const stats = { lookups: 0, writes: 0, feed: 0, more: 0 };
  await page.route("https://**/*", (r) => r.abort());
  await page.route("https://sponsor.ajay.app/**", (r) => {
    stats.lookups++;
    expect(r.request().url()).toMatch(
      /\/skipSegments\/[0-9a-f]{4}\?category=sponsor$/,
    );
    expect(r.request().headers().authorization).toBeUndefined();
    return r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: [
        {
          videoID: "12345678901",
          segments: [
            { category: "sponsor", actionType: "skip", segment: [0, 80] },
          ],
        },
        {
          videoID: "abcdefghijk",
          segments: [
            { category: "intro", actionType: "skip", segment: [0, 8] },
            { category: "sponsor", actionType: "skip", segment: [10, 20] },
            { category: "sponsor", actionType: "skip", segment: [18, 24] },
          ],
        },
      ],
    });
  });
  await page.route("**/relay", (r) => {
    const { url, body, headers } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (url.includes("/api/stats/")) {
      expect(headers.authorization).toBe("Bearer test");
      stats.writes++;
      return r.fulfill({ status: 204 });
    }
    const req = JSON.parse(body);
    if (url.includes("/browse")) {
      stats.feed++;
      const tile = {
        videoRenderer: {
          title: { simpleText: "Ocean sunset" },
          videoId: "abcdefghijk",
          ownerText: { simpleText: "Blue" },
        },
      };
      if (req.continuation) {
        stats.more++;
        return r.fulfill({
          json: {
            contents: [
              tile,
              {
                videoRenderer: {
                  title: { simpleText: "Lake" },
                  videoId: "12345678901",
                },
              },
            ],
          },
        });
      }
      return r.fulfill({
        json: {
          contents: [tile],
          continuations: [{ nextContinuationData: { continuation: "next" } }],
        },
      });
    }
    if (url.includes("/next")) return r.fulfill({ json: { contents: [] } });
    return r.fulfill({
      json: {
        playabilityStatus: { status: "OK" },
        playbackTracking: {
          videostatsWatchtimeUrl: {
            baseUrl: "https://s.youtube.com/api/stats/watchtime",
          },
          videostatsPlaybackUrl: {
            baseUrl: "https://s.youtube.com/api/stats/playback",
          },
        },
        videoDetails: { videoId: "abcdefghijk", title: "Ocean sunset" },
        streamingData: {
          formats: [],
          adaptiveFormats: [],
          hlsManifestUrl: "https://test.googlevideo.com/stream.m3u8",
        },
      },
    });
  });
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(2);
  expect(stats.more).toBe(1);
  await page.getByText("Ocean sunset").click();
  const video = page.locator("video");
  await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  if (mode !== "Off") {
    await page.getByLabel("Playback settings").click();
    await expect(
      page.getByText("1 sponsor segment", { exact: true }),
    ).toBeVisible();
    await page.getByLabel("Close", { exact: true }).click();
  }
  const tick = (t: number) =>
    video.evaluate((v: HTMLVideoElement, t) => {
      v.currentTime = t;
      v.dispatchEvent(new Event("timeupdate"));
      return v.currentTime;
    }, t);
  return { tick, stats };
}
test("Auto merges sponsors, ignores intros, supports undo and keeps playback alive", async ({
  page,
}) => {
  const { tick, stats } = await fixture(page, "Auto");
  expect(await tick(3)).toBe(3);
  expect(await tick(11)).toBe(24);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await tick(12)).toBe(12);
  const original = await page.locator("video").elementHandle();
  await page.getByLabel("Minimize").click();
  await page.getByLabel("Expand player").click();
  expect(await original!.evaluate((v) => v.isConnected)).toBe(true);
  expect(stats.feed).toBe(2);
});
test("Ask requires a tap and Off prevents lookups", async ({ page }) => {
  const { tick, stats } = await fixture(page, "Ask");
  expect(await tick(12)).toBe(12);
  await page.getByText("Skip sponsor", { exact: true }).click();
  await expect(page.locator("video")).toHaveAttribute("data-time", "24");
  await page.getByLabel("Playback settings").click();
  await page
    .getByRole("combobox", { name: "SponsorBlock" })
    .selectOption("Off");
  await page.getByLabel("Close", { exact: true }).click();
  expect(await tick(13)).toBe(13);
  expect(stats.lookups).toBe(1);
});
test("Off sends no sponsor requests and playback reports watch progress", async ({
  page,
}) => {
  const { tick, stats } = await fixture(page, "Off");
  for (let t = 1; t <= 12; t++) expect(await tick(t)).toBe(t);
  await expect.poll(() => stats.writes).toBe(2);
  expect(stats.lookups).toBe(0);
  await page.getByText("Save", { exact: true }).click();
  await page.getByLabel("Minimize").click();
  await page.getByRole("button", { name: "You", exact: true }).click();
  await expect(page.locator("article")).toHaveCount(1);
});

test("migrates the tab grant, restores after a cold open and clears on logout", async ({
  page,
  context,
}) => {
  let refreshes = 0,
    offline = false,
    lookups = 0;
  const channel = "UCabcdefghijklmnopqrstuv";
  const logo = "https://yt3.ggpht.com/example";
  await context.route("https://**/*", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><rect width="88" height="88" fill="red"/></svg>',
    }),
  );
  await context.route("**/relay", (r) => {
    const { url, headers, body } = r.request().postDataJSON();
    const path = new URL(url).pathname;
    if (offline) return r.fulfill({ status: 503 });
    if (path === "/sw.js_data")
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (path === "/tv")
      return r.fulfill({
        body: '<script id="base-js" src="/s/_/kabuki/_/js/test"></script>',
      });
    if (path.startsWith("/s/"))
      return r.fulfill({ body: 'clientId:"test",clientSecret:"fixture"' });
    if (path.endsWith("/token")) {
      expect(JSON.parse(body).grant_type).toBe("refresh_token");
      refreshes++;
      return r.fulfill({
        json: { access_token: "refreshed", expires_in: 3600 },
      });
    }
    if (path.endsWith("/next")) {
      lookups++;
      expect(headers.authorization).toBeUndefined();
      expect(new URL(url).searchParams.get("fields")).toContain("thumbnail");
      const owner = {
        thumbnail: { thumbnails: [{ url: logo, width: 88 }] },
        navigationEndpoint: { browseEndpoint: { browseId: channel } },
      };
      const metadata = {
        videoMetadataRenderer: { owner: { videoOwnerRenderer: owner } },
      };
      const results = {
        contents: [{ itemSectionRenderer: { contents: [metadata] } }],
      };
      return r.fulfill({
        json: {
          contents: { singleColumnWatchNextResults: { results: { results } } },
        },
      });
    }
    expect(path).toBe("/youtubei/v1/browse");
    expect(headers.authorization).toBe("Bearer refreshed");
    const contents = ["abcdefghijk", "12345678901"].map((videoId) => ({
      videoRenderer: {
        title: { simpleText: videoId },
        videoId,
        ownerText: {
          runs: [
            {
              text: "Blue",
              navigationEndpoint: { browseEndpoint: { browseId: channel } },
            },
          ],
        },
      },
    }));
    return r.fulfill({ json: { contents } });
  });
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        access_token: "expired",
        refresh_token: "fixture-refresh",
        expiry_date: "2020-01-01",
      }),
    ),
  );
  await page.goto("/");
  await expect(page.locator(".avatar img")).toHaveCount(2);
  expect(lookups).toBe(1);
  expect(
    await page.evaluate(() => sessionStorage.getItem("itube-session")),
  ).toBeNull();
  await page.close();
  offline = true;
  const reopened = await context.newPage();
  await reopened.goto("/");
  await expect(reopened.getByText("Retry saved sign-in")).toBeVisible();
  offline = false;
  await reopened.getByText("Retry saved sign-in").click();
  await expect(reopened.locator(".avatar img")).toHaveCount(2);
  expect(lookups).toBe(1);
  expect(refreshes).toBe(1);
  await reopened.getByLabel("Settings").click();
  await reopened.getByText("Sign out of YouTube on this device").click();
  await expect(reopened.getByText("Sign in to YouTube")).toBeVisible();
  await reopened.reload();
  await expect(reopened.getByText("Sign in to YouTube")).toBeVisible();
});
