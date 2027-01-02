import { test, expect } from "@playwright/test";
test("relay rejects media, foreign hosts, unexpected methods and missing CSRF header", async ({
  request,
}) => {
  for (const url of [
    "https://example.com/tv",
    "https://suggestqueries-clients6.youtube.com/complete/search?client=youtube&ds=web",
    "https://suggestqueries-clients6.youtube.com/tv?client=youtube&ds=yt",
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
    localStorage.setItem("itube-guest", "1"); // Legacy preference must not hide a saved session.
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        profile: "00000000-0000-4000-8000-000000000001",
        access_token: "test",
        refresh_token: "dummy",
        expiry_date: "2099-01-01",
      }),
    );
    HTMLMediaElement.prototype.canPlayType = () => "probably";
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.addInitScript(() => {
    new MutationObserver((records) => {
      for (const entry of records)
        for (const n of entry.addedNodes)
          if (
            n instanceof Element &&
            (n.matches(".welcome") || n.querySelector(".welcome"))
          )
            document.documentElement.dataset.flashed = "yes";
    }).observe(document, { subtree: true, childList: true });
  });
  let signed = false,
    anonymous = false;
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", async (r) => {
    await gate;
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
  await expect(page.locator("#launch")).toBeVisible();
  expect(
    await page
      .locator("#launch svg")
      .evaluate((el) => el.getAnimations().length),
  ).toBeGreaterThan(0);
  release();
  await expect(page.getByLabel("Refresh", { exact: true })).toBeVisible();
  await expect(page.locator("#launch")).toBeHidden();
  expect(await page.locator("html").getAttribute("data-flashed")).toBeNull();
  await page.getByText("Ocean sunset").click({ timeout: 4000 });
  expect(signed).toBe(true);
  await expect(page.locator("video")).toHaveAttribute(
    "src",
    "https://test.googlevideo.com/stream.m3u8",
  );
  expect(anonymous).toBe(true);
});
test.describe("device sign-in", () => {
  // WebKit can route requests through the service worker before Playwright
  // sees them. Keep device authorization entirely on the fixture relay.
  test.use({ serviceWorkers: "block" });
  for (const mode of [
    "clipboard blocked",
    "popup blocked",
    "normal",
    "replacement",
    "resume",
    "expired",
  ]) {
    test("activation keeps iTube open, " + mode, async ({ page }) => {
      const blocked = mode === "clipboard blocked";
      if (mode === "popup blocked")
        await page.addInitScript(() => {
          window.open = () => null;
        });
      const polls: string[] = [];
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
              user_code: issued === 1 ? "TEST-CODE" : "SECOND-CODE",
              device_code: "grant" + issued,
              interval: 1,
              expires_in: 300,
              verification_url: "https://www.google.com/device",
            },
          });
        }
        if (path.endsWith("/token")) {
          const { code } = JSON.parse(r.request().postDataJSON().body);
          polls.push(code);
          if (mode === "expired" && code === "grant1")
            return r.fulfill({ json: { error: "expired_token" } });
          return r.fulfill({
            json: approved
              ? {
                  access_token: "test",
                  refresh_token: "fixture",
                  expires_in: 600,
                }
              : { error: "authorization_pending" },
          });
        }
        return r.fulfill({ json: { contents: [] } });
      });
      await page.goto("/");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.getByText("Sign in to YouTube").click();

      await expect(page.getByText("TEST-CODE")).toBeVisible();
      const opened = page.context().waitForEvent("page", { timeout: 5000 });
      await page
        .getByText("Copy code and open Google")
        .click({ timeout: 3000 });
      if (blocked) await page.getByText("Continue to Google").click();
      if (mode === "popup blocked")
        await page.getByText("Code copied · Open Google").click();
      const google = await opened;
      await expect(google).toHaveURL("https://www.google.com/device");
      expect(await google.evaluate(() => window.opener === null)).toBe(true);
      await expect(page).toHaveURL("/");
      await google.close();
      await page.bringToFront();
      if (blocked) {
        await page.reload();
      }
      await expect(
        page.getByText("Waiting for Google approval…"),
      ).toBeVisible();
      await expect(page.getByText("TEST-CODE")).toHaveCount(0);
      await expect(page.locator("a[href*=google]")).toHaveCount(0);
      const replace = mode === "replacement" || mode === "expired";
      if (replace) {
        if (mode === "expired")
          await expect(page.getByText(/This code has expired/)).toBeVisible();
        await page.getByRole("button", { name: "Get a new code" }).click();
        await expect(page.getByText("SECOND-CODE")).toBeVisible();
        polls.length = 0;
        const second = page.context().waitForEvent("page");
        await page.getByText("Copy code and open Google").click();
        await (await second).close();
      }
      if (mode === "resume") {
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", {
            value: true,
            configurable: true,
          });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await page.waitForTimeout(1200);
        expect(polls).toEqual([]);
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", {
            value: false,
            configurable: true,
          });
          document.dispatchEvent(new Event("visibilitychange"));
          window.dispatchEvent(new Event("pageshow"));
          window.dispatchEvent(new Event("focus"));
        });
        await expect.poll(() => polls.length).toBe(1);
      }
      approved = true;
      await expect(
        page
          .getByRole("navigation")
          .getByRole("button", { name: "Subscriptions" }),
      ).toBeVisible();
      await expect(page).toHaveURL("/");
      expect(issued).toBe(replace ? 2 : 1);
      if (replace) expect([...new Set(polls)]).toEqual(["grant2"]);
      if (mode === "resume") expect(polls).toEqual(["grant1", "grant1"]);
      expect(
        await page.evaluate(() => sessionStorage.getItem("itube-activation")),
      ).toBeNull();
      if (!blocked)
        expect(
          await page.evaluate(() => sessionStorage.getItem("test-copy")),
        ).toBe(replace ? "SECOND-CODE" : "TEST-CODE");
    });
  }
});
import type { Page } from "@playwright/test";
async function fixture(
  page: Page,
  mode: string,
  advanced = false,
  preview = "Intro 0:34",
  openVideo = true,
  statsExamples?: [string, string][],
) {
  await page.addInitScript((mode) => {
    if (!sessionStorage.getItem("test-relaunch"))
      sessionStorage.setItem(
        "itube-session",
        JSON.stringify({
          profile: "00000000-0000-4000-8000-000000000001",
          access_token: "test",
          refresh_token: "dummy",
          expiry_date: "2099-01-01",
        }),
      );
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:skip",
      JSON.stringify(mode),
    );
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:rules",
      JSON.stringify({ intro: "Off" }),
    );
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
  const stats = { posts: 0, lookups: 0, writes: 0, feed: 0, more: 0 };
  await page.route("https://**/*", (r) => r.abort());
  await page.route("https://yt3.ggpht.com/preview", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><circle cx="44" cy="44" r="44" fill="blue"/></svg>',
    }),
  );
  await page.route("https://sponsor.ajay.app/api/skipSegments/**", (r) => {
    stats.lookups++;
    expect(r.request().url()).toMatch(
      /\/skipSegments\/[0-9a-f]{4}\?category=sponsor&/,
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
            { category: "poi_highlight", actionType: "poi", segment: [48, 48] },
            ...(advanced
              ? [
                  {
                    category: "selfpromo",
                    actionType: "skip",
                    segment: [60, 69],
                  },
                ]
              : []),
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
    if (url.includes("/comment/create_comment")) {
      stats.posts++;
      expect(req.commentText).toBe("Test comment");
      expect(headers.authorization).toBe("Bearer test");
      return r.fulfill({ json: { actions: [{ createCommentAction: {} }] } });
    }
    if (url.includes("/browse")) {
      stats.feed++;
      const tile = {
        videoRenderer: {
          title: { simpleText: "Ocean sunset" },
          videoId: "abcdefghijk",
          ownerText: { simpleText: "Blue" },
        },
      };
      if (statsExamples) {
        Object.assign(tile.videoRenderer, {
          lengthText: { simpleText: "8:00" },
          viewCountText: { simpleText: statsExamples[0][0] },
          publishedTimeText: { simpleText: statsExamples[0][1] },
        });
      }
      if (req.continuation) {
        stats.more++;
        return r.fulfill({
          json: {
            contents: [
              tile,
              {
                videoRenderer: {
                  ...(statsExamples
                    ? {
                        lengthText: { simpleText: "6:30" },
                        viewCountText: { simpleText: statsExamples[1][0] },
                        publishedTimeText: { simpleText: statsExamples[1][1] },
                      }
                    : {}),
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
    if (url.includes("/next") && req.continuation) {
      const comment = (id: string, text: string) => ({
        commentRenderer: {
          commentId: id,
          authorIsChannelOwner: id === "b",
          authorText: { simpleText: "@viewer" },
          contentText: { simpleText: text },
          voteCount: { simpleText: "25" },
        },
      });
      const top = {
        commentRenderer: {
          ...comment("parent", "Intro 0:34").commentRenderer,
          actionButtons: {
            commentActionButtonsRenderer: {
              likeButton: {
                toggleButtonRenderer: {
                  defaultServiceEndpoint: {
                    performCommentActionEndpoint: { action: "testLike" },
                  },
                },
              },
              replyButton: {
                createCommentReplyEndpoint: { createReplyParams: "testReply" },
              },
            },
          },
          pinnedCommentBadge: {
            pinnedCommentBadgeRenderer: {
              label: { simpleText: "Pinned by creator" },
            },
          },
          replyCount: 2,
          detailViewEndpoint: {
            reloadContinuationData: { continuation: "replies" },
          },
        },
      };
      const contents =
        req.continuation === "replies"
          ? [top, comment("a", "First reply"), comment("b", "Second reply")]
          : req.continuation === "Newest"
            ? [comment("new", "New comment")]
            : [
                top,
                ...Array.from({ length: 10 }, (_, i) =>
                  comment(String(i), "Message " + i),
                ),
              ];
      return r.fulfill({
        json: {
          continuationContents: { itemSectionContinuation: { contents } },
        },
      });
    }
    if (url.includes("/next"))
      return r.fulfill({
        json: {
          expandableVideoDescriptionBodyRenderer: {
            descriptionBodyText: {
              simpleText:
                "Jump to 1:15 with @BlueChannel\nhttps://example.org/story",
            },
          },
          likeButtonRenderer: { likeStatus: "LIKE" },
          sortFilterSubMenuRenderer: {
            subMenuItems: ["Top", "Newest"].map((title) => ({
              title,
              continuation: { reloadContinuationData: { continuation: title } },
            })),
          },
          moreRelated: [
            {
              videoRenderer: {
                videoId: "99999999999",
                title: { simpleText: "Another Blue video" },
                ownerText: { simpleText: "Blue" },
              },
            },
            {
              compactVideoRenderer: {
                videoId: "98765432109",
                title: { simpleText: "Related video" },
              },
            },
          ],
          commentsEntryPointRenderer: {
            authorThumbnail: {
              thumbnails: [{ url: "https://yt3.ggpht.com/preview", width: 88 }],
            },
            contentText: preview ? { simpleText: preview } : undefined,
            commentCount: {
              simpleText: "2K",
              accessibility: { accessibilityData: { label: "2,110 comments" } },
            },
          },
          macroMarkersListEntity: {
            externalVideoId: "abcdefghijk",
            markersList: {
              markerType: "MARKER_TYPE_CHAPTERS",
              markers: [
                { startMillis: "0", title: { simpleText: "Start" } },
                { startMillis: "75000", title: { simpleText: "Waves" } },
              ],
            },
          },
        },
      });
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
        storyboards: {
          playerStoryboardSpecRenderer: {
            spec: "https://i.ytimg.com/sb/abcdefghijk/storyboard3_L$L/$N.jpg|160#90#200#5#5#1000#M$M#signed",
          },
        },
        videoDetails: { videoId: "abcdefghijk", title: "Ocean sunset" },
        streamingData: {
          formats: [],
          adaptiveFormats: [
            {
              itag: 140,
              mimeType: 'audio/mp4; codecs="mp4a.40.2"',
              bitrate: 129000,
              audioQuality: "AUDIO_QUALITY_MEDIUM",
              audioSampleRate: "44100",
              audioChannels: 2,
              url: "https://test.googlevideo.com/audio.m4a",
            },
          ],
          hlsManifestUrl: "https://test.googlevideo.com/stream.m3u8",
        },
      },
    });
  });
  if (advanced)
    await page.addInitScript(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:rules",
        JSON.stringify({ intro: "Off", selfpromo: "Ask" }),
      ),
    );
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(2);
  expect(stats.more).toBe(1);
  if (openVideo) await page.getByText("Ocean sunset").click();
  const video = page.locator("video");
  if (openVideo)
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  if (mode !== "Off") {
    await page.getByLabel("Playback settings").click();
    await expect(
      page.getByText(/Card avatars · .*hits · .*misses/),
    ).toBeAttached();
    await expect(
      page.getByText(advanced ? "2 marked segments" : "1 sponsor segment", {
        exact: true,
      }),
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
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByText("Save on this device", { exact: true }).click();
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
    if (path.endsWith("/reel_watch_sequence"))
      return r.fulfill({ json: { entries: [] } });
    expect(path).toBe("/youtubei/v1/browse");
    if (!headers.authorization) return r.fulfill({ json: { contents: [] } });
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
  // Keep speculative playback out of the account and avatar request assertions.
  await context.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:previews",
      "false",
    ),
  );
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        profile: "00000000-0000-4000-8000-000000000001",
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
  await reopened.getByText("Privacy and storage", { exact: true }).click();
  await reopened.getByRole("switch", { name: "Share error reports" }).check();
  await reopened.getByLabel("Back to settings").click();
  await reopened.getByText("Sign out of YouTube on this device").click();
  await expect(
    reopened.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect(
    await reopened.evaluate(() => localStorage.getItem("itube:reportErrors")),
  ).toBeNull();
  await reopened.reload();
  await expect(
    reopened.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

test("chapter navigation, highlight and per-category skipping", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Auto", true);
  const video = page.locator("video");
  await page.getByText("Highlight 0:48").click();
  await expect(video).toHaveAttribute("data-time", "48");
  expect(await tick(61)).toBe(61);
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(video).toHaveAttribute("data-time", "69");
  await page.getByLabel("Chapters").click();
  await page.getByText("Waves").click();
  await expect(video).toHaveAttribute("data-time", "75");
  expect(await tick(12)).toBe(24);
  await expect(page.locator(".rail .divider")).toHaveCount(2);
});
test("double taps seek both ways, clamp and preserve single taps", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  const video = page.locator("video");
  await tick(34);
  await page.getByLabel("Forward 10 seconds").dblclick();
  await expect(video).toHaveAttribute("data-time", "44");
  await page.getByLabel("Rewind 10 seconds").dblclick();
  await expect(video).toHaveAttribute("data-time", "34");
  await tick(196);
  await page.getByLabel("Forward 10 seconds").dblclick();
  await expect(video).toHaveAttribute("data-time", "200");
  await page.getByLabel("Rewind 10 seconds").click();
  await expect(video).toHaveAttribute("data-time", "200");
});
test("Shorts, DeArrow, HD fallback, original menu and pull-to-refresh", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        profile: "00000000-0000-4000-8000-000000000001",
        access_token: "test",
        refresh_token: "dummy",
        expiry_date: "2099-01-01",
      }),
    );
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:branding",
      JSON.stringify("Both"),
    );
  });
  let feeds = 0;
  const images: string[] = [];
  await page.context().route("https://**/*", (r) => {
    const url = r.request().url();
    images.push(url);
    if (url.endsWith("/oardefault.webp"))
      return r.fulfill({
        headers: { "access-control-allow-origin": "*" },
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"/>',
      });
    if (url.endsWith("/hq720.jpg"))
      return r.fulfill({
        headers: { "access-control-allow-origin": "*" },
        status: 404,
      });
    return r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>',
    });
  });
  await page.route("https://sponsor.ajay.app/api/branding/**", (r) => {
    expect(r.request().url()).toMatch(/branding\/[\da-f]{4}$/);
    return r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        abcdefghijk: {
          titles: [{ title: "Community title", votes: 3, original: false }],
          thumbnails: [{ timestamp: 8, original: false, votes: 2 }],
        },
      },
    });
  });
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (!url.includes("/browse")) return r.fulfill({ json: {} });
    feeds++;
    return r.fulfill({
      json: {
        contents: [
          {
            reelShelfRenderer: {
              items: [
                {
                  reelItemRenderer: {
                    videoId: "12345678901",
                    headline: { simpleText: "Short clip" },
                  },
                },
              ],
            },
          },
          {
            videoRenderer: {
              videoId: feeds === 1 ? "abcdefghijk" : "abcdefghij2",
              title: {
                simpleText: feeds === 1 ? "Original title" : "Regular " + feeds,
              },
            },
          },
        ],
      },
    });
  });
  await page.goto("/");
  await expect(page.getByText("Community title")).toBeVisible();
  await expect
    .poll(() =>
      images.some(
        (u) => u.includes("dearrow-thumb.ajay.app") && u.includes("time=8"),
      ),
    )
    .toBe(true);
  await page.getByLabel("Video options").first().click();
  await expect(page.getByText("Original title")).toBeVisible();
  await page.getByText("Show original").click();
  // DeArrow can replace the initial thumbnail before its fallback request starts.
  await expect
    .poll(() => images.some((u) => u.endsWith("abcdefghijk/maxresdefault.jpg")))
    .toBe(true);
  await expect(page.locator("article").first()).toContainText("Original title");
  await page.getByRole("button", { name: "Shorts", exact: true }).click();
  await expect(page.locator("article")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Short clip" })).toBeVisible();
  expect(images.some((u) => u.endsWith("12345678901/oardefault.webp"))).toBe(
    true,
  );
  await expect(page.locator(".clipOpen img")).toHaveAttribute(
    "src",
    /oardefault.jpg$/,
  );
  const failedBefore = images.filter((u) =>
    u.endsWith("abcdefghijk/hq720.jpg"),
  ).length;
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator("article .thumb img").first()).toHaveAttribute(
    "src",
    /maxresdefault.jpg$/,
  );
  expect(
    images.filter((u) => u.endsWith("abcdefghijk/hq720.jpg")),
  ).toHaveLength(failedBefore);
  const swipe = async (distance: number) =>
    page.locator(".grid").evaluate((grid, dy) => {
      function send(name: string, y: number) {
        const touch = new Touch({
          identifier: 1,
          target: grid,
          clientX: 140,
          clientY: y,
        });
        grid.dispatchEvent(
          new TouchEvent(name, {
            touches: name === "touchend" ? [] : [touch],
            bubbles: true,
            cancelable: true,
          }),
        );
      }
      send("touchstart", 120);
      send("touchmove", 120 + dy);
      send("touchend", 120 + dy);
    }, distance);
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await expect(page.getByLabel("Refresh", { exact: true })).toBeHidden();
  await swipe(45);
  expect(feeds).toBe(1);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/relay", async (r) => {
    if (r.request().postDataJSON().url.includes("/browse")) await gate;
    await r.fallback();
  });
  await swipe(140);
  try {
    await expect(page.locator(".pull.refreshing svg")).toBeVisible();
    await expect(page.locator(".pull")).toHaveText("");
  } finally {
    release();
  }
  await expect(page.getByText("Regular 2")).toBeVisible();
  expect(feeds).toBe(2);
});

test("pull-down hides the timeline, reveals the feed and restores on cancellation", async ({
  page,
}) => {
  await fixture(page, "Off");
  const timeline = page.locator(".timeline"),
    panel = page.locator(".pullBackdrop");
  await expect(timeline).toBeVisible();
  await page.mouse.move(190, 150);
  await page.mouse.down();
  await page.mouse.move(190, 200);
  await expect(timeline).toBeHidden();
  await expect(page.locator(".playerTop")).toBeHidden();
  const shade = () =>
    panel.evaluate((el) => Number(getComputedStyle(el, "::after").opacity));
  const dark = await shade();
  expect(dark).toBeGreaterThan(0.6);
  await page.mouse.move(190, 430);
  expect(await shade()).toBeLessThan(dark);
  await expect(panel.locator(".backPreview")).toHaveCSS("opacity", "1");
  await page.mouse.move(190, 170);
  await page.mouse.up();
  await expect(panel).toHaveCount(0);
  await expect(timeline).toBeVisible();
  await expect(page.locator(".watch video")).toHaveCount(1);
});

test.describe("mobile player gestures", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("vertical drag from the video preserves media through resize, movement, hide and restore", async ({
    page,
  }) => {
    await fixture(page, "Off");
    const video = await page.locator("video").elementHandle();
    const touch = await page.context().newCDPSession(page);
    async function send(
      type: "touchStart" | "touchMove" | "touchEnd",
      ...coords: number[][]
    ) {
      await touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: coords.map(([x, y], id) => ({ x, y, id })),
      });
    }
    await send("touchStart", [190, 150]);
    await send("touchMove", [190, 186]);
    await send("touchMove", [190, 300]);
    await expect(page.locator(".timeline")).toBeHidden();
    await expect(page.locator(".pullBackdrop .backPreview")).toBeVisible();
    await send("touchEnd");
    const mini = page.locator(".mini .dock");
    await expect(mini).toBeVisible();
    expect(await video!.evaluate((v) => v.isConnected)).toBe(true);
    await expect(page.locator(".pullBackdrop")).toHaveCount(0);
    await expect(mini).toHaveCSS("transform", "none");
    const center = async () => {
      const r = (await mini.boundingBox())!;
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    const start = await center();
    const width = async () => (await mini.boundingBox())!.width;
    const w = await width();
    await page.touchscreen.tap(start[0], start[1]);
    await page.touchscreen.tap(start[0], start[1]);
    await expect.poll(width).toBeGreaterThan(w + 25);
    // Width crosses the threshold mid-animation. Start the pinch and
    // subsequent drag from the settled dock, as we do after minimizing.
    await expect(mini).toHaveCSS("transform", "none");
    let [x, y] = await center();
    await send("touchStart", [x - 85, y], [x + 85, y]);
    await send("touchMove", [x - 38, y], [x + 38, y]);
    await send("touchEnd");
    await expect.poll(width).toBeLessThan(w + 25);
    await expect(mini).toHaveCSS("transform", "none");
    [x, y] = await center();
    await send("touchStart", [x, y]);
    await send("touchMove", [x, 180]);
    await send("touchEnd");
    await expect.poll(async () => (await center())[1]).toBeLessThan(65);
    await page.waitForTimeout(280);
    for (const [toX, toY, right, bottom] of [
      [130, 180, false, false],
      [125, 620, false, true],
      [255, 640, true, true],
      [265, 140, true, false],
    ] as const) {
      const [cx, cy] = await center();
      await send("touchStart", [cx, cy]);
      await send("touchMove", [toX, toY]);
      await send("touchEnd");
      await page.waitForTimeout(280);
      const r = (await mini.boundingBox())!;
      expect(Math.abs((right ? 390 - r.x - r.width : r.x) - 8)).toBeLessThan(1);
      const nav = (await page.locator("nav").boundingBox())!;
      expect(
        Math.abs((bottom ? nav.y - r.y - r.height : r.y) - 8),
      ).toBeLessThan(1);
    }
    await page.setViewportSize({ width: 430, height: 932 });
    await expect
      .poll(async () => {
        const r = (await mini.boundingBox())!;
        return Math.abs(430 - r.x - r.width - 8);
      })
      .toBeLessThan(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect
      .poll(async () => {
        const r = (await mini.boundingBox())!;
        return Math.abs(390 - r.x - r.width - 8);
      })
      .toBeLessThan(1);
    [x, y] = await center();
    await send("touchStart", [x, y]);
    await send("touchMove", [389, y]);
    await send("touchEnd");
    await expect(page.getByLabel("Show player")).toBeVisible();
    await page.touchscreen.tap(378, y);
    await expect(page.getByLabel("Expand player")).toBeVisible();
    await page.waitForTimeout(280);
    [x, y] = await center();
    await page.touchscreen.tap(x, y);
    await expect(page.locator(".watch")).toBeVisible();
    expect(await video!.evaluate((v) => v.isConnected)).toBe(true);
  });
  test("mini player snaps back after a short pull and closes on downward swipe", async ({
    page,
  }) => {
    await fixture(page, "Off");
    await page.getByLabel("Minimize").click();
    const mini = page.locator(".mini .dock");
    await expect(mini).toBeVisible();
    await page.waitForTimeout(280);
    const touch = await page.context().newCDPSession(page);
    async function drag(distance: number) {
      const box = (await mini.boundingBox())!;
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      for (const [type, cy] of [
        ["touchStart", y],
        ["touchMove", y + distance],
        ["touchEnd", 0],
      ] as const) {
        await touch.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: cy ? [{ x, y: cy }] : [],
        });
      }
    }
    await drag(24);
    await expect(mini).toHaveCSS("opacity", "1");
    await drag(82);
    await expect(page.locator("video,audio,.mini")).toHaveCount(0);
    await expect(page.locator("article").first()).toBeVisible();
  });
  test("hold plays at 2x temporarily and swiping up requests fullscreen", async ({
    page,
  }) => {
    await fixture(page, "Off");
    const video = page.locator("video");
    await video.evaluate((v) =>
      Object.defineProperty(v, "webkitEnterFullscreen", {
        value: () => v.setAttribute("data-fullscreen", "true"),
      }),
    );
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y ? [{ x: 190, y }] : [],
      });
    await send("touchStart", 150);
    await expect(video).toHaveJSProperty("playbackRate", 2);
    await send("touchEnd");
    await expect(video).toHaveJSProperty("playbackRate", 1);
    await send("touchStart", 170);
    await send("touchMove", 90);
    await send("touchEnd");
    await expect(video).toHaveAttribute("data-fullscreen", "true");
  });
});

test("source order retains ranked sections, including repeats on refresh and first-page continuation", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:mobileHome",
      "false",
    ),
  );
  await fixture(page, "Off", false, "", false);
  const v = (id: string) => ({
    videoRenderer: { title: { simpleText: id }, videoId: id.padEnd(11, "0") },
  });
  const shelf = (n: number) => ({
    reelShelfRenderer: {
      items: [1, 2].map((i) => ({
        reelItemRenderer: {
          videoId: ("short" + n + i).padEnd(11, "0"),
          headline: { simpleText: "Clip " + n + i },
        },
      })),
    },
  });
  let phase = 0;
  const more: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/browse")) return r.fallback();
    const { continuation } = JSON.parse(body);
    if (continuation) {
      more.push(continuation);
      return r.fulfill({ json: { contents: [v("A"), v("I"), shelf(3)] } });
    }
    const order = ["ABCD", "DBCA", "DBGCA"][phase++];
    return r.fulfill({
      json: {
        contents: [
          v(order[0]),
          v(order[1]),
          shelf(1),
          v(order[2]),
          {
            backstagePostRenderer: {
              postId: "post01",
              contentText: { simpleText: "Community update" },
            },
          },
          shelf(2),
          {
            playlistRenderer: {
              playlistId: "PLtest",
              title: { simpleText: "Creator collection" },
            },
          },
          ...order.slice(3).split("").map(v),
        ],
        continuations: [
          { nextContinuationData: { continuation: "more" + phase } },
        ],
      },
    });
  });
  for (const order of ["ABCD", "DBCA", "DBGCA"]) {
    await page.getByLabel("Refresh", { exact: true }).click();
    await expect(page.locator("article .caption")).toHaveText(order.split(""));
    await expect(page.locator(".shortShelf")).toHaveCount(2);
    await expect(page.locator(".grid > :nth-child(3)")).toHaveClass(
      "shortShelf",
    );
    await expect(page.locator(".grid > :nth-child(6)")).toHaveClass(
      "shortShelf",
    );
    await expect(page.locator(".homePost")).toContainText("Community update");
    await expect(page.locator(".homeCollection")).toContainText(
      "Creator collection",
    );
  }
  expect(more).toEqual([]);
  await page
    .locator("article")
    .nth(2)
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  const top = (await page.locator("article").nth(2).boundingBox())!.y;
  await page.locator("article .card").nth(2).click();
  await page.getByLabel("Minimize").click();
  await expect(page.locator(".shortShelf")).toHaveCount(2);
  expect(
    Math.abs((await page.locator("article").nth(2).boundingBox())!.y - top),
  ).toBeLessThan(2);
  await page.getByLabel("Close player").click();
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator("article .caption")).toHaveText("DBGCAI".split(""));
  await expect(page.locator(".shortShelf")).toHaveCount(3);
  expect(more).toEqual(["more3"]);
});
test("Home without Shorts keeps its layout and loads clips only in the Shorts filter", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let count = 0;
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/reel_watch_sequence"))
      return r.fallback();
    count++;
    return r.fulfill({
      json: {
        entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
          command: { reelWatchEndpoint: { videoId } },
        })),
      },
    });
  });
  await expect(page.locator(".shortShelf")).toHaveCount(0);
  await page.getByRole("button", { name: "Shorts", exact: true }).click();
  await expect(page.locator(".shortGrid .clipOpen")).toHaveCount(2);
  expect(count).toBe(1);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator(".shortShelf")).toHaveCount(0);
});

test.describe("phone navigation", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("Shorts gestures switch clips and return to the feed, search keeps previews and You shows the selected profile", async ({
    page,
  }) => {
    const clients: string[] = [];
    await page.addInitScript(() => {
      Object.defineProperty(HTMLMediaElement.prototype, "paused", {
        get: () => false,
      });
      sessionStorage.setItem(
        "itube-session",
        JSON.stringify({
          profile: "00000000-0000-4000-8000-000000000001",
          access_token: "test",
          refresh_token: "dummy",
          expiry_date: "2099-01-01",
        }),
      );
      HTMLMediaElement.prototype.canPlayType = () => "probably";
      Object.defineProperty(HTMLMediaElement.prototype, "audioTracks", {
        get() {
          const video = this as HTMLVideoElement & { tracks?: EventTarget };
          return (video.tracks ??= Object.assign(new EventTarget(), {
            length: 2,
            0: { label: "German - dubbed", language: "de", enabled: true },
            1: { label: "English - original", language: "en", enabled: false },
          }));
        },
      });
      Object.defineProperty(HTMLMediaElement.prototype, "src", { set() {} });
      HTMLMediaElement.prototype.play = async function () {
        this.dispatchEvent(new Event("playing"));
      };
    });
    await page.context().route("https://**/*", (r) => r.abort());
    // The poster assertion requires a decodable portrait thumbnail. Aborting
    // every image races the card's fallback chain against the opening tap.
    await page.context().route("https://i.ytimg.com/**", (r) =>
      r.fulfill({
        headers: { "access-control-allow-origin": "*" },
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"/>',
      }),
    );
    await page.route("**/relay", (r) => {
      const { url, body, headers } = r.request().postDataJSON();
      if (url.includes("sw.js_data"))
        return r.fulfill({
          body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
        });
      if (url.includes("suggestqueries"))
        return r.fulfill({ body: 'window.google.ac.h(["ocean",[]])' });
      const req = JSON.parse(body);
      if (url.includes("/player") && req.videoId === "12345678901")
        clients.push(req.context.client.clientName);
      if (url.includes("/account/accounts_list")) {
        expect(headers.authorization).toBe("Bearer test");
        return r.fulfill({
          json: {
            contents: [
              {
                accountSectionListRenderer: {
                  contents: [
                    {
                      accountItemSectionRenderer: {
                        contents: [
                          {
                            accountItem: {
                              isSelected: true,
                              accountName: { simpleText: "Sample channel" },
                              channelHandle: { simpleText: "@sample" },
                              accountPhoto: { thumbnails: [] },
                            },
                          },
                        ],
                      },
                    },
                  ],
                },
              },
            ],
          },
        });
      }
      if (url.includes("/browse") || url.includes("/search"))
        return r.fulfill({
          json: {
            contents: [
              {
                shelfRenderer: {
                  tvhtml5ShelfRendererType:
                    "TVHTML5_SHELF_RENDERER_TYPE_SHORTS",
                  content: {
                    horizontalListRenderer: {
                      items: ["abcdefghijk", "12345678901", "zyxwvutsrqp"].map(
                        (id, i) => ({
                          tileRenderer: {
                            videoId: id,
                            metadata: {
                              tileMetadataRenderer: {
                                title: { simpleText: "Sample " + i },
                              },
                            },
                          },
                        }),
                      ),
                    },
                  },
                },
              },
            ],
          },
        });
      if (url.includes("/next"))
        return r.fulfill({
          json: {
            videoMetadataRenderer: { title: { simpleText: req.videoId } },
          },
        });
      if (url.includes("/player"))
        return r.fulfill({
          json: {
            playabilityStatus: { status: "OK" },
            videoDetails: { videoId: req.videoId, title: "Video" },
            streamingData: {
              formats: [],
              adaptiveFormats: [],
              hlsManifestUrl: "https://test.googlevideo.com/test.m3u8",
            },
          },
        });
      return r.fulfill({ json: {} });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "Sample 0" }).click();
    const title = page.locator(".shortTitle");
    await expect(title).toHaveText("abcdefghijk");
    await page.getByLabel("Playback settings").click();
    await expect(page.getByLabel("Audio track")).toHaveValue("1");
    await page.getByLabel("Audio track").selectOption("0");
    await page.locator("video").dispatchEvent("loadedmetadata");
    await expect(page.getByLabel("Audio track")).toHaveValue("0");
    await page.getByLabel("Close", { exact: true }).click();
    await expect(page.locator("video")).toHaveJSProperty("loop", true);
    const touch = await page.context().newCDPSession(page);
    const swipe = async (y: number, to: number) => {
      for (const [type, cy] of [
        ["touchStart", y],
        ["touchMove", to],
        ["touchEnd", 0],
      ] as const)
        await touch.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: cy ? [{ x: 155, y: cy }] : [],
        });
    };
    await expect.poll(() => clients).toEqual(["VISIONOS"]);
    const clip = page.locator("video");
    await expect(clip).toHaveAttribute("poster", /oardefault.webp$/);
    await clip.evaluate(
      (v) => Object.defineProperty(v, "duration", { value: 25 }) && undefined,
    );
    await clip.dispatchEvent("loadedmetadata");
    await clip.dispatchEvent("waiting");
    await expect(page.getByLabel("Loading Short")).toBeVisible();
    await expect(page.getByText("Buffering…")).toHaveCount(0);
    await expect(page.locator(".shortActions button").first()).toHaveCSS(
      "color",
      "rgb(255, 255, 255)",
    );
    const rail = await page.locator(".rail").boundingBox(),
      dock = await page.locator(".reel .dock").boundingBox();
    expect(rail!.height).toBeGreaterThanOrEqual(3);
    expect(rail!.y + rail!.height).toBeLessThan(dock!.y + dock!.height);
    await expect(page.locator(".track > span")).toHaveCSS("opacity", "0");
    await clip.dispatchEvent("playing");
    await page.touchscreen.tap(155, 380);
    await expect(page.locator(".tapFlash")).toBeVisible();
    await expect(page.locator(".tapFlash")).toHaveCount(0);
    await clip.evaluate((v) => {
      Object.defineProperty(v, "paused", { value: true, configurable: true });
      (v as HTMLVideoElement).play = async () => {
        if (!v.dataset.retried) {
          v.dataset.retried = "yes";
          throw new DOMException("interrupted", "AbortError");
        }
        Object.defineProperty(v, "paused", {
          value: false,
          configurable: true,
        });
        v.dispatchEvent(new Event("playing"));
      };
    });
    await clip.dispatchEvent("pause");
    await page.touchscreen.tap(155, 380);
    await expect(page.locator(".tapFlash")).toHaveCount(0);
    await expect(clip).toHaveJSProperty("paused", false);
    await expect(
      page.locator(".reel .transport, .toast, .failure"),
    ).toHaveCount(0);
    await swipe(165, 480);
    await expect(title).toHaveText("abcdefghijk");
    await page.evaluate(() =>
      new MutationObserver((records, obs) => {
        if (
          records.some((r) =>
            Array.from(r.addedNodes).some(
              (el) =>
                el instanceof HTMLElement &&
                el.classList.contains("pagingShort"),
            ),
          )
        ) {
          (window as any).paged = true;
          obs.disconnect();
        }
      }).observe(document.body, { childList: true }),
    );
    await swipe(480, 165);
    await expect(title).toHaveText("12345678901");
    await expect
      .poll(() => page.evaluate(() => (window as any).paged))
      .toBe(true);
    await expect(page.locator(".pagingShort")).toHaveCount(0);
    await page.getByLabel("Playback settings").click();
    await expect(page.getByLabel("Audio track")).toHaveValue("1");
    await page.getByLabel("Close", { exact: true }).click();
    await swipe(165, 480);
    await expect(title).toHaveText("abcdefghijk");
    const back = page.getByLabel("Back to feed");
    await back.click();
    await page.getByRole("button", { name: "Sample 1" }).click();
    await expect(title).toHaveText("12345678901");
    await swipe(165, 480);
    await expect(title).toHaveText("12345678901");
    await swipe(480, 165);
    await expect(title).toHaveText("zyxwvutsrqp");
    await swipe(165, 480);
    await expect(title).toHaveText("12345678901");
    await swipe(480, 165);
    await expect(title).toHaveText("zyxwvutsrqp");
    expect(clients.filter((c) => c === "VISIONOS")).toHaveLength(1);
    await page.waitForTimeout(3550);
    await expect(back).toHaveCSS("pointer-events", "auto");
    await expect(page.locator(".reel .playerTop")).toHaveCSS("opacity", "1");
    await back.click();
    await page.getByLabel("Search", { exact: true }).click();
    await page.getByLabel("Search YouTube").fill("ocean");
    await page.getByLabel("Submit search").click();
    await expect(page.locator("article").first()).toBeVisible();
    await page.getByLabel("Back", { exact: true }).click();
    await expect(page.locator(".recent img")).toHaveAttribute(
      "src",
      /abcdefghijk/,
    );
    await page.getByLabel("Edit ocean").click();
    await expect(page.getByLabel("Search YouTube")).toHaveValue("ocean");
    await page.getByRole("button", { name: "You", exact: true }).click();
    await expect(page.locator(".profile h1")).toHaveText("Sample channel");
    await expect(page.locator(".historyStrip button")).toHaveCount(3);
  });
});

test("discussion stays below the player with pinned controls, reply previews, sorting and timestamps", async ({
  page,
}) => {
  await fixture(page, "Off");
  await expect(page.locator(".commentCard")).toHaveCount(1);
  await expect(page.locator(".commentCard")).toContainText("Intro 0:34");
  await expect(page.locator(".prompt")).toHaveCount(0);
  await page.locator(".excerpt").click();
  const panel = page.getByRole("dialog", { name: "Comments" });
  await expect(panel.getByText("Pinned by creator")).toBeVisible();
  const dock = await page.locator(".dock").boundingBox();
  expect(Math.abs((await panel.boundingBox())!.y - dock!.height)).toBeLessThan(
    2,
  );
  await panel.getByRole("button", { name: "0:34" }).click();
  await expect(page.locator("video")).toHaveAttribute("data-time", "34");
  await panel.getByRole("button", { name: "2 replies" }).click();
  await expect(panel.getByText("First reply")).toBeVisible();
  await expect(panel.getByText("Second reply")).toHaveCount(0);
  await expect(panel.getByText("Pinned by creator")).toHaveCount(1);
  await panel.getByText("More replies").click();
  await expect(panel.getByText("Second reply")).toBeVisible();
  await expect(panel.getByText("@viewer · Creator")).toBeVisible();
  await panel.getByText("Collapse replies").click();
  await expect(panel.getByText("Second reply")).toHaveCount(0);
  await panel.getByText("More replies").click();
  await panel.getByText("Parent comment").click();
  await expect(panel.getByText("Pinned by creator")).toBeInViewport();
  const header = panel.locator("header"),
    footer = panel.locator("footer");
  const before = [await header.boundingBox(), await footer.boundingBox()];
  await panel.locator(".commentList").evaluate((n) => (n.scrollTop = 500));
  expect([await header.boundingBox(), await footer.boundingBox()]).toEqual(
    before,
  );
  await expect(panel.getByText("Newest")).not.toBeInViewport();
  await expect(panel.getByText("Top", { exact: true })).not.toBeInViewport();
  await panel.locator(".commentList").evaluate((n) => (n.scrollTop -= 80));
  expect(
    await panel.locator(".commentList").evaluate((n) => n.scrollTop),
  ).toBeGreaterThan(0);
  await expect(panel.getByText("Newest")).toBeInViewport();
  await panel.getByText("Newest").click();
  await expect(panel.getByText("New comment")).toBeVisible();
  await expect(panel.getByText("Pinned by creator")).toHaveCount(0);
  await panel.getByLabel("Close", { exact: true }).click();
  await expect(panel).toHaveCount(0);
});

test("comment card opens a focused draft and sends only on explicit Post", async ({
  page,
}) => {
  const { stats } = await fixture(page, "Off", false, "");
  await expect(page.locator(".commentCard")).toHaveCount(1);
  await expect(page.locator(".preview")).toContainText("2,110");
  await page.getByText("Comment…", { exact: true }).click();
  const input = page.getByRole("textbox", { name: "Comment" });
  await expect(input).toBeFocused();
  await input.fill("Test comment");
  expect(stats.posts).toBe(0);
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByText("Comment sent to YouTube.")).toBeVisible();
  expect(stats.posts).toBe(1);
  await expect(input).toHaveValue("");
});

test("Listen keeps position, handles remote seeking and returns to video", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(HTMLVideoElement.prototype, {
      webkitSupportsPresentationMode: () => true,
      webkitSetPresentationMode(this: HTMLVideoElement, mode: string) {
        Object.assign(this, { webkitPresentationMode: mode });
        this.dispatchEvent(new Event("webkitpresentationmodechanged"));
      },
    });
    Object.defineProperty(navigator, "mediaSession", {
      value: {
        setActionHandler(key: string, fn: Function) {
          Object.assign(window, { ["remote" + key]: fn });
        },
      },
    });
  });
  const { tick } = await fixture(page, "Off");
  const pip = page.getByLabel("Picture in Picture");
  await pip.click();
  await expect(pip).toHaveAttribute("aria-pressed", "true");
  await pip.click();
  await tick(34);
  await page.getByLabel("Playback settings").click();
  await page.getByText("Listen in background").click();
  const audio = page.locator("audio");
  await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
  await audio.dispatchEvent("loadedmetadata");
  await expect(audio).toHaveJSProperty("currentTime", 34);
  await page.evaluate(() =>
    Reflect.get(window, "remoteseekto")({ seekTime: 54 }),
  );
  await page.getByLabel("Return to video").click();
  await expect(page.locator("video")).toBeVisible();
  await page.locator("video").dispatchEvent("loadedmetadata");
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 54);
});
test("queue advances in the mini-player and consumes the encrypted entry", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.getByLabel("Minimize").click();
  await page
    .locator("article")
    .filter({ hasText: "Lake" })
    .getByLabel("Video options")
    .click();
  await page.getByText("Add to queue").click();
  const queue = () =>
    page.evaluate(() => localStorage.getItem("itube:snapshot:queue"));
  await expect.poll(queue).toBeTruthy();
  expect(await queue()).not.toContain("Lake");
  await page.locator("video").dispatchEvent("ended");
  await expect.poll(queue).toBeNull();
  await expect(page.getByLabel("Expand player")).toBeVisible();
});
test("search suggestions exclude account credentials", async ({ page }) => {
  await fixture(page, "Off");
  await page.route("**/relay", (r) => {
    const { url, headers } = r.request().postDataJSON();
    if (!url.includes("suggestqueries")) return r.fallback();
    expect(headers.authorization).toBeUndefined();
    return r.fulfill({ body: 'window.google.ac.h(["oce",[["ocean waves"]]])' });
  });
  await page.getByLabel("Minimize").click();
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Search YouTube").fill("oce");
  await expect(page.getByText("ocean waves", { exact: true })).toBeVisible();
});
test("offline startup only caches public app files", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  const urls = await page.evaluate(async () =>
    (await (await caches.open((await caches.keys())[0])).keys()).map(
      (r) => new URL(r.url).pathname,
    ),
  );
  expect(urls).toContain("/");
  expect(
    urls.every((path) =>
      /^\/(assets\/.*\.(js|css)|manifest.webmanifest|apple.png|icon.svg)?$/.test(
        path,
      ),
    ),
  ).toBeTruthy();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".connect")).toBeVisible();
});
test("landscape keeps playback and moves the controls above the action bar", async ({
  page,
}) => {
  await fixture(page, "Off");
  const el = await page.locator("video").elementHandle();
  await page.setViewportSize({ width: 852, height: 393 });
  await expect(page.locator(".filmTitle")).toBeVisible();
  await expect(
    page.locator(".filmFooter").getByLabel("Save", { exact: true }),
  ).toBeVisible();
  const footer = await page.locator(".filmFooter").boundingBox();
  const track = await page.locator(".track").boundingBox();
  expect(track!.y + track!.height).toBeLessThan(footer!.y);
  expect(footer!.y + footer!.height).toBeLessThan(393);
  await page.getByRole("button", { name: "More videos", exact: true }).click();
  await expect(page.locator(".relatedVideos")).toContainText("Related video");
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Exit fullscreen").click();
  await expect(page.locator(".details")).toBeVisible();
  await page.getByLabel("Fullscreen", { exact: true }).click();
  await expect(page.locator(".filmTitle")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".filmFooter")).toHaveCount(0);
  expect(await el!.evaluate((v) => v.isConnected)).toBe(true);
});

test("dragging previews frames, fine seeks and commits once on release", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  await tick(10);
  const input = page.getByLabel("Seek", { exact: true });
  const r = (await input.boundingBox())!;
  const y = r.y + r.height / 2;
  await page.mouse.move(r.x + r.width / 2, y);
  await page.mouse.down();
  await expect(page.locator(".scrub")).toContainText("1:40");
  await expect(page.locator(".storyFrame img")).toHaveAttribute(
    "src",
    /M4.jpg/,
  );
  await page.mouse.move(r.x + r.width * 0.75, y - 55);
  await expect(page.locator(".scrub")).toContainText("1:45.0 · Fine");
  await expect(page.locator(".storyStrip img")).toHaveCount(5);
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 10);
  await page.mouse.up();
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 105);
  await expect(page.locator(".scrub")).toHaveCount(0);
});
test("sleep timer blocks queue advancement and can be cancelled", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.getByLabel("Minimize").click();
  await page
    .locator("article")
    .filter({ hasText: "Lake" })
    .getByLabel("Video options")
    .click();
  await page.getByText("Add to queue").click();
  await page.getByLabel("Expand player").press("Enter");
  await page.getByLabel("Playback settings").click();
  const timer = page.getByLabel("Sleep timer");
  await timer.selectOption("15");
  await expect(timer).toHaveValue("active");
  await timer.selectOption("0");
  await timer.selectOption("-1");
  await page.getByLabel("Close", { exact: true }).click();
  await page.locator("video").dispatchEvent("ended");
  await expect(page.locator(".nextQueued")).toContainText("Lake");
  await page.getByLabel("Playback settings").click();
  await expect(timer).toHaveValue("0");
});
test("pinch fills the player and landscape swipe opens recommendations", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.setViewportSize({ width: 852, height: 393 });
  await expect(page.locator(".filmTitle")).toBeVisible();
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  async function send(
    type: "touchStart" | "touchMove" | "touchEnd",
    ...points: number[][]
  ) {
    await touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  }
  await send("touchStart", [310, 150], [540, 150]);
  await send("touchMove", [285, 150], [565, 150]);
  await send("touchEnd");
  // The rendered 16:9 picture must reach both landscape edges.
  await expect(
    page.getByRole("button", { name: "Reset video zoom" }),
  ).toHaveCount(0);
  const scale = await page
    .locator("video")
    .evaluate((v) => new DOMMatrix(getComputedStyle(v).transform).a);
  expect((scale * 393 * 16) / 9).toBeCloseTo(852, 1);
  await send("touchStart", [285, 150], [565, 150]);
  await send("touchMove", [310, 150], [540, 150]);
  await send("touchEnd");
  await expect(page.locator("video")).toHaveCSS("transform", "none");
  const rail = page.locator(".relatedVideos");
  const stage = page.locator(".stage");
  const media = await page.locator("video").elementHandle();
  await send("touchStart", [355, 232]);
  await send("touchMove", [355, 197]);
  await expect(page.locator(".videoDrawer")).toHaveAttribute(
    "data-dragging",
    "",
  );
  const first = (await rail.boundingBox())!.y;
  expect(first).toBeGreaterThan(300);
  expect(first).toBeLessThan(393);
  await expect(stage).toHaveCSS("transform", "none");
  await send("touchMove", [355, 225]);
  await send("touchEnd");
  await expect(rail).toBeHidden();
  await send("touchStart", [355, 232]);
  await send("touchMove", [355, 111]);
  await expect
    .poll(async () => (await rail.boundingBox())!.y)
    .toBeLessThan(first - 40);
  await send("touchEnd");
  await expect(rail).toBeVisible();
  await expect
    .poll(async () => Math.abs((await rail.boundingBox())!.y - 393 * 0.3))
    .toBeLessThan(1);
  await expect(page.getByRole("dialog", { name: "More videos" })).toBeVisible();
  await expect(page.locator(".filmFooter")).toBeHidden();
  const cards = rail.locator("article");
  const a = (await cards.first().boundingBox())!,
    b = (await cards.last().boundingBox())!;
  expect(a.y).toBeCloseTo(b.y);
  expect(a.width).toBeCloseTo(852 * 0.39, 0);
  expect(a.y + a.height).toBeLessThan(393);
  await send("touchStart", [210, 179]);
  await send("touchMove", [210, 208]);
  await expect
    .poll(async () => (await rail.boundingBox())!.y)
    .toBeGreaterThan(135);
  await send("touchEnd");
  await expect
    .poll(async () => (await rail.boundingBox())!.y)
    .toBeLessThan(120);
  await send("touchStart", [210, 179]);
  await send("touchMove", [210, 305]);
  await send("touchEnd");
  await expect(rail).toBeHidden();
  expect(
    await media!.evaluate((v) => v === document.querySelector(".stage video")),
  ).toBe(true);
});
test("sheets dismiss by pulling down, preserve list scrolling and ignore small drags", async ({
  page,
}) => {
  await fixture(page, "Off");
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  async function drag(y: number, d: number) {
    for (const [type, cy] of [
      ["touchStart", y],
      ["touchMove", y + d],
      ["touchEnd", 0],
    ] as const)
      await touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: cy ? [{ x: 140, y: cy }] : [],
      });
  }
  const sheet = page.getByRole("dialog");
  await page.getByLabel("Playback settings").click();
  await expect(sheet).toBeVisible();
  const top = (await sheet.boundingBox())!.y;
  await drag(top + 26, 23);
  await expect
    .poll(async () => Math.abs((await sheet.boundingBox())!.y - top))
    .toBeLessThan(0.01);
  await expect(sheet).toBeVisible();
  await sheet.evaluate((el) => (el.scrollTop = 230));
  await drag(top + 134, 100);
  await expect(sheet).toBeVisible();
  await drag(top + 24, 140);
  await expect(sheet).toHaveCount(0);
  await page.getByLabel("Chapters").click();
  await expect(sheet).toBeVisible();
  const y = (await sheet.boundingBox())!.y;
  await drag(y + 68, 75);
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 0);
  await page.locator(".preview").first().click();
  await expect(sheet).toBeVisible();
  const headerTop = (await sheet.boundingBox())!.y;
  const composerTop = (await sheet.locator("footer").boundingBox())!.y;
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: 140, y: headerTop + 13 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: 140, y: headerTop + 153 }],
  });
  await expect
    .poll(async () => (await sheet.boundingBox())!.y)
    .toBeGreaterThan(headerTop + 130);
  expect(
    Math.abs((await sheet.locator("footer").boundingBox())!.y - composerTop),
  ).toBeLessThan(1);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  expect(
    await sheet.evaluate((el) =>
      el.getAnimations().some((a) => a.playState === "running"),
    ),
  ).toBe(true);
  expect((await sheet.boundingBox())!.y).toBeGreaterThan(headerTop + 130);
  await expect(sheet).toHaveCount(0);
});

test("fresh entry HTML wins over stale installed shell on launch", async ({
  page,
}) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const cache = await caches.open(
      (await caches.keys()).find((k) => k.startsWith("itube-shell-"))!,
    );
    await cache.put(
      "/",
      new Response("previous release", {
        headers: { "Content-Type": "text/html" },
      }),
    );
  });
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await page.reload();
  await expect(page).toHaveTitle("iTube");
  await expect(page.locator("body")).not.toContainText("previous release");
});
test("launch mark is visible before the app loads and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/assets/*.js", (r) => r.abort());
  await page.goto("/");
  await expect(page.locator("#launch svg")).toBeVisible();
  expect(
    await page
      .locator("#launch svg")
      .evaluate((el) => el.getAnimations().length),
  ).toBe(0);
  await expect(page.locator(".welcome")).toHaveCount(0);
});

test("watch categories stick under the video and filter without remounting it", async ({
  page,
}) => {
  await fixture(page, "Off");
  const media = await page.locator("video").elementHandle();
  const bar = page.getByRole("group", { name: "Video categories" });
  const grid = page.locator(".suggestionsGrid");
  await expect(grid.locator("article")).toHaveCount(2);
  await page.evaluate(() => window.scrollTo(0, 500));
  const stage = (await page.locator(".dock").boundingBox())!;
  await expect
    .poll(async () =>
      Math.abs((await bar.boundingBox())!.y - stage.y - stage.height),
    )
    .toBeLessThan(2);
  await bar.getByText("From Blue").click();
  await expect(grid).toContainText("Another Blue video");
  await expect(grid).not.toContainText("Related video");
  await bar.getByText("Related").click();
  await expect(grid).toContainText("Related video");
  await expect(grid).not.toContainText("Another Blue video");
  await page.route("**/relay", (route) => {
    const req = route.request().postDataJSON();
    if (!req.url.includes("/browse")) return route.fallback();
    expect(JSON.parse(req.body).browseId).toBe("FEwhat_to_watch");
    return route.fulfill({
      json: {
        contents: [
          {
            videoRenderer: {
              videoId: "11111111111",
              title: { simpleText: "Recommended item" },
            },
          },
        ],
      },
    });
  });
  await bar.getByText("Recommended for you").click();
  await expect(grid).toContainText("Recommended item");
  await bar.getByText("All", { exact: true }).click();
  await expect(grid.locator("article")).toHaveCount(2);
  expect(await media!.evaluate((el) => el.isConnected)).toBe(true);
});

test("regular videos show a spinner on stalls and clear it on playback", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.locator("video").dispatchEvent("waiting");
  await expect(page.getByLabel("Loading video")).toBeVisible();
  await expect(page.locator(".stage")).not.toContainText("Buffering");
  await expect(page.locator(".transport")).toBeHidden();
  await page.locator("video").dispatchEvent("playing");
  await expect(page.getByLabel("Loading video")).toHaveCount(0);
  await expect(page.locator(".transport")).toBeVisible();
});

test("collaboration avatars stay separate from the uploader and other collaborations", async ({
  page,
}) => {
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        profile: "00000000-0000-4000-8000-000000000001",
        access_token: "test",
        refresh_token: "dummy",
        expiry_date: "2099-01-01",
      }),
    ),
  );
  await page.route("https://**/*", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"/>',
    }),
  );
  const ids = [2, 1, 3, 4, 6];
  let requests = 0;
  const stack = (n: number) => ({
    avatarStackViewModel: {
      avatars: Array.from({ length: n }, (_, i) => ({
        avatarViewModel: {
          image: { sources: [{ url: "https://yt3.ggpht.com/" + n + "-" + i }] },
        },
      })),
    },
  });
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (url.includes("/browse"))
      return r.fulfill({
        json: {
          contents: ids.map((n) => ({
            videoRenderer: {
              title: { simpleText: "Video " + n },
              videoId: String(n).repeat(11),
              ownerText: {
                runs: [
                  {
                    text:
                      n === 1
                        ? "Alpha"
                        : n === 2
                          ? "Alpha and Beta"
                          : "Alpha and others",
                    navigationEndpoint: {
                      browseEndpoint: { browseId: "UCabcdefghijklmnopqrstuv" },
                    },
                  },
                ],
              },
              ...(n === 4 ? { avatarStack: stack(n) } : {}),
            },
          })),
        },
      });
    if (url.includes("/next")) {
      requests++;
      expect(new URL(url).searchParams.get("fields")).toContain("avatarStack");
      const n = Number(JSON.parse(body).videoId[0]);
      const owner =
        n === 1
          ? {
              thumbnail: {
                thumbnails: [{ url: "https://yt3.ggpht.com/solo" }],
              },
            }
          : { avatarStack: stack(n) };
      const results = {
        contents: [
          {
            itemSectionRenderer: {
              contents: [
                {
                  videoMetadataRenderer: {
                    owner: { videoOwnerRenderer: owner },
                  },
                },
              ],
            },
          },
        ],
      };
      return r.fulfill({
        json: {
          contents: { singleColumnWatchNextResults: { results: { results } } },
        },
      });
    }
    return r.fulfill({ json: {} });
  });
  await page.goto("/");
  const below = page.locator("article").nth(4);
  await expect(below).not.toBeInViewport();
  await expect(below.locator(".avatar img")).toHaveCount(3);
  await expect(below).not.toBeInViewport();
  for (let run = 0; run < 2; run++) {
    for (const [index, n] of ids.entries()) {
      const row = page.locator("article .meta").nth(index);
      await row.scrollIntoViewIfNeeded();
      await expect(row.locator(".avatar img")).toHaveCount(n > 4 ? 3 : n);
      await expect(row.locator("img").first()).toHaveAttribute(
        "src",
        "https://yt3.ggpht.com/" + (n === 1 ? "solo" : n + "-0"),
      );
      if (n > 4)
        await expect(row.getByText("+3", { exact: true })).toBeVisible();
    }
    expect(requests).toBe(4);
    if (!run) await page.reload();
  }
  // Keep the watch metadata unavailable so it cannot hide a first-render regression.
  await page.route("**/relay", (r) => r.abort());
  await page.locator("article .card").first().click();
  await expect(page.locator(".tools .author img")).toHaveCount(2);
  await expect(page.locator(".tools .author img").first()).toHaveAttribute(
    "src",
    "https://yt3.ggpht.com/2-0",
  );
});

for (const feedback of ["vibrate", "switch"]) {
  test(
    "chapter drag feedback in both directions via " + feedback,
    async ({ page }) => {
      const { tick } = await fixture(page, "Off");
      await page.evaluate((mode) => {
        const record = () => {
          document.body.dataset.ticks = String(
            Number(document.body.dataset.ticks || 0) + 1,
          );
          return true;
        };
        Object.defineProperty(navigator, "vibrate", {
          value: mode === "vibrate" ? record : undefined,
        });
        if (mode === "switch") {
          Object.defineProperty(HTMLInputElement.prototype, "switch", {
            value: false,
            configurable: true,
          });
          document.addEventListener("change", (e) => {
            if ((e.target as Element).matches("input[switch]")) record();
          });
        }
      }, feedback);
      await tick(80);
      await expect(page.locator(".rail .divider")).toHaveCount(2);
      const r = (await page.getByLabel("Seek", { exact: true }).boundingBox())!;
      const move = (pct: number) =>
        page.mouse.move(r.x + r.width * pct, r.y + r.height / 2);
      await move(0.2);
      await page.mouse.down();
      await move(0.3);
      await expect(page.locator("body")).not.toHaveAttribute("data-ticks", /./);
      await move(0.4);
      await move(0.45);
      await expect(page.locator("body")).toHaveAttribute("data-ticks", "1");
      await page.waitForTimeout(90);
      await move(0.33);
      await page.mouse.up();
      await expect(page.locator("body")).toHaveAttribute("data-ticks", "2");
      await expect(page.locator("input[switch]")).toHaveCount(0);
    },
  );
}

test("a resumed feed can defer an update, then reload past the shell from Settings", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.getByLabel("Settings").click();
  await page
    .getByRole("button", { name: "Check for updates", exact: true })
    .click();
  await expect(page.getByText("Up to date", { exact: true })).toBeVisible();
  await page.getByLabel("Close", { exact: true }).click();
  await page.route("**/?check-update", (r) =>
    r.fulfill({ headers: { "X-iTube-Version": "99.10.0" } }),
  );
  await page.evaluate(() => {
    const now = Date.now();
    Date.now = () => now + 90000;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const button = page.getByRole("button", { name: "Reload for iTube 99.10.0" });
  await expect(button).toBeVisible();
  await page.getByLabel("Later").click();
  await expect(button).toHaveCount(0);
  await page.getByLabel("Settings").click();
  await page.evaluate(() => localStorage.setItem("test-retain", "yes"));
  const navigation = page.waitForRequest("**/?update=99.10.0");
  await button.click();
  await navigation;
  await page.waitForLoadState("domcontentloaded");
  await expect(page.getByText("Ocean sunset")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("test-retain"))).toBe(
    "yes",
  );
  await expect(page).toHaveURL("/");
});

test("watch details keep the image from the tapped card and updates leave playback alone", async ({
  page,
}) => {
  await page.route("**/?check-update", (r) =>
    r.fulfill({ headers: { "X-iTube-Version": "99.0.0" } }),
  );
  await fixture(page, "Off", false, "", false);
  const feedLogo = "https://yt3.ggpht.com/feed";
  await page.route("https://yt3.ggpht.com/**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"/>',
    }),
  );
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (!url.includes("/next")) return r.fallback();
    return r.fulfill({
      json: {
        videoMetadataRenderer: {
          owner: {
            videoOwnerRenderer: {
              title: { simpleText: "Full name" },
              thumbnail: {
                thumbnails: [{ url: "https://yt3.ggpht.com/changed" }],
              },
            },
          },
        },
      },
    });
  });
  await page.evaluate(
    (url) =>
      localStorage.setItem(
        "itube:logo:abcdefghijk",
        JSON.stringify({ url, expires: Date.now() + 60000 }),
      ),
    feedLogo,
  );
  await page.reload();
  await expect(page.locator("article .meta img").first()).toHaveAttribute(
    "src",
    feedLogo,
  );
  await page.getByText("Ocean sunset").click();
  await expect(page.locator(".title small b")).toHaveText("Full name");
  await expect(page.locator(".tools .author img")).toHaveAttribute(
    "src",
    feedLogo,
  );
  await expect(page.locator(".updatePrompt")).toHaveCount(0);
});

test("error reports are opt-in, redact exceptions and stop immediately when disabled", async ({
  page,
}) => {
  const reports: any[] = [];
  await page.route("**/diagnostics", (route) => {
    reports.push(route.request().postDataJSON());
    return route.fulfill({ status: 204 });
  });
  await fixture(page, "Off", false, "", false);
  const trigger = () =>
    page.evaluate(() =>
      window.dispatchEvent(
        new ErrorEvent("error", {
          message: "private video abcdefghijk",
          filename: "https://example.org/private",
        }),
      ),
    );
  await trigger();
  await page.getByLabel("Settings").click();
  await page.getByText("Privacy and storage", { exact: true }).click();
  const toggle = page.getByRole("switch", { name: "Share error reports" });
  await expect(toggle).not.toBeChecked();
  expect(reports).toEqual([]);
  await toggle.check();
  await trigger();
  await trigger();
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0]).toEqual({
    consent: true,
    version: expect.any(String),
    code: "runtime",
    standalone: false,
    online: true,
    hidden: false,
  });
  // Wait for acknowledgement before navigating. An interrupted delivery is retried.
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("itube:pendingError:runtime")),
    )
    .toBeNull();
  await page.reload();
  await page.getByLabel("Settings").click();
  await page.getByText("Privacy and storage", { exact: true }).click();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await trigger();
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByText("Ocean sunset").click();
  await expect(page.locator("video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  await page.locator("video").dispatchEvent("error");
  await expect(page.locator(".failure")).toBeVisible();
  expect(reports).toHaveLength(1);
});

test("a background error replaces the stream once and restores the position on return", async ({
  page,
}) => {
  const reports: any[] = [];
  await page.route("**/diagnostics", (r) => {
    reports.push(r.request().postDataJSON());
    return r.fulfill({ status: 204 });
  });
  let requests = 0;
  page.on("request", (r) => {
    if (
      r.url().endsWith("/relay") &&
      r.postDataJSON().url.includes("/player") &&
      JSON.parse(r.postDataJSON().body).context.client.clientName === "VISIONOS"
    )
      requests++;
  });
  const { tick } = await fixture(page, "Off");
  await tick(64);
  const video = page.locator("video");
  await page.evaluate(() => {
    localStorage.setItem("itube:reportErrors", "true");
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await video.evaluate((v: HTMLVideoElement) => {
    v.currentTime = 0;
    v.dispatchEvent(new Event("error"));
  });
  await expect.poll(() => reports.some((r) => r.code === "media")).toBe(true);
  await expect.poll(() => reports.some((r) => r.code === "track_hls")).toBe(true);
  expect(reports.find((r) => r.code === "media")).toMatchObject({
    hidden: true,
    resuming: true,
    engine: "native",
    consent: true,
  });
  expect(JSON.stringify(reports)).not.toContain("abcdefghijk");
  expect(requests).toBe(1);
  await expect(page.locator(".failure")).toHaveCount(0);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: false,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pageshow"));
  });
  await expect.poll(() => requests).toBe(2);
  await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  await expect
    .poll(async () => {
      await video.dispatchEvent("loadedmetadata");
      return video.getAttribute("data-time");
    })
    .toBe("64");
  await video.dispatchEvent("error");
  await expect(page.locator(".failure")).toBeVisible();
  expect(requests).toBe(2);
});

test("resume checks leave healthy and paused streams alone and refresh frozen playback", async ({
  page,
}) => {
  await page.clock.install();
  const { tick } = await fixture(page, "Off");
  await tick(33);
  const video = page.locator("video");
  const resume = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event("pagehide"));
      window.dispatchEvent(new Event("pageshow"));
    });
  await video.evaluate((v) =>
    Object.defineProperty(v, "paused", { configurable: true, value: true }),
  );
  await resume();
  await page.clock.fastForward(5000);
  await expect(video).toHaveJSProperty("paused", true);
  await video.evaluate((v) =>
    Object.defineProperty(v, "paused", { configurable: true, value: false }),
  );
  await resume();
  await tick(34);
  await page.clock.fastForward(5000);
  await page.getByLabel("Playback settings").dispatchEvent("click");
  await expect(page.getByText(/0 automatic stream recoveries/)).toBeAttached();
  await page.getByLabel("Close", { exact: true }).click();
  await resume();
  await page.clock.fastForward(5000);
  await page.getByLabel("Playback settings").dispatchEvent("click");
  await expect(page.getByText(/1 automatic stream recoveries/)).toBeAttached();
});

// Tests that require preloading must not depend on Chromium's fluctuating
// connection estimate. Slow, cellular and data-saving paths have separate tests.
async function healthyNetwork(page: Page) {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "connection", {
      value: Object.assign(new EventTarget(), {
        effectiveType: "4g",
        downlink: 10,
        rtt: 40,
      }),
    }),
  );
}
function lookups(page: import("@playwright/test").Page) {
  const ids: string[] = [];
  page.on("request", (r) => {
    if (!r.url().endsWith("/relay")) return;
    const { url, body } = r.postDataJSON();
    if (!url.includes("/player")) return;
    const req = JSON.parse(body);
    if (req.context.client.clientName === "VISIONOS") ids.push(req.videoId);
  });
  return ids;
}

test("a settled feed prepares one stream and playback reuses it", async ({
  page,
}) => {
  await healthyNetwork(page);
  const ids = lookups(page);
  await fixture(page, "Off", false, "", false);
  await expect.poll(() => ids.length).toBe(1);
  await page.locator('[data-prepare="' + ids[0] + '"]').click();
  await expect(page.locator("video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  await page.getByLabel("Playback settings").dispatchEvent("click");
  await expect(page.getByText(/Format checks/)).toBeAttached();
  await expect(page.getByText(/Stream lookup.*prepared/)).toBeAttached();
  expect(ids).toHaveLength(1);
});

test("data saving prevents speculation without blocking playback", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "connection", {
      value: Object.assign(new EventTarget(), { saveData: true }),
    }),
  );
  const ids = lookups(page);
  await page.clock.install();
  await fixture(page, "Off", false, "", false);
  await page.clock.fastForward(2500);
  expect(ids).toHaveLength(0);
  await page.getByText("Ocean sunset").click();
  await expect(page.locator("video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  expect(ids).toHaveLength(1);
});

for (const mode of ["stall", "offline", "expired", "silent"])
  test("position survives recovery · " + mode + "", async ({ page }) => {
    await page.clock.install();
    const ids = lookups(page);
    const { tick } = await fixture(page, "Off");
    await tick(64);
    const video = page.locator("video");
    const online = (value: boolean) =>
      page.evaluate((value) => {
        Object.defineProperty(navigator, "onLine", {
          value,
          configurable: true,
        });
        dispatchEvent(new Event(value ? "online" : "offline"));
      }, value);
    if (mode === "silent") {
      await page.clock.runFor(12500);
    } else if (mode === "stall") {
      await video.dispatchEvent("waiting");
      await page.clock.fastForward(8100);
    } else if (mode === "expired") {
      await video.evaluate((v) => {
        Object.defineProperty(v, "error", {
          value: { code: 2 },
          configurable: true,
        });
        v.dispatchEvent(new Event("error"));
        delete (v as any).error;
      });
    } else {
      await online(false);
      await video.dispatchEvent("error");
      await expect(page.locator(".failure")).toContainText("offline");
      expect(ids).toHaveLength(1);
      await online(true);
    }
    await expect.poll(() => ids.length).toBe(2);
    await expect
      .poll(async () => {
        await video.evaluate((v: HTMLVideoElement) => {
          v.currentTime = 0;
          v.dispatchEvent(new Event("loadedmetadata"));
        });
        return video.getAttribute("data-time");
      })
      .toBe("64");
    await video.dispatchEvent("waiting");
    await page.clock.fastForward(8100);
    await expect(page.locator(".failure")).toBeVisible();
    expect(ids).toHaveLength(2);
  });

for (const share of [false, true])
  test(
    "performance sharing is independent of error reports · " + share,
    async ({ page }) => {
      const reports: any[] = [];
      await page.route("**/diagnostics", (r) => {
        reports.push(r.request().postDataJSON());
        return r.fulfill({ status: 204 });
      });
      await fixture(page, "Off", false, "", false);
      await page.getByLabel("Settings").click();
      await page.getByText("Privacy and storage", { exact: true }).click();
      const toggle = page.getByRole("switch", {
        name: "Share playback performance",
      });
      await expect(toggle).not.toBeChecked();
      await (
        share
          ? toggle
          : page.getByRole("switch", { name: "Share error reports" })
      ).check();
      await page.getByLabel("Close", { exact: true }).click();
      await page.getByText("Ocean sunset").click();
      const video = page.locator("video");
      await expect(video).toHaveAttribute("data-stream", /googlevideo/);
      await video.dispatchEvent("waiting");
      await video.dispatchEvent("waiting");
      await video.dispatchEvent("playing");
      await page.getByLabel("Minimize").click();
      await page.getByLabel("Close player").click();
      await expect(video).toHaveCount(0);
      const local = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("itube:releaseStats") || "[]"),
      );
      expect(local[0]).toMatchObject({
        plays: 1,
        stalls: 1,
        start: expect.any(Number),
      });
      expect(JSON.stringify(local)).not.toContain("abcdefghijk");
      if (share) {
        await expect.poll(() => reports.length).toBe(1);
        expect(
          reports[0].imageHitPercent === null ||
            Number.isInteger(reports[0].imageHitPercent),
        ).toBe(true);
        expect(reports[0]).toEqual({
          consent: true,
          version: expect.any(String),
          code: "performance",
          denials: 0,
          recoveries: 0,
          recovered: 0,
          failures: 0,
          reused: false,
          imageHitPercent: reports[0].imageHitPercent,
          prepared: expect.any(Boolean),
          timing: "playing",
          startMs: expect.any(Number),
          apiMs: expect.any(Number),
          stalls: 1,
          waitMs: expect.any(Number),
          stallsPerMinute: null,
        });
      } else expect(reports).toEqual([]);
    },
  );

test("stale prepared streams expire before selection", async ({ page }) => {
  const ids = lookups(page);
  await page.clock.install();
  await healthyNetwork(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:previews",
      "false",
    ),
  );
  await fixture(page, "Off", false, "", false);
  await page.clock.fastForward(1400);
  await expect.poll(() => ids.length).toBe(1);
  await page.clock.fastForward(91000);
  await page.locator('[data-prepare="' + ids[0] + '"]').click();
  await expect(page.locator("video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  expect(ids).toEqual([ids[0], ids[0]]);
});

test("relaunch restores encrypted cards, scroll, filter and back stack", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 575 });
  const { stats } = await fixture(page, "Off", false, "", false);
  await page.getByRole("button", { name: "Unwatched" }).click();
  await page.evaluate(() => window.scrollTo(0, 170));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(170);
  await page.getByLabel("Search", { exact: true }).dispatchEvent("click");
  await expect(page.getByLabel("Search YouTube")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("test-relaunch", "yes"));
  await expect
    .poll(() =>
      page.evaluate(() =>
        ["feeds", "visits"].every(
          (s) => !!localStorage.getItem("itube:snapshot:" + s),
        ),
      ),
    )
    .toBe(true);
  await page.waitForTimeout(300);
  const stored = await page.evaluate(() =>
    localStorage.getItem("itube:snapshot:feeds"),
  );
  expect(stored).not.toContain("Ocean sunset");
  const count = stats.feed;
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page.getByLabel("Search YouTube")).toBeVisible();
  await page.getByLabel("Back", { exact: true }).click();
  await expect(page.locator("article")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Unwatched" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(170);
  expect(stats.feed).toBe(count);
});

for (const reduced of [true, false])
  test(
    "card transitions and ambient playback respect motion preferences · " +
      reduced,
    async ({ page }) => {
      await page.emulateMedia({
        reducedMotion: reduced ? "reduce" : "no-preference",
      });
      await fixture(page, "Off", false, "", false);
      await page.unroute("https://**/*");
      await page.context().route("https://i.ytimg.com/**", (r) =>
        r.fulfill({
          headers: { "access-control-allow-origin": "*" },
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect fill="red" width="640" height="360"/></svg>',
        }),
      );
      await page.reload();
      await expect(page.locator("article .thumb img").first()).toBeVisible();
      await page.evaluate(() => {
        const proto = HTMLMediaElement.prototype;
        Object.defineProperty(proto, "readyState", { get: () => 4 });
        Object.defineProperty(HTMLVideoElement.prototype, "videoWidth", {
          get: () => 640,
        });
        CanvasRenderingContext2D.prototype.drawImage = function () {
          this.fillRect(0, 0, 1, 1);
        };
        const w = window as any;
        w.moves = 0;
        new MutationObserver((list) => {
          for (const r of list)
            for (const el of r.addedNodes)
              if (
                el instanceof HTMLElement &&
                el.classList.contains("movingPoster")
              )
                w.moves++;
        }).observe(document.body, { childList: true });
      });
      await page.getByText("Ocean sunset").click();
      const canvas = page.locator(".ambient canvas").first();
      await expect(canvas).toBeAttached();
      if (!reduced) await expect(canvas).toHaveAttribute("data-active", "true");
      else await expect(canvas).not.toHaveAttribute("data-active", "true");
      await expect
        .poll(() => page.evaluate(() => (window as any).moves))
        .toBe(reduced ? 0 : 1);
      await page.getByLabel("Playback settings").click();
      await page.getByRole("switch", { name: "Ambient mode" }).uncheck();
      await expect(canvas).toHaveCount(0);
      await page.getByLabel("Close", { exact: true }).click();
      await page.getByLabel("Minimize").click();
      await page.getByLabel("Close player").click();
      await expect
        .poll(() => page.evaluate(() => (window as any).moves))
        .toBe(reduced ? 0 : 2);
    },
  );

test("installed edge drag shows the previous channel and releases on hide", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await fixture(page, "Off", false, "", false);
  await page.getByLabel("Search", { exact: true }).click();
  await page.locator("main").evaluate((target) => {
    for (const [name, x] of [
      ["touchstart", 60],
      ["touchmove", 165],
    ] as const) {
      const event = new Event(name, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", {
        value: [{ clientX: x, clientY: 270 }],
      });
      target.dispatchEvent(event);
    }
  });
  await expect(page.locator(".backPreview")).toContainText("Blue");
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator(".backPreview")).toHaveCount(0);
  await expect(page.locator(".slidingBack")).toHaveCount(0);
});
test("edge navigation previews the destination, cancels and commits once", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.getByLabel("Search", { exact: true }).click();
  const main = page.locator("main");
  async function send(name: string, x = 0) {
    await main.evaluate(
      (target, [name, x]: [string, number]) => {
        const event = new Event(name, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "touches", {
          value: x ? [{ clientX: x, clientY: 270 }] : [],
        });
        target.dispatchEvent(event);
      },
      [name, x] as [string, number],
    );
  }
  await send("touchstart", 12);
  await send("touchmove", 174);
  await expect(page.locator(".backPreview")).toContainText("Home");
  await expect(main).toHaveCSS("translate", "162px");
  await send("touchcancel");
  await expect(page.locator(".backPreview")).toHaveCount(0);
  await expect(page.getByLabel("Search YouTube")).toBeVisible();
  await send("touchstart", 15);
  await send("touchmove", 320);
  await send("touchmove", 192);
  await send("touchend");
  await expect(page.locator(".backPreview")).toHaveCount(0);
  await expect(page.getByLabel("Search YouTube")).toBeVisible();
  await send("touchstart", 15);
  await send("touchmove", 270);
  await send("touchend");
  await expect(page.getByText("Ocean sunset")).toBeVisible();
  await expect(page.locator(".backPreview")).toHaveCount(0);
  await expect(main).toHaveCSS("translate", "none");
});

test("loading skeletons match the feed while its first page is pending", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/relay", async (r) => {
    if (r.request().postDataJSON().url.includes("/browse")) await wait;
    return r.fallback();
  });
  await page.getByRole("button", { name: "Subscriptions" }).click();
  try {
    await expect(page.locator(".placeholderCard")).toHaveCount(3);
    await expect(page.locator(".placeholderCaption i").first()).toBeVisible();
  } finally {
    release();
  }
  await expect(page.locator(".placeholderCard")).toHaveCount(0);
});

test("touch swipe from the watch edge keeps the same video in the mini-player", async ({
  page,
}) => {
  await fixture(page, "Off");
  const player = await page.locator("video").elementHandle();
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  for (const [type, x] of [
    ["touchStart", 14],
    ["touchMove", 63],
    ["touchMove", 245],
    ["touchEnd", 0],
  ] as const) {
    await touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x, y: 280 }] : [],
    });
  }
  await expect(page.locator(".mini video")).toHaveCount(1);
  expect(await player!.evaluate((v) => v.isConnected)).toBe(true);
  await expect(page.locator(".backPreview")).toHaveCount(0);
});

test("saved queue survives cold launch, unreadable feed data falls back to the network", async ({
  page,
}) => {
  const { stats } = await fixture(page, "Off", false, "", false);
  await page
    .locator("article")
    .filter({ hasText: "Lake" })
    .getByLabel("Video options")
    .click();
  await page.getByText("Add to queue").click();
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("itube:snapshot:queue")),
    )
    .toBeTruthy();
  await page.evaluate(() => {
    sessionStorage.setItem("test-relaunch", "yes");
    localStorage.setItem("itube:snapshot:feeds", "invalid!");
  });
  const count = stats.feed;
  await page.goto("about:blank");
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(2);
  expect(stats.feed).toBeGreaterThan(count);
  await page.getByLabel("Queue", { exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("Lake");
});

test("a noncancelable move on the pinned sheet header still dismisses after a scroll", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.getByLabel("Playback settings").click();
  const dialog = page.getByRole("dialog");
  await dialog.evaluate((el) => {
    el.scrollTop = 230;
    const header = el.querySelector("header")!;
    const touch = (name: string, y: number) => {
      const event = new Event(name, { bubbles: true, cancelable: false });
      Object.defineProperty(event, "touches", {
        value: y ? [{ clientX: 140, clientY: y }] : [],
      });
      header.dispatchEvent(event);
    };
    touch("touchstart", 200);
    touch("touchmove", 340);
    touch("touchend", 0);
  });
  await expect(dialog).toHaveCount(0);
});

test("feed playback waits for one visible card, mutes each new preview and suspends in background", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 575 });
  const ids = lookups(page);
  await page.clock.install();
  await fixture(page, "Off", false, "", false);
  const clip = page.locator(".feedPlayback video");
  await page.clock.fastForward(400);
  await expect(clip).toHaveCount(0);
  await expect.poll(() => ids).toEqual(["abcdefghijk"]);
  await page.clock.fastForward(850);
  await expect(clip).toHaveAttribute("data-stream", /googlevideo/);
  expect(ids).toEqual(["abcdefghijk"]);
  await expect(clip).toHaveJSProperty("playsInline", true);
  await expect(clip).toHaveJSProperty("muted", true);
  await page.getByLabel("Unmute preview").click();
  await expect(clip).toHaveJSProperty("muted", false);
  await page.evaluate(() => scrollTo(0, 245));
  await expect(clip).toHaveCount(0);
  await page.clock.fastForward(1000);
  await expect(clip).toHaveAttribute("data-stream", /googlevideo/);
  await expect(clip).toHaveJSProperty("muted", true);
  expect(ids).toEqual(["abcdefghijk", "12345678901"]);
  const hide = (value: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", { value, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    }, value);
  await hide(true);
  await page.clock.fastForward(2000);
  await expect(clip).toHaveCount(0);
  await hide(false);
  await expect(clip).toHaveCount(1);
});

test("feed playback offers captions and seeking, transfers position, never writes preview history", async ({
  page,
}) => {
  const ids = lookups(page);
  const { tick, stats } = await fixture(page, "Off", false, "", false);
  const clip = page.locator(".feedPlayback.ready video");
  await expect(clip).toBeVisible();
  const id = ids[0];
  await clip.evaluate((v: HTMLVideoElement) => {
    v.addTextTrack("captions", "English", "en");
    v.dispatchEvent(new Event("loadedmetadata"));
  });
  const cc = page.getByLabel("Preview captions");
  await expect(cc).toHaveAttribute("aria-pressed", "true");
  await cc.click();
  await expect
    .poll(() => clip.evaluate((v: HTMLVideoElement) => v.textTracks[0].mode))
    .toBe("disabled");
  for (let n = 1; n < 14; n++) await tick(n);
  expect(stats.writes).toBe(0);
  expect(
    await page.evaluate(
      (id) =>
        localStorage.getItem(
          "itube:profile:00000000-0000-4000-8000-000000000001:pos:" + id,
        ),
      id,
    ),
  ).toBeNull();
  const seek = page.getByLabel("Seek preview");
  const rail = (await page.locator(".previewRail").boundingBox())!;
  const dot = (await page.locator(".previewRail i").boundingBox())!;
  expect(dot.y + dot.height / 2).toBeCloseTo(rail.y + rail.height / 2, 1);
  expect(dot.y + dot.height).toBeLessThanOrEqual(
    (await seek.boundingBox())!.y + 26,
  );
  await seek.evaluate((el: HTMLInputElement) => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(el, "4.5");
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await expect(clip).toHaveJSProperty("currentTime", 4.5);
  const original = await clip.elementHandle();
  await page.locator('[data-prepare="' + id + '"] .thumb').click();
  await expect(clip).toHaveCount(0);
  const watch = page.locator(".watch video");
  await expect(watch).toHaveAttribute("data-stream", /googlevideo/);
  expect(
    await original!.evaluate(
      (v) => v === document.querySelector(".watch video"),
    ),
  ).toBe(true);
  await expect(watch).toHaveJSProperty("muted", false);
  await expect(watch).toHaveJSProperty("currentTime", 4.5);
  expect(ids).toEqual([id]);
  await page.getByLabel("Minimize").click();
  await expect(page.locator(".mini video")).toHaveCount(1);
  await page.waitForTimeout(1000);
  await expect(page.locator("video")).toHaveCount(1);
});

test("feed playback toggle persists and comments suppress previews", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const clip = page.locator(".feedPlayback.ready video");
  await expect(clip).toBeVisible();
  await page.getByLabel("Open comments").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(clip).toHaveCount(0);
  await page.getByLabel("Close", { exact: true }).click();
  await expect(clip).toBeVisible();
  await page.getByLabel("Settings").click();
  await page.getByText("Feed and previews", { exact: true }).click();
  await expect(clip).toHaveCount(0);
  const toggle = page.getByRole("switch", { name: "Playback in feeds" });
  await toggle.uncheck();
  await page.reload();
  await page.getByLabel("Settings").click();
  await page.getByText("Feed and previews", { exact: true }).click();
  await expect(toggle).not.toBeChecked();
  await page.getByLabel("Close", { exact: true }).click();
  await page.waitForTimeout(1100);
  await expect(page.locator("video")).toHaveCount(0);
});

test("feed playback is silent on autoplay rejection and watch remains available", async ({
  page,
}) => {
  const ids = lookups(page);
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = async function () {
      if (this.closest(".feedPlayback")) {
        document.body.dataset.blocked = "yes";
        throw new DOMException("blocked", "NotAllowedError");
      }
      return play.call(this);
    };
  });
  await expect(page.locator("body")).toHaveAttribute("data-blocked", "yes");
  await expect(page.locator(".feedPlayback video")).toHaveJSProperty("muted",true);
  await expect(page.getByRole("button",{name:"Play preview"})).toBeVisible();
  await expect(page.locator(".feedPlayback.ready,.toast,.failure")).toHaveCount(0);
  await page.locator('[data-prepare="' + ids[0] + '"]').click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
});

test("feed playback is available on search results and excluded from subscriptions", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/search"))
      return r.fallback();
    return r.fulfill({
      json: {
        contents: [
          {
            videoRenderer: {
              title: { simpleText: "Search match" },
              videoId: "zyxwvutsrqp",
            },
          },
        ],
      },
    });
  });
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Search YouTube").fill("demo");
  await page.getByLabel("Submit search").click();
  await expect(
    page
      .locator("article")
      .filter({ hasText: "Search match" })
      .locator(".feedPlayback.ready"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Subscriptions" }).click();
  await expect(page.getByText("Ocean sunset")).toBeVisible();
  await page.waitForTimeout(1050);
  await expect(page.locator(".feedPlayback")).toHaveCount(0);
});

test.describe("Shorts toolbar", () => {
  test.use({ hasTouch: true, isMobile: true });
  test("Shorts scrubber changes color and keeps the marker inside the video", async ({
    page,
  }) => {
    const ids = lookups(page);
    let sessions = 0;
    page.on("request", (r) => {
      if (
        r.url().endsWith("/relay") &&
        r.postDataJSON().url.includes("sw.js_data")
      )
        sessions++;
    });
    await fixture(page, "Off", false, "", false);
    let calls = 0;
    let resume!: () => void;
    const pending = new Promise<void>((resolve) => (resume = resolve));
    await page.route("**/relay", async (route) => {
      const req = route.request().postDataJSON();
      if (!req.url.includes("/reel_watch_sequence")) return route.fallback();
      const next = ++calls > 1;
      if (next) await pending;
      return route.fulfill({
        json: {
          entries: [
            {
              command: {
                reelWatchEndpoint: {
                  videoId: next ? "zyxwvutsrqp" : "12345678901",
                },
              },
            },
          ],
          continuation: next ? "" : "next",
        },
      });
    });
    try {
      await page.getByLabel("Watch Shorts").tap();
      const input = page.getByLabel("Seek", { exact: true });
      await expect(input).toBeVisible();
      const rail = page.locator(".rail"),
        played = rail.locator("i").first(),
        dot = page.locator(".track > span");
      await expect(played).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(dot).toHaveCSS("opacity", "0");
      const r = (await input.boundingBox())!;
      const y = r.y + r.height - 4;
      await page.mouse.move(100, y);
      await page.mouse.down();
      await page.mouse.move(r.width - 1, y);
      await expect(played).toHaveCSS("background-color", "rgb(250, 23, 67)");
      await expect(dot).toHaveCSS("opacity", "1");
      await expect(dot).toHaveCSS("background-color", "rgb(250, 23, 67)");
      const marker = (await dot.boundingBox())!,
        line = (await rail.boundingBox())!;
      expect(marker.y + marker.height / 2).toBeCloseTo(
        line.y + line.height / 2,
        1,
      );
      expect(marker.x + marker.width).toBeLessThanOrEqual(r.width);
      expect(marker.y + marker.height).toBeLessThanOrEqual(r.y + r.height);
      await page.mouse.up();
      await expect(dot).toHaveCSS("opacity", "0");
      await page.touchscreen.tap(150, y);
      await expect(dot).toHaveCSS("opacity", "1");
      await expect(played).toHaveCSS("background-color", "rgb(255, 255, 255)");
    } finally {
      resume();
    }
    await expect.poll(() => ids.includes("zyxwvutsrqp")).toBe(true);
    expect(sessions).toBe(2);
  });
  test("top-row taps stay separate from the video across navigation and sheets", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (route) => {
      if (!route.request().postDataJSON().url.includes("/reel_watch_sequence"))
        return route.fallback();
      return route.fulfill({
        json: {
          entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
            command: { reelWatchEndpoint: { videoId } },
          })),
        },
      });
    });
    await page.evaluate(() =>
      document.documentElement.style.setProperty("--safe", "47px"),
    );
    const short = page.locator(".reel");
    const open = async () => {
      await page.getByLabel("Watch Shorts").tap();
      await expect(short.locator("video")).toHaveAttribute(
        "data-stream",
        /googlevideo/,
      );
    };
    const top = short.locator(".playerTop");
    const tap = async (label: string) => {
      const button = top.getByRole("button", { name: label, exact: true });
      const box = (await button.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y + box.height / 2).toBe(47 + 24);
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      expect(await short.locator(".tapFlash").count()).toBe(0);
    };
    await open();
    await tap("Playback settings");
    await expect(page.getByRole("dialog", { name: "Playback" })).toBeVisible();
    await page.getByLabel("Close", { exact: true }).tap();
    await tap("More options");
    await expect(
      page.getByRole("dialog", { name: "Video options" }),
    ).toBeVisible();
    await page.getByLabel("Close", { exact: true }).tap();
    await tap("Back to feed");
    await expect(short).toHaveCount(0);
    await open();
    await tap("Search");
    await expect(page.getByLabel("Search YouTube")).toBeVisible();
    await page.getByLabel("Back", { exact: true }).tap();
    await open();
    await expect(short.locator("video")).toHaveCSS("pointer-events", "none");
    const surface = short.getByRole("button", { name: /^(Play|Pause) Short$/ });
    const row = (await top.boundingBox())!;
    expect((await surface.boundingBox())!.y).toBeGreaterThanOrEqual(
      row.y + row.height,
    );
    expect(
      await page.evaluate(
        () => !!document.elementFromPoint(155, 69)?.closest(".playerTop"),
      ),
    ).toBe(true);
    await page.touchscreen.tap(155, 69);
    expect(await short.locator(".tapFlash").count()).toBe(0);
    await page.touchscreen.tap(155, 380);
    await expect(short.locator(".tapFlash")).toBeVisible();
  });
});

test("mini grip expands continuously, cancels and retains playback", async ({
  page,
}) => {
  await fixture(page, "Off");
  const node = await page.locator("video").elementHandle();
  await page.getByLabel("Minimize").click();
  const dock = page.locator(".mini .dock");
  await expect(dock).toHaveCSS("transform", "none");
  const before = (await dock.boundingBox())!;
  const grip = (await page.locator(".expandGrip").boundingBox())!;
  const x = grip.x + grip.width / 2,
    y = grip.y + grip.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 90, { steps: 5 });
  expect((await dock.boundingBox())!.width).toBeGreaterThan(before.width + 30);
  await page.mouse.move(x, y - 17);
  await page.mouse.up();
  await expect(dock).toHaveCSS("transform", "none");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 185, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".watch video")).toBeVisible();
  expect(
    await node!.evaluate((v) => v === document.querySelector(".watch video")),
  ).toBe(true);
});
test("next Short reuses the prepared video and a hold never becomes a tap or swipe", async ({
  page,
}) => {
  await healthyNetwork(page);
  // Exercise explicit media preparation even where Safari defaults to lookup only.
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:lookupOnly",
      "false",
    ),
  );
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => {
    const create = document.createElement.bind(document);
    document.createElement = ((name: string, ...args: any[]) => {
      const node = create(name, ...args);
      if (name === "video") (window as any).lastVideo = node;
      return node;
    }) as typeof document.createElement;
  });
  await page.route("**/relay", (route) => {
    if (!route.request().postDataJSON().url.includes("/reel_watch_sequence"))
      return route.fallback();
    return route.fulfill({
      json: {
        entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
          command: { reelWatchEndpoint: { videoId } },
        })),
      },
    });
  });
  await page.getByLabel("Watch Shorts").click();
  const video = page.locator(".reel video");
  await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  await video.evaluate((v: HTMLVideoElement) => (v.playbackRate = 1.5));
  await page.mouse.move(160, 330);
  await page.mouse.down();
  await expect(video).toHaveJSProperty("playbackRate", 2);
  await expect(page.locator(".fast")).toBeVisible();
  await page.mouse.move(160, 195);
  await page.mouse.up();
  await expect(video).toHaveJSProperty("playbackRate", 1.5);
  expect(await page.locator(".tapFlash").count()).toBe(0);
  await page.waitForFunction(() => {
    const v = (window as any).lastVideo;
    return v && !v.isConnected && v.dataset.stream;
  });
  const prepared = await page.evaluateHandle(() => (window as any).lastVideo);
  await page.mouse.move(160, 380);
  await page.mouse.down();
  await page.mouse.move(160, 180);
  await page.mouse.up();
  await expect
    .poll(() =>
      prepared.evaluate((v) => v === document.querySelector(".reel video")),
    )
    .toBe(true);
  await expect(video).toHaveJSProperty("muted", false);
  await page.getByLabel("Playback settings").click();
  await expect(page.getByText(/Reused short player/)).toBeAttached();
  await page.getByLabel("Close", { exact: true }).click();
  await page.waitForFunction(
    () => {
      const v = (window as any).lastVideo;
      return v && !v.isConnected && v.dataset.stream;
    },
    null,
    { timeout: 5000 },
  );
  const previous = await page.evaluateHandle(() => (window as any).lastVideo);
  await page.mouse.move(160, 180);
  await page.mouse.down();
  await page.mouse.move(160, 420);
  await expect(page.locator(".swipePreview.behind")).toHaveCSS(
    "background-image",
    /ytimg/,
  );
  await page.mouse.up();
  await expect
    .poll(() =>
      previous.evaluate((v) => v === document.querySelector(".reel video")),
    )
    .toBe(true);
});

test("HLS quality follows reported networks without guessing from speed", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Uses Chromium MediaSource");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      value: Object.assign(new EventTarget(), {
        type: "wifi",
        effectiveType: "4g",
      }),
    });
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:previews",
      "false",
    );
  });
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => {
    HTMLMediaElement.prototype.canPlayType = () => "";
  });
  await page.route("https://test.googlevideo.com/**", (r) =>
    r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "application/vnd.apple.mpegurl",
      body: r.request().url().endsWith("stream.m3u8")
        ? "#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=400000,RESOLUTION=640x360\nlow.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1280x720\nhigh.m3u8\n"
        : "#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXT-X-MEDIA-SEQUENCE:0\n",
    }),
  );
  await page.getByText("Ocean sunset").click();
  await page.getByLabel("Playback settings").click();
  const quality = page.getByLabel("Quality", { exact: true });
  await expect(quality).toHaveValue("auto");
  const change = (name: string) =>
    page.evaluate((name) => {
      const net = (navigator as any).connection;
      net.type = name;
      net.dispatchEvent(new Event("change"));
    }, name);
  await quality.selectOption("high");
  await change("cellular");
  await expect(quality).toHaveValue("auto");
  await quality.selectOption("save");
  await change("wifi");
  await expect(quality).toHaveValue("high");
  await change("");
  await expect(quality).toHaveValue("auto");
  await change("cellular");
  await expect(quality).toHaveValue("save");
});

test("playback by release shows local frame and buffering totals alongside an earlier release", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      return requestAnimationFrame((now) =>
        cb(now, {} as VideoFrameCallbackMetadata),
      );
    };
    localStorage.setItem(
      "itube:releaseStats",
      JSON.stringify([
        {
          version: "previous",
          plays: 2,
          start: 1200,
          prepared: 1,
          reused: 0,
          frames: 40,
          dropped: 1,
          stalls: 0,
          wait: 0,
          seconds: 20,
          hits: 2,
          images: 4,
        },
      ]),
    );
  });
  await fixture(page, "Off");
  const video = page.locator(".watch video");
  await video.evaluate((v: HTMLVideoElement) => {
    Object.defineProperty(v, "getVideoPlaybackQuality", {
      value: () => ({ totalVideoFrames: 500, droppedVideoFrames: 3 }),
    });
    v.dispatchEvent(new Event("waiting"));
    v.dispatchEvent(new Event("playing"));
  });
  await page.getByLabel("Minimize").click();
  await page.getByLabel("Close player").click();
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Diagnostics", { exact: true }).click();
  await page.getByText("Playback by release", { exact: true }).click();
  const totals = page.locator(".releaseStats");
  await expect(totals.locator("section").first()).toContainText(
    "Selection to player",
  );
  await expect(totals.locator("section").first()).toContainText(
    "Video first frame",
  );
  await expect(totals.locator("section").first()).toContainText(
    "URL to first frame",
  );
  await expect(totals.locator("section").first()).toContainText("3 / 500");
  await expect(totals.locator("section").last()).toContainText("600 ms");
  await expect(totals.locator("section").last()).toContainText("50%");
});

test("feed lookahead reverses with scroll direction", async ({ page }) => {
  await page.addInitScript(() => {
    const IO = window.IntersectionObserver;
    window.IntersectionObserver = class extends IO {
      constructor(
        callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        super(callback, options);
        if (options?.rootMargin?.includes("1680px"))
          document.documentElement.dataset.ahead = options.rootMargin;
      }
    };
  });
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => (document.body.style.minHeight = "4000px"));
  await expect(page.locator("html")).toHaveAttribute(
    "data-ahead",
    "480px 0px 1680px",
  );
  await page.evaluate(() => window.scrollTo(0, 700));
  await page.waitForFunction(() => scrollY === 700);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await page.evaluate(() => window.scrollTo(0, 450));
  await expect(page.locator("html")).toHaveAttribute(
    "data-ahead",
    "1680px 0px 480px",
  );
});

test("watch rating survives minimizing and playlist edits require an explicit choice", async ({
  page,
}) => {
  await fixture(page, "Off");
  const edits: any[] = [];
  await page.route("**/relay", (r) => {
    const { url, headers, body } = r.request().postDataJSON();
    if (url.includes("get_add_to_playlist"))
      return r.fulfill({
        json: {
          playlists: [
            {
              playlistAddToOptionRenderer: {
                playlistId: "WL",
                title: { simpleText: "Watch later" },
                containsSelectedVideos: "NONE",
              },
            },
            {
              playlistAddToOptionRenderer: {
                playlistId: "PLtest",
                title: { simpleText: "Existing" },
                containsSelectedVideos: "ALL",
              },
            },
          ],
        },
      });
    if (!url.includes("edit_playlist")) return r.fallback();
    expect(headers.authorization).toBe("Bearer test");
    edits.push(JSON.parse(body));
    return r.fulfill({ json: { status: "STATUS_SUCCEEDED" } });
  });
  await expect(page.getByLabel("Like", { exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("Minimize").click();
  await expect(page.getByLabel("Like video").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByLabel("Save video", { exact: true }).first().click();
  await expect(page.getByLabel("Remove from Existing")).toBeVisible();
  expect(edits).toHaveLength(0);
  await page.getByLabel("Add to Watch later").click();
  await expect(page.getByText("Added to Watch later")).toBeVisible();
  expect(edits[0]).toMatchObject({
    playlistId: "WL",
    actions: [{ action: "ACTION_ADD_VIDEO", addedVideoId: "abcdefghijk" }],
  });
  await page.getByLabel("Save video", { exact: true }).first().click();
  await page.getByLabel("Remove from Existing").click();
  await expect(page.getByText("Removed from Existing")).toBeVisible();
  expect(edits[1]).toMatchObject({
    playlistId: "PLtest",
    actions: [
      {
        action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID",
        removedVideoId: "abcdefghijk",
      },
    ],
  });
});
test("rating and replying use the selected comment commands", async ({
  page,
}) => {
  await fixture(page, "Off");
  const writes: any[] = [];
  await page.route("**/relay", (r) => {
    const { url, headers, body } = r.request().postDataJSON();
    if (!url.includes("/comment/")) return r.fallback();
    expect(headers.authorization).toBe("Bearer test");
    writes.push(JSON.parse(body));
    return r.fulfill({
      json: { actionResults: [{ status: "STATUS_SUCCEEDED" }] },
    });
  });
  await page.locator(".commentCard .preview").click();
  const row = page.locator(".comment").first();
  await row.getByLabel("Like comment", { exact: true }).click();
  await expect(row.getByLabel("Like comment", { exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(row.getByLabel("Like comment", { exact: true })).toBeEnabled();
  expect(writes[0].actions).toEqual(["testLike"]);
  expect(writes[0].context.client.clientName).toBe("TVHTML5");
  await row.getByLabel("Reply", { exact: true }).click();
  await row.getByLabel("Public reply").fill("Test reply");
  expect(writes).toHaveLength(1);
  await row.getByText("Post public reply").click();
  await expect(row.getByText("Reply sent to YouTube.")).toBeVisible();
  expect(writes[1]).toMatchObject({
    commentText: "Test reply",
    createReplyParams: "testReply",
  });
});
test("search filters request channels and lead to a channel feed", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const id = "UC" + "a".repeat(22);
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/search")) return r.fallback();
    const req = JSON.parse(body);
    if (req.params) expect(req.params).toBe("EgIQAg%3D%3D");
    return r.fulfill({
      json: {
        contents: req.params
          ? [
              {
                channelRenderer: {
                  channelId: id,
                  subscriberCountText: { simpleText: "42 subscribers" },
                  title: { simpleText: "Blue Channel" },
                },
              },
            ]
          : [],
      },
    });
  });
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Search YouTube").fill("ocean");
  await page.getByLabel("Search YouTube").press("Enter");
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  await expect(page.getByText("Channel · 42 subscribers")).toBeVisible();
  await page.getByRole("button", { name: /Blue Channel/ }).click();
  await expect(page.locator("header")).toContainText("Blue Channel");
});
test("previous follows actual selections and stops at the first video", async ({
  page,
}) => {
  await fixture(page, "Off");
  await expect(page.getByLabel("Previous video")).toBeDisabled();
  await page.getByLabel("Next video", { exact: true }).click();
  await expect(page.getByLabel("Previous video")).toBeEnabled();
  await page.getByLabel("Previous video").click();
  await expect(page.getByLabel("Previous video")).toBeDisabled();
});
test("Home only sends an offered feedback token after a tap", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const writes: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("/browse"))
      return r.fulfill({
        json: {
          contents: [
            {
              videoRenderer: {
                title: { simpleText: "New recommendation" },
                videoId: "99999999999",
                menu: {
                  menuServiceItemRenderer: {
                    text: { simpleText: "Not interested" },
                    serviceEndpoint: {
                      feedbackEndpoint: { feedbackToken: "only-this" },
                    },
                  },
                },
              },
            },
          ],
        },
      });
    if (!url.includes("/feedback")) return r.fallback();
    writes.push(...JSON.parse(body).feedbackTokens);
    return r.fulfill({ json: { feedbackResponses: [{ isProcessed: true }] } });
  });
  await page.getByLabel("Refresh", { exact: true }).click();
  const card = page
    .locator("article")
    .filter({ hasText: "New recommendation" });
  await card.getByLabel("Video options").click();
  expect(writes).toEqual([]);
  await page.getByText("Not interested", { exact: true }).click();
  await expect(card).toHaveCount(0);
  expect(writes).toEqual(["only-this"]);
});
test("editing a recent search immediately requests suggestions", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:search",
      JSON.stringify(["ocean"]),
    ),
  );
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("suggestqueries"))
      return r.fallback();
    return r.fulfill({
      body: 'window.google.ac.h(["ocean",[["ocean waves"]]])',
    });
  });
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Search YouTube").fill("o");
  await expect(page.locator(".suggestions strong")).toHaveText("ocean");
  await page.getByLabel("Search YouTube").fill("");
  await page.getByLabel("Edit ocean").click();
  await expect(page.getByText("ocean waves", { exact: true })).toBeVisible();
});

test("Home comparison uses the same signed-in session and keeps results local", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const clients: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, headers, body } = r.request().postDataJSON();
    if (!url.includes("/browse")) return r.fallback();
    const req = JSON.parse(body);
    expect(headers.authorization).toBe("Bearer test");
    expect(req.browseId).toBe("FEwhat_to_watch");
    clients.push(req.context.client.clientName);
    return r.fulfill({
      json: {
        responseContext: { mainAppWebResponseContext: { loggedOut: false } },
        contents: [
          {
            videoRenderer: {
              title: { simpleText: "Private title" },
              videoId: "abcdefghijk",
            },
          },
        ],
      },
    });
  });
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Diagnostics", { exact: true }).click();
  await page.getByText("Compare Home feeds", { exact: true }).click();
  await expect(page.locator(".feedComparison")).toContainText("1 shared");
  await expect(page.locator(".feedComparison")).not.toContainText(
    "Private title",
  );
  await expect(page.locator(".feedComparison")).toContainText("Desktop web");
  expect(clients).toEqual(["TVHTML5", "MWEB", "WEB"]);
});
test("preview history requires opt-in and ten seconds without seeking", async ({
  page,
}) => {
  const { stats, tick } = await fixture(page, "Off", false, "", false);
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Feed and previews", { exact: true }).click();
  const history = page.getByRole("switch", { name: "Preview watch history" });
  await expect(history).not.toBeChecked();
  await history.check();
  await page.getByLabel("Close", { exact: true }).click();
  await expect(page.locator(".feedPlayback.ready video")).toBeVisible();
  await tick(50);
  for (let t = 51; t < 60; t++) await tick(t);
  expect(stats.writes).toBe(0);
  await tick(60);
  await expect.poll(() => stats.writes).toBe(2);
});
test("stale Home refresh stays staged while browsing and Home controls follow scroll direction", async ({
  page,
}) => {
  await page.clock.install();
  await page.setViewportSize({ width: 390, height: 540 });
  await fixture(page, "Off", false, "", false);
  const top = page.locator("main .top");
  await page.evaluate(() => scrollTo(0, 200));
  await expect(page.locator("main")).toHaveClass(/readingHome/);
  await expect.poll(async () => (await top.boundingBox())!.y).toBeLessThan(-45);
  await page.evaluate(() => scrollTo(0, 152));
  await expect(page.locator("main")).not.toHaveClass(/readingHome/);
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/browse"))
      return r.fallback();
    return r.fulfill({
      json: {
        contents: [
          {
            videoRenderer: {
              title: { simpleText: "Fresh batch" },
              videoId: "99999999999",
            },
          },
        ],
      },
    });
  });
  const fresh = page.waitForResponse(
    (r) =>
      r.url().endsWith("/relay") &&
      r.request().postDataJSON().url.includes("/browse"),
  );
  await page.clock.fastForward(16 * 60000);
  await fresh;
  await expect(page.getByText(/New recommendations/)).toHaveCount(0);
  await expect(page.getByText("Ocean sunset")).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(152);
  await page.getByRole("button", { name: "Home", exact: true }).click();
  await expect(page.getByText("Fresh batch")).toBeVisible();
  await expect(page.getByText("Ocean sunset")).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});
test("mixes open their own list without leaking nested titles into Home", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    const req = JSON.parse(body || "{}");
    if (url.includes("/browse"))
      return r.fulfill({
        json: {
          contents: [
            {
              radioRenderer: {
                playlistId: "RDabcdefghijk",
                title: { simpleText: "My mix" },
                videos: [
                  {
                    videoRenderer: {
                      title: { simpleText: "Nested title" },
                      videoId: "abcdefghijk",
                    },
                  },
                ],
              },
            },
          ],
        },
      });
    if (url.includes("/next") && req.playlistId === "RDabcdefghijk")
      return r.fulfill({
        json: {
          playlistPanelRenderer: {
            contents: [
              {
                playlistPanelVideoRenderer: {
                  videoId: "abcdefghijk",
                  title: { simpleText: "First track" },
                },
              },
            ],
          },
        },
      });
    return r.fallback();
  });
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.getByText("My mix")).toBeVisible();
  await expect(page.getByText("Nested title")).toHaveCount(0);
  await page.getByText("My mix").click();
  await expect(page.getByText("First track")).toBeVisible();
});

for (const signedIn of [true, false])
  test(
    "Home requires a confirmed mobile improvement before switching, mobile signed in " +
      signedIn,
    async ({ page }) => {
      await fixture(page, "Off", false, "", false);
      const clients: string[] = [];
      let failed = false;
      await page.route("**/relay", (r) => {
        const { url, body, headers } = r.request().postDataJSON();
        if (!url.includes("/browse")) return r.fallback();
        const req = JSON.parse(body);
        expect(headers.authorization).toBe("Bearer test");
        const client = req.context.client.clientName,
          mobile = client === "MWEB";
        clients.push(client);
        if (failed && mobile)
          return r.fulfill({ json: { error: { code: 403 } } });
        const contents: any[] = Array.from({ length: 6 }, (_, i) => ({
          videoRenderer: {
            title: { simpleText: client + " item " + i },
            videoId: "0123456789" + i,
          },
        }));
        if (mobile)
          contents.push({
            reelItemRenderer: {
              videoId: "abcdefghijk",
              headline: { simpleText: "Bonus clip" },
            },
          });
        return r.fulfill({
          json: {
            responseContext: {
              mainAppWebResponseContext: { loggedOut: mobile && !signedIn },
            },
            contents: [
              ...contents,
              { nextContinuationData: { continuation: client } },
            ],
          },
        });
      });
      const refresh = page.getByLabel("Refresh", { exact: true });
      await page.getByLabel("Settings", { exact: true }).click();
      await page.getByText("Diagnostics", { exact: true }).click();
      await page.getByText("Compare Home feeds", { exact: true }).click();
      await expect(page.locator(".feedComparison")).toBeVisible();
      await page.getByLabel("Close", { exact: true }).click();
      await refresh.click();
      await expect(
        page
          .getByText((signedIn ? "MWEB" : "TVHTML5") + " item 0", {
            exact: true,
          })
          .first(),
      ).toBeVisible();
      expect(clients).toEqual([
        "TVHTML5",
        "MWEB",
        "WEB",
        signedIn ? "MWEB" : "TVHTML5",
      ]);
      failed = true;
      await refresh.click();
      await expect
        .poll(() => clients.join(","))
        .toBe(
          signedIn
            ? "TVHTML5,MWEB,WEB,MWEB,MWEB,TVHTML5"
            : "TVHTML5,MWEB,WEB,TVHTML5,TVHTML5,TVHTML5",
        );
      await expect(
        page.getByText("TVHTML5 item 0", { exact: true }).first(),
      ).toBeVisible();
    },
  );

test("repeat Home refresh uses TV continuations without reshuffling new videos or cycling", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const calls: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/browse")) return r.fallback();
    const req = JSON.parse(body);
    expect(req.context.client.clientName).toBe("TVHTML5");
    const token = req.continuation || "root";
    calls.push(token);
    const names =
      token === "root"
        ? "ABCDEFG"
        : token === "one"
          ? "BHIQR"
          : token === "fresh"
            ? "LMNOP"
            : "JIKST";
    return r.fulfill({
      json: {
        responseContext: { mainAppWebResponseContext: { loggedOut: false } },
        contents: names.split("").map((n) => ({
          videoRenderer: {
            title: { simpleText: n },
            videoId: n.padEnd(11, "0"),
          },
        })),
        continuations: [
          {
            nextContinuationData: {
              continuation:
                token === "root"
                  ? calls.length >= 6
                    ? "fresh"
                    : "one"
                  : token === "two" || token === "stale"
                    ? "stale"
                    : "two",
            },
          },
        ],
      },
    });
  });
  for (const order of ["ABCDEFG", "HIQRABCDEFG", "JKSTABCDEFGI"]) {
    await page.getByLabel("Refresh", { exact: true }).click();
    await expect(page.locator("article .caption")).toHaveText(order.split(""));
  }
  expect(calls).toEqual(["root", "root", "one", "root", "two"]);
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.locator("article .caption").first()).toHaveText("L");
  expect(calls.slice(-3)).toEqual(["root", "stale", "fresh"]);
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(
    page.getByText("No new recommendations right now."),
  ).toBeVisible();
  await expect(page.locator("article .caption")).toHaveText(
    "LMNOPABCDEFGJIKST".split(""),
  );
});
test("autoplay prepares one stream near the end and respects the preload limit", async ({
  page,
}) => {
  const ids = lookups(page);
  const { tick } = await fixture(page, "Off");
  await page.getByLabel("Autoplay next video").dispatchEvent("click");
  await tick(120);
  expect(ids).toHaveLength(1);
  await page.evaluate(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:lookupOnly",
      "true",
    ),
  );
  await tick(181);
  expect(ids).toHaveLength(1);
  await page.evaluate(() =>
    localStorage.removeItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:lookupOnly",
    ),
  );
  await tick(182);
  await tick(190);
  await expect.poll(() => ids.length).toBe(2);
  expect(ids[1]).not.toBe(ids[0]);
});

test("refresh keeps a single new Short with its original shelf", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let count = 0;
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/browse"))
      return r.fallback();
    const refreshed = !!count++;
    const video = (name: string) => ({
      videoRenderer: {
        title: { simpleText: name },
        videoId: name.padEnd(11, "0"),
      },
    });
    return r.fulfill({
      json: {
        contents: [
          ...["A", "B", "C", "D", "E"].map(video),
          {
            reelShelfRenderer: {
              items: [1, 2, 3, refreshed ? 5 : 4].map((i) => ({
                reelItemRenderer: {
                  videoId: ("short" + i).padEnd(11, "0"),
                  headline: { simpleText: "Clip " + i },
                },
              })),
            },
          },
          ...(refreshed ? [video("F")] : []),
        ],
      },
    });
  });
  const refresh = page.getByLabel("Refresh", { exact: true });
  await refresh.click();
  await expect(page.getByLabel("Clip 4")).toBeAttached();
  await refresh.click();
  await expect(page.getByLabel("Clip 5")).toBeAttached();
  await expect(page.locator(".shortShelf")).toHaveCount(1);
  await expect(page.locator(".shortShelf strong")).toHaveText([
    "Clip 1",
    "Clip 2",
    "Clip 3",
    "Clip 5",
  ]);
});

test("lone Short uses a full-width card and keeps its playback and menu actions", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/browse")
      ? r.fulfill({
          json: {
            contents: [
              {
                reelItemRenderer: {
                  videoId: "12345678901",
                  headline: { simpleText: "Solo Short" },
                },
              },
            ],
          },
        })
      : r.fallback(),
  );
  await page.getByLabel("Refresh", { exact: true }).click();
  const clip = page.getByLabel("Solo Short", { exact: true });
  await expect(clip).toBeVisible();
  expect((await clip.boundingBox())!.width).toBe(
    (await page.locator(".shortRow").boundingBox())!.width,
  );
  await expect(clip.locator("small")).toBeVisible();
  await page.getByLabel("Short options").click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await page.getByLabel("Close", { exact: true }).click();
  await clip.click();
  await expect(page.locator(".reel video")).toBeAttached();
});

test("individual Shorts share a shelf without duplicates", async ({ page }) => {
  await fixture(page, "Off", false, "", false);
  const clip = (i: number) => ({
    reelItemRenderer: {
      videoId: ("short" + i).padEnd(11, "0"),
      headline: { simpleText: "Clip " + i },
    },
  });
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/browse")
      ? r.fulfill({ json: { contents: [clip(1), clip(1), clip(2)] } })
      : r.fallback(),
  );
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.locator(".shortShelf strong")).toHaveText([
    "Clip 1",
    "Clip 2",
  ]);
  await expect(page.locator(".shortShelf")).toHaveCount(1);
  await expect(page.locator(".clipOpen small").first()).toBeHidden();
});

test("source layout keeps separate mixes and opens their own playlists", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:mobileHome",
      "false",
    ),
  );
  await fixture(page, "Off", false, "", false);
  const mix = (name: string) => ({
    radioRenderer: {
      playlistId: "RD" + name.padEnd(11, "0"),
      title: { simpleText: "Mix " + name },
      videoId: name.padEnd(11, "0"),
    },
  });
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("/browse"))
      return r.fulfill({
        json: {
          contents: [
            mix("A"),
            mix("B"),
            mix("C"),
            mix("D"),
            {
              videoRenderer: {
                title: { simpleText: "Between" },
                videoId: "abcdefghijk",
              },
            },
            mix("E"),
          ],
        },
      });
    if (
      url.includes("/next") &&
      JSON.parse(body).playlistId === "RDD0000000000"
    )
      return r.fulfill({
        json: {
          playlistPanelRenderer: {
            contents: [
              {
                playlistPanelVideoRenderer: {
                  videoId: "12345678901",
                  title: { simpleText: "Fourth playlist track" },
                },
              },
            ],
          },
        },
      });
    return r.fallback();
  });
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.locator(".mixStrip strong")).toHaveText([
    "Mix A",
    "Mix B",
    "Mix C",
    "Mix D",
  ]);
  await expect(page.locator(".homeCollection")).toHaveCount(1);
  await expect(page.locator(".homeCollection")).toContainText("Mix E");
  expect(
    await page
      .locator(".mixStrip")
      .evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.getByText("Mix D", { exact: true }).click();
  await expect(page.getByText("Fourth playlist track")).toBeVisible();
});

test("mobile Home balances shelves and creators and loads ahead without shifting cards", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const film = (name: string, live = false) => ({
    videoRenderer: {
      title: { simpleText: name },
      videoId: name.padEnd(11, "0"),
      shortBylineText: { simpleText: name[0] },
      lengthText: { simpleText: live ? "LIVE" : "1:00" },
    },
  });
  const mix = (name: string) => ({
    radioRenderer: {
      playlistId: "RD" + name.padEnd(11, "0"),
      title: { simpleText: name },
      videoId: name.padEnd(11, "0"),
    },
  });
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/browse")) return r.fallback();
    if (JSON.parse(body).continuation)
      return r.fulfill({ json: { contents: [film("More")] } });
    return r.fulfill({
      json: {
        contents: [
          mix("MixA"),
          mix("MixB"),
          film("LiveA", true),
          film("LiveB", true),
          film("LiveC", true),
          ...["A1", "A2", "A3", "B", "C", "D", "E", "F"].map((n) => film(n)),
          {
            reelShelfRenderer: {
              items: Array.from({ length: 8 }, (_, i) => ({
                reelItemRenderer: {
                  videoId: ("short" + i).padEnd(11, "0"),
                  headline: { simpleText: "Clip " + i },
                },
              })),
            },
          },
        ],
        continuations: [{ nextContinuationData: { continuation: "next13" } }],
      },
    });
  });
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.locator(".liveStrip article")).toHaveCount(3);
  await expect(page.locator(".mixStrip strong")).toHaveCount(2);
  const titles = page.locator(".grid > article .caption");
  await expect(titles).toHaveText(["A1", "B", "C", "A2", "D", "E", "A3", "F"]);
  const positions = () =>
    page.locator(".shortShelf").evaluateAll((rows) =>
      rows.map((row) => [
        Array.from(row.parentElement!.children)
          .slice(0, Array.from(row.parentElement!.children).indexOf(row))
          .filter((el) => el.matches("article")).length,
        row.querySelectorAll(".clip").length,
      ]),
    );
  expect(await positions()).toEqual([
    [2, 4],
    [6, 4],
  ]);
  const navTop = () =>
    page.locator("nav").evaluate((n) => n.getBoundingClientRect().top);
  await page.evaluate(() => scrollTo(0, 500));
  await expect.poll(navTop).toBeGreaterThanOrEqual(844);
  await page.evaluate(() => scrollTo(0, 350));
  await expect.poll(navTop).toBeLessThan(844);
  await expect(page.getByText("More", { exact: true })).toHaveCount(0);
  await page.evaluate(() =>
    scrollTo(0, document.documentElement.scrollHeight - innerHeight - 500),
  );
  await expect(titles.last()).toHaveText("More");
  expect(await positions()).toEqual([
    [2, 4],
    [6, 4],
  ]);
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Feed and previews", { exact: true }).click();
  await page.getByText("Home recommendations", { exact: true }).click();
  for (const [name, selector] of [
    ["Hide mixes", ".mixStrip"],
    ["Hide Shorts", ".shortShelf"],
    ["Hide live streams", ".liveStrip"],
  ]) {
    const control = page.getByRole("switch", { name, exact: true });
    await control.check();
    await expect(page.locator(selector)).toHaveCount(0);
    await control.uncheck();
    await expect(page.locator(selector).first()).toBeAttached();
  }
  await page.getByRole("switch", { name: "Mobile Home layout" }).uncheck();
  await expect(page.locator(".liveStrip")).toHaveCount(0);
  await expect(titles.nth(4)).toHaveText("A2");
});
test("image-only community posts choose the largest trusted image per slide", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const slide = (host: string) => ({
    backstageImageRenderer: {
      image: {
        thumbnails: [
          { url: host + "/small", width: 32 },
          { url: host + "/large", width: 1024 },
        ],
      },
    },
  });
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/browse")
      ? r.fulfill({
          json: {
            contents: [
              {
                backstagePostRenderer: {
                  postId: "post123",
                  authorText: { simpleText: "Creator" },
                  backstageAttachment: {
                    postMultiImageRenderer: {
                      images: [
                        "https://yt3.ggpht.com",
                        "https://example.org",
                        "https://yt3.googleusercontent.com",
                      ].map(slide),
                    },
                  },
                },
              },
            ],
          },
        })
      : r.fallback(),
  );
  await page.getByLabel("Refresh", { exact: true }).click();
  const images = page.locator(".postGallery img");
  await expect(images).toHaveCount(2);
  await expect(images.first()).toHaveAttribute(
    "src",
    "https://yt3.ggpht.com/large",
  );
  await expect(images.last()).toHaveAttribute(
    "src",
    "https://yt3.googleusercontent.com/large",
  );
});

test("comment preview centers the avatar beside two clamped lines", async ({
  page,
}) => {
  await fixture(page, "Off", false, "Long comment preview ".repeat(20));
  const card = page.locator(".commentCard");
  await expect(card.locator(".excerpt img")).toBeVisible();
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const avatar = (await card.locator(".excerpt img").boundingBox())!;
    const text = (await card.locator(".excerpt > span").boundingBox())!;
    expect(text.x - avatar.x - avatar.width).toBeCloseTo(8);
    expect(avatar.y + avatar.height / 2).toBeCloseTo(text.y + text.height / 2);
    expect(text.height).toBe(34);
    expect((await card.boundingBox())!.height).toBeLessThanOrEqual(84);
  }
});

test("pulling down while navigation is translated keeps the mini-player on screen and tappable", async ({
  page,
}) => {
  await fixture(page, "Off");
  const video = await page.locator("video").elementHandle();
  await page.addStyleTag({ content: "nav { transform: translateY(120%); }" });
  await page.mouse.move(160, 138);
  await page.mouse.down();
  await page.mouse.move(160, 395, { steps: 8 });
  await page.mouse.up();
  const mini = page.locator(".mini .dock");
  await expect(mini).toBeVisible();
  await expect(mini).toHaveCSS("transform", "none");
  for (const height of [844, 620, 844]) {
    await page.setViewportSize({ width: 390, height });
    await expect
      .poll(() =>
        mini.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const nav = document.querySelector("nav")!;
          return (
            r.top >= 0 &&
            r.bottom <= innerHeight - nav.offsetHeight &&
            el.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        }),
      )
      .toBe(true);
  }
  await mini.locator(".expand").click();
  await expect(page.locator(".watch video")).toBeVisible();
  expect(await video!.evaluate((v) => v.isConnected)).toBe(true);
});

test("idle Home applies a release after activity stops and restores the feed", async ({
  page,
}) => {
  await page.clock.install();
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:previews",
      "false",
    ),
  );
  await page.route("**/?check-update", (r) =>
    r.fulfill({ headers: { "X-iTube-Version": "99.14.0" } }),
  );
  await fixture(page, "Off", false, "", false);
  await expect(page.locator(".updatePrompt")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 575 });
  await page.clock.fastForward(21000);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener("scroll", () => resolve(), { once: true });
        scrollTo(0, 142);
      }),
  );
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(142);
  await page.clock.fastForward(14000);
  await expect(page.locator(".updatePrompt")).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("test-relaunch", "yes"));
  const update = page.waitForEvent("framenavigated", {
    predicate: (frame) =>
      frame === page.mainFrame() && frame.url().includes("?update=99.14.0"),
    timeout: 5000,
  });
  await page.clock.fastForward(18000);
  await update;
  await page.waitForLoadState("domcontentloaded");
  await expect(page.getByText("Ocean sunset")).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(142);
});

test("channel header, featured feed, remote tab and local sections", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const id = "UC" + "a".repeat(22);
  const title = (simpleText: string) => ({ simpleText });
  const tab = (name: string) => ({
    tabRenderer: {
      title: name,
      endpoint: { browseEndpoint: { browseId: id, params: "section" + name } },
    },
  });
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    const req = JSON.parse(body || "{}");
    if (url.includes("/search"))
      return r.fulfill({
        json: {
          contents: [
            {
              channelRenderer: { channelId: id, title: title("Blue Channel") },
            },
          ],
        },
      });
    if (!url.includes("/browse") || req.browseId !== id) return r.fallback();
    if (req.params)
      return r.fulfill({
        json: {
          contents: [
            {
              videoRenderer: {
                title: title("Remote " + req.params),
                videoId: "new00000000",
              },
            },
          ],
        },
      });
    return r.fulfill({
      json: {
        header: {
          c4TabbedHeaderRenderer: {
            title: title("Blue Channel"),
            subscriberCountText: title("10K subscribers"),
            videosCountText: title("137 videos"),
            banner: {
              thumbnails: [
                { url: "https://yt3.ggpht.com/tiny", width: 64 },
                { url: "https://yt3.ggpht.com/banner", width: 1080 },
              ],
            },
          },
        },
        metadata: {
          channelMetadataRenderer: {
            vanityChannelUrl: "https://www.youtube.com/@blue",
            description: "Channel information",
          },
        },
        contents: {
          tabs: [tab("Videos")],
          channelVideoPlayerRenderer: {
            videoId: "abcdefghijk",
            title: title("Featured upload"),
          },
          feed: [
            {
              videoRenderer: {
                videoId: "abcdefghijk",
                title: title("Featured upload"),
              },
            },
            {
              videoRenderer: {
                videoId: "12345678901",
                title: title("Concert"),
                lengthText: title("LIVE"),
              },
            },
            {
              reelItemRenderer: {
                videoId: "abcdefghij2",
                headline: title("Quick clip"),
              },
            },
            {
              playlistRenderer: {
                playlistId: "PL000000000000",
                title: title("Highlights"),
              },
            },
          ],
        },
      },
    });
  });
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Search YouTube").fill("Blue");
  await page.getByLabel("Search YouTube").press("Enter");
  await page.getByRole("button", { name: /Blue Channel/ }).click();
  await expect(page.locator(".channelHero")).toContainText("@blue");
  await expect(page.locator(".channelHero")).toContainText("137 videos");
  await expect(page.locator(".channelTrailer")).toContainText(
    "Featured upload",
  );
  await expect(page.locator(".channelHero")).toContainText("10K subscribers");
  await expect(page.locator(".channelBanner")).toHaveAttribute(
    "src",
    "https://yt3.ggpht.com/banner",
  );
  await expect(page.getByText("Featured upload")).toBeVisible();
  await page
    .getByLabel("Search channel", { exact: true })
    .fill("not in these titles");
  await expect(page.getByText("Featured upload", { exact: true })).toHaveCount(
    0,
  );
  await page.getByLabel("Search channel", { exact: true }).fill("");
  await page.getByLabel("Sort loaded videos").selectOption("Views");
  await expect(
    page.getByText("Featured upload", { exact: true }),
  ).toBeVisible();
  for (const [section, label] of [
    ["Videos", "Remote sectionVideos"],
    ["Shorts", "Quick clip"],
    ["Live", "Concert"],
    ["Playlists", "Highlights"],
    ["Featured", "Featured upload"],
  ]) {
    await page
      .locator(".channelTabs")
      .getByText(section, { exact: true })
      .click();
    if (section === "Playlists")
      await expect(
        page.getByRole("button", { name: "Highlights Playlist" }),
      ).toBeVisible();
    else await expect(page.getByText(label, { exact: true })).toBeVisible();
    if (section !== "Featured")
      await expect(page.getByText("Featured upload")).toHaveCount(0);
  }
});
test("chapter snap uses the nearest boundary and releases in fine mode", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  await tick(1);
  const r = (await page.getByLabel("Seek", { exact: true }).boundingBox())!;
  const y = r.y + r.height / 2,
    x = r.x + r.width * 0.385;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect(page.locator(".scrub")).toContainText("1:15 · Chapter");
  await page.mouse.up();
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 75);
  await page.mouse.down();
  await page.mouse.move(x, y - 60);
  await expect(page.locator(".scrub")).toContainText("Fine");
  await page.mouse.up();
  expect(
    await page
      .locator("video")
      .evaluate((el: HTMLVideoElement) => el.currentTime),
  ).toBeGreaterThan(76);
});
test("mixed Home refresh promotes unseen uploads and keeps completed videos accessible", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/browse")
      ? r.fulfill({
          json: {
            contents: [
              "finished000",
              "abcdefghijk",
              "new00000000",
              "new00000001",
            ].map((id, i) => ({
              videoRenderer: {
                videoId: id,
                title: { simpleText: id },
                percentDurationWatched: i === 0 ? 98 : 0,
              },
            })),
          },
        })
      : r.fallback(),
  );
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.locator("article .caption")).toHaveText([
    "new00000000",
    "new00000001",
    "abcdefghijk",
    "finished000",
  ]);
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Feed and previews", { exact: true }).click();
  await page.getByText("Home recommendations", { exact: true }).click();
  const hide = page.getByLabel("Hide videos from the previous refresh");
  await hide.check();
  await expect(page.locator("article .caption")).toHaveText([
    "new00000000",
    "new00000001",
    "finished000",
  ]);
  await hide.uncheck();
  await expect(page.locator("article .caption")).toHaveCount(4);
});
test("decoded preview moves with the stage without a still overlay", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const clip = page.locator(".feedPlayback.ready video");
  await expect(clip).toBeVisible();
  await clip.evaluate((v) => {
    Object.defineProperty(v, "readyState", { get: () => 4 });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const a = animate.call(this, frames, options);
      if (a.id === "preview-open") {
        a.pause();
        Reflect.set(window, "original", v);
      }
      return a;
    };
  });
  await page
    .locator(".feedPlayback.ready")
    .evaluate((el) =>
      el.closest("article")!.querySelector<HTMLButtonElement>(".card")!.click(),
    );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Reflect.get(window, "original") ===
          document.querySelector(".watch video"),
      ),
    )
    .toBe(true);
  await expect(page.locator("body > .movingPoster,.frameCover")).toHaveCount(0);
  await page.mouse.click(10, 700);
  await expect
    .poll(() =>
      page.evaluate(() =>
        document.getAnimations().some((a) => a.id === "preview-open"),
      ),
    )
    .toBe(false);
});
test("opening a buffering preview keeps the in-flight player", async ({
  page,
}) => {
  const ids = lookups(page);
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = async function () {
      if (this.closest(".feedPlayback")) await new Promise<void>(() => {});
      else this.dispatchEvent(new Event("playing"));
    };
  });
  const clip = page.locator(".feedPlayback video");
  await expect(clip).toHaveAttribute("data-stream", /googlevideo/);
  await expect(page.locator(".feedPlayback.ready")).toHaveCount(0);
  const original = await clip.elementHandle();
  await page.locator('[data-prepare="' + ids[0] + '"] .thumb').click();
  await expect(page.locator(".watch video")).toBeVisible();
  expect(
    await original!.evaluate(
      (v) => v === document.querySelector(".watch video"),
    ),
  ).toBe(true);
  expect(ids).toHaveLength(1);
});
test("an idle update cannot reload a minimized video or a deferred session", async ({
  page,
}) => {
  await page.clock.install();
  let reloads = 0;
  page.on("request", (r) => {
    if (r.url().includes("/?update=")) reloads++;
  });
  await page.route("**/?check-update", (r) =>
    r.fulfill({ headers: { "X-iTube-Version": "99.14.0" } }),
  );
  await fixture(page, "Off");
  await page.getByLabel("Minimize").click();
  await expect(page.locator(".mini video")).toBeAttached();
  await page.clock.fastForward(61000);
  await expect(page.locator(".mini video")).toBeAttached();
  await page.getByLabel("Close player").click();
  await page.getByLabel("Later", { exact: true }).click();
  await page.clock.fastForward(61000);
  await expect(page.getByText("Ocean sunset")).toBeVisible();
  expect(reloads).toBe(0);
});
test("back restores the horizontal position of Home filters", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 650 });
  await fixture(page, "Off", false, "", false);
  const strip = page.locator(".chips");
  await strip.evaluate((el) => (el.scrollLeft = 100));
  const position = await strip.evaluate((el) => el.scrollLeft);
  expect(position).toBeGreaterThan(0);
  await page.getByLabel("Search", { exact: true }).click();
  await expect(page.getByLabel("Search YouTube")).toBeVisible();
  await page.goBack();
  await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBe(position);
});
test("landscape drawer scrolls horizontally, filters, and closes on rotation", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const uploads = Array.from({ length: 6 }, (_, i) => ({
    videoRenderer: {
      title: { simpleText: "Film " + i },
      videoId: "0000000000" + i,
      ownerText: { simpleText: i ? "Other" : "Blue" },
      publishedTimeText: { simpleText: i ? "2 years ago" : "2 days ago" },
    },
  }));
  await page.route("**/relay", (route) => {
    const { url, body } = route.request().postDataJSON();
    if (url.includes("/next"))
      return route.fulfill({ json: { contents: uploads } });
    if (url.includes("/browse") && JSON.parse(body).browseId === "FEhistory")
      return route.fulfill({ json: { contents: [uploads[4]] } });
    return route.fallback();
  });
  await page.getByText("Ocean sunset").click();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.getByRole("button", { name: "More videos" }).click();
  const rail = page.locator(".relatedVideos");
  await expect(rail.locator("article")).toHaveCount(6);
  await rail.evaluate((el) => (el.scrollLeft = 340));
  await expect
    .poll(() => rail.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(200);
  const filters = page.getByRole("group", { name: "Video categories" });
  await filters.getByText("Recently uploaded").click();
  await expect(rail.locator("article")).toHaveCount(1);
  await expect(rail).toContainText("Film 0");
  await expect.poll(() => rail.evaluate((el) => el.scrollLeft)).toBe(0);
  await filters.getByText("Watched", { exact: true }).click();
  await expect(rail).toContainText("Film 4");
  await filters.getByText("All", { exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(rail).toBeHidden();
  await page.getByRole("button", { name: "More videos" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".videoDrawer")).toHaveCount(0);
  await expect(page.locator(".watch .details")).toBeVisible();
  await expect(page.locator(".suggestionsGrid article")).toHaveCount(6);
});
test("interactive description links, chapter rail and timestamp seeking", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  await tick(1);
  await page.locator(".details .title").click();
  const sheet = page.locator(".copy");
  await expect(sheet.getByText("@BlueChannel")).toHaveAttribute(
    "href",
    "https://www.youtube.com/@BlueChannel",
  );
  await expect(sheet.getByText("https://example.org/story")).toHaveAttribute(
    "rel",
    "noreferrer",
  );
  await expect(sheet.locator(".chapterRail button").first()).toBeVisible();
  await sheet.locator(".stamp").click();
  await expect(sheet).toHaveCount(0);
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 75);
});
test("combined search filters replace their own group and searches can be removed individually", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let fields: number[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/search")) return r.fallback();
    const { params } = JSON.parse(body);
    fields = [...Buffer.from(decodeURIComponent(params || ""), "base64")];
    return r.fulfill({ json: { contents: [] } });
  });
  await page.getByLabel("Search", { exact: true }).click();
  const box = page.getByLabel("Search YouTube");
  await box.fill("Blue");
  await box.press("Enter");
  const chips = page.locator(".searchTypes");
  for (const x of ["Videos", "Today", "This week", "Subtitles"])
    await chips.getByText(x, { exact: true }).click();
  await expect.poll(() => fields).toEqual([18, 6, 16, 1, 8, 3, 40, 1]);
  await expect(chips.locator("[aria-pressed=true]")).toHaveCount(3);
  await chips.getByText("All", { exact: true }).click();
  await expect(chips.locator("[aria-pressed=true]")).toHaveText("All");
  await page
    .getByRole("navigation")
    .getByRole("button", { name: "Home" })
    .click();
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Remove search Blue").click();
  await expect(page.getByText("Blue", { exact: true })).toHaveCount(0);
});

test.describe("Shorts return", () => {
  test.use({ isMobile: true, hasTouch: true, serviceWorkers: "block" });
  for (const expanded of [false, true])
    test(
      "Back restores the source shelf after swiping · expanded " + expanded,
      async ({ page }) => {
        if (expanded)
          await page.addInitScript(() =>
            localStorage.setItem(
              "itube:profile:00000000-0000-4000-8000-000000000001:mobileHome",
              "false",
            ),
          );
        await fixture(page, "Off", false, "", false);
        const uploads = (start: number) =>
          Array.from({ length: 6 }, (_, i) => ({
            videoRenderer: {
              title: { simpleText: "Upload " + (i + start) },
              videoId: ("video" + (i + start)).padEnd(11, "0"),
            },
          }));
        await page.route("**/relay", (r) =>
          r.request().postDataJSON().url.includes("/browse")
            ? r.fulfill({
                json: {
                  contents: [
                    ...uploads(1),
                    {
                      reelShelfRenderer: {
                        items: Array.from({ length: 8 }, (_, i) => ({
                          reelItemRenderer: {
                            videoId: ("clip" + i).padEnd(11, "0"),
                            headline: { simpleText: "Clip " + i },
                          },
                        })),
                      },
                    },
                    ...uploads(7),
                  ],
                },
              })
            : r.fallback(),
        );
        await page.locator(".feed-refresh").dispatchEvent("click");
        if (expanded) await page.locator(".moreClips").click();
        const clip = page.getByRole("button", {
          name: "Clip 6",
          exact: true,
        });
        await clip.evaluate((el) => el.scrollIntoView({ block: "center" }));
        const before = await clip.evaluate((el) => ({
          y: scrollY,
          top: el.getBoundingClientRect().top,
        }));
        expect(before.y).toBeGreaterThan(800);
        await clip.tap();
        await expect(page.locator(".reel video")).toBeInViewport();
        await expect(page.getByLabel("Back to feed")).toBeInViewport();
        await expect(page.locator(".reel video")).toHaveAttribute(
          "data-stream",
          /googlevideo/,
        );
        await page.mouse.move(160, 500);
        await page.mouse.down();
        await page.mouse.move(160, 210);
        await page.mouse.up();
        await expect(page.locator(".shortTitle")).toHaveText("Clip 7");
        await expect(page.locator("nav")).toBeInViewport();
        await expect(page.locator("main")).toBeHidden();
        expect(await page.evaluate(() => scrollY)).toBe(0);
        await expect(page.locator(".reel video")).toBeInViewport();
        // Simulate the browser moving the viewport during playback.
        await page.evaluate(() => {
          window.scrollTo(0, 0);
          window.dispatchEvent(new Event("scroll"));
        });
        await page.getByLabel("Back to feed").tap();
        await expect(page.locator(".reel")).toHaveCount(0);
        await expect(clip).toBeInViewport();
        expect(
          await clip.evaluate((el) => ({
            y: scrollY,
            top: el.getBoundingClientRect().top,
          })),
        ).toEqual(before);
      },
    );
});
test.describe("audio handoff", () => {
  test.use({ serviceWorkers: "block" });
  for (const stalled of ["seek", "startup"])
    test(
      "recovers a stuck audio " + stalled + " and keeps the video position",
      async ({ page }) => {
        await page.clock.install();
        const reports: any[] = [];
        await page.route("**/diagnostics", (r) => {
          reports.push(r.request().postDataJSON());
          return r.fulfill({ status: 204 });
        });
        const { tick } = await fixture(page, "Off");
        await tick(82);
        await page.evaluate((stalled) => {
          localStorage.setItem("itube:reportErrors", "true");
          const audio = document.querySelector("audio")!;
          audio.play = async () => {
            audio.dataset.attempt = String(
              Number(audio.dataset.attempt || 0) + 1,
            );
            if (stalled === "seek") {
              audio.dispatchEvent(new Event("loadedmetadata"));
              audio.dispatchEvent(new Event("playing"));
              audio.dispatchEvent(new Event("waiting"));
              Object.defineProperty(audio, "seeking", {
                get: () => true,
                configurable: true,
              });
              audio.dispatchEvent(new Event("seeking"));
            }
            return new Promise<void>(() => {});
          };
        }, stalled);
        await page.getByLabel("Playback settings").click();
        await page.getByText("Listen in background").click();
        const audio = page.locator("audio");
        await expect(audio).toHaveAttribute("data-attempt", "1");
        await page.clock.fastForward(11000);
        await expect(audio).toHaveAttribute("data-attempt", "2");
        await expect
          .poll(() =>
            reports.some((r) => r.code === "timeout" && r.engine === "audio"),
          )
          .toBe(true);
        await page.clock.fastForward(11000);
        await expect(page.locator(".mediaSpinner")).toHaveCount(0);
        await expect(page.locator("video")).toBeVisible();
        await page.locator("video").dispatchEvent("loadedmetadata");
        await expect(page.locator("video")).toHaveJSProperty("currentTime", 82);
        await expect(audio).toHaveAttribute("data-attempt", "2");
      },
    );
});
test.describe("video ratings", () => {
  test.use({ serviceWorkers: "block" });
  test("send a structured video target from player and feed and preserve state on rejection", async ({
    page,
  }) => {
    await fixture(page, "Off");
    const writes: any[] = [];
    await page.route("**/relay", (r) => {
      const { url, headers, body } = r.request().postDataJSON();
      if (!url.includes("/like/")) return r.fallback();
      const req = JSON.parse(body);
      writes.push({
        op: new URL(url).pathname.split("/").pop(),
        target: req.target,
        client: req.context.client.clientName,
        auth: headers.authorization === "Bearer test",
      });
      return writes.length === 5
        ? r.fulfill({ status: 400, json: { error: { code: 400 } } })
        : r.fulfill({ json: { actions: [{}] } });
    });
    const like = page.getByLabel("Like", { exact: true });
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "false");
    await page.getByLabel("Dislike", { exact: true }).click();
    await expect(page.getByLabel("Dislike", { exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Minimize").click();
    const feed = page.getByLabel("Like video").first();
    await feed.click();
    await expect(feed).toHaveAttribute("aria-pressed", "false");
    await feed.click();
    await expect(page.getByText("Couldn’t update your rating.")).toBeVisible();
    await expect(feed).toHaveAttribute("aria-pressed", "false");
    expect(writes).toEqual(
      ["removelike", "dislike", "like", "removelike", "like"].map((op) => ({
        op,
        target: { videoId: "abcdefghijk" },
        client: "TVHTML5",
        auth: true,
      })),
    );
  });
});
test.describe("account history", () => {
  test.use({ serviceWorkers: "block" });
  for (const failure of ["missing", "partial", "bad request"])
    test(
      failure +
        " TV tracking uses signed metadata only after ten seconds and reuses it",
      async ({ page }) => {
        const { tick, stats } = await fixture(page, "Off");
        const calls: string[] = [];
        await page.route("**/relay", (r) => {
          const { url, headers, body } = r.request().postDataJSON();
          if (!url.includes("/player") || !headers.authorization)
            return r.fallback();
          expect(headers.authorization).toBe("Bearer test");
          expect(new URL(url).searchParams.get("fields")).toContain(
            "playbackTracking",
          );
          const client = JSON.parse(body).context.client.clientName;
          calls.push(client);
          if (client === "TVHTML5" && failure === "bad request")
            return r.fulfill({ status: 400 });
          if (client === "TVHTML5" && failure === "partial")
            return r.fulfill({
              json: {
                playabilityStatus: { status: "OK" },
                playbackTracking: {
                  videostatsPlaybackUrl: {
                    baseUrl: "https://s.youtube.com/api/stats/playback",
                  },
                },
              },
            });
          if (client === "TVHTML5")
            return r.fulfill({
              json: { playabilityStatus: { status: "UNPLAYABLE" } },
            });
          return r.fallback();
        });
        for (let t = 1; t <= 9; t++) await tick(t);
        expect(calls).toEqual([]);
        await tick(10);
        await expect.poll(() => stats.writes).toBe(2);
        for (let t = 11; t <= 41; t++) await tick(t);
        await expect.poll(() => stats.writes).toBe(3);
        expect(calls).toEqual(["TVHTML5", "VISIONOS"]);
      },
    );
  for (const status of [401, 403, 429, 503])
    test(
      "history backs off after " +
        status +
        " and resumes at the newest position",
      async ({ page }) => {
        await page.addInitScript(() =>
          localStorage.setItem("itube:reportErrors", "true"),
        );
        const { tick, stats } = await fixture(page, "Off");
        const errors: string[] = [],
          clients: string[] = [],
          times: string[] = [];
        const failures = status === 503 ? 2 : 1;
        await page.route("**/diagnostics", (r) => {
          errors.push(r.request().postDataJSON().code);
          return r.fulfill({ status: 204 });
        });
        await page.route("**/relay", (r) => {
          const { url, headers, body } = r.request().postDataJSON();
          if (url.includes("/player") && headers.authorization) {
            clients.push(JSON.parse(body).context.client.clientName);
            if (clients.length <= failures) return r.fulfill({ status });
          }
          if (url.includes("/stats/watchtime"))
            times.push(new URL(url).searchParams.get("cmt")!);
          return r.fallback();
        });
        for (let i = 1; i <= 10; i++) await tick(i);
        await expect
          .poll(() => errors)
          .toContain(
            status === 503
              ? "history_lookup"
              : status === 429
                ? "history_limited"
                : "history_auth",
          );
        for (let i = 11; i <= 75; i++) await tick(i);
        expect(clients).toEqual(Array(failures).fill("TVHTML5"));
        expect(stats.writes).toBe(0);
        await page.evaluate(() => {
          const now = Date.now();
          Date.now = () => now + 121000;
        });
        for (let i = 76; i <= 101; i++) await tick(i);
        await expect.poll(() => stats.writes).toBe(2);
        expect(times).toEqual(["100.000"]);
        expect(clients).toEqual(Array(failures + 1).fill("TVHTML5"));
      },
    );
  test("a failed lookup is retried at the next sync with a fresh position", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem("itube:reportErrors", "true"),
    );
    const { tick, stats } = await fixture(page, "Off");
    let tries = 0;
    const errors: string[] = [];
    await page.route("**/diagnostics", (r) => {
      errors.push(r.request().postDataJSON().code);
      return r.fulfill({ status: 204 });
    });
    await page.route("**/relay", (r) => {
      const { url, headers } = r.request().postDataJSON();
      if (url.includes("/player") && headers.authorization && ++tries === 1)
        return r.fulfill({ status: 503 });
      if (url.includes("/stats/watchtime"))
        expect(new URL(url).searchParams.get("cmt")).toBe("40.000");
      return r.fallback();
    });
    for (let t = 1; t <= 10; t++) await tick(t);
    await expect.poll(() => errors).toContain("history_lookup");
    expect(stats.writes).toBe(0);
    for (let t = 11; t <= 41; t++) await tick(t);
    await expect.poll(() => stats.writes).toBe(2);
    expect(tries).toBe(2);
  });
});
test.describe("playback resilience", () => {
  test.use({ serviceWorkers: "block" });
  for (const failure of ["network", "522", "hang"]) {
    test(
      "retry anonymous player request once after " + failure,
      async ({ page }) => {
        await fixture(page, "Off", false, "", false);
        let attempts = 0;
        await page.route("**/relay", async (r) => {
          const { url, headers } = r.request().postDataJSON();
          if (
            !url.includes("/player") ||
            headers.authorization ||
            ++attempts !== 1
          )
            return r.fallback();
          if (failure === "network") return r.abort();
          if (failure === "hang") return;
          return r.fulfill({ status: 522 });
        });
        await page.getByText("Ocean sunset").click();
        await expect(page.locator("video")).toHaveAttribute(
          "data-stream",
          /googlevideo/,
          { timeout: 8500 },
        );
        expect(attempts).toBe(2);
        await expect(page.locator(".failure")).toHaveCount(0);
      },
    );
  }
  test("manual Retry remembers the last position when WebKit resets the clock", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off");
    const video = page.locator("video");
    await tick(61);
    await tick(63);
    await tick(0);
    await video.dispatchEvent("error");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.locator(".failure")).toHaveCount(0);
    await expect
      .poll(async () => {
        await video.dispatchEvent("loadedmetadata");
        return video.getAttribute("data-time");
      })
      .toBe("63");
  });
  test("startup lookup failure keeps the stored resume point through manual retry", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:pos:abcdefghijk",
        JSON.stringify({ time: 72, length: 200 }),
      );
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:previews",
        "false",
      );
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:prepare",
        "false",
      );
    });
    await fixture(page, "Off", false, "", false);
    let calls = 0;
    await page.route("**/relay", (r) => {
      const { url, headers } = r.request().postDataJSON();
      if (url.includes("/player") && !headers.authorization && ++calls <= 2)
        return r.fulfill({ status: 522 });
      return r.fallback();
    });
    await page.getByText("Ocean sunset").click();
    await expect(page.locator(".failure")).toBeVisible();
    expect(calls).toBe(2);
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    const video = page.locator("video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveAttribute("data-time", "72");
  });
  for (const mode of ["online", "restart", "disable", "expire"]) {
    test("queued error reports · " + mode, async ({ page }) => {
      const key = "itube:pendingError:runtime";
      const reports: any[] = [];
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));
      await page.route("**/diagnostics", async (r) => {
        reports.push(r.request().postDataJSON());
        if (reports.length === 1 && (mode === "expire" || mode === "online"))
          await gate;
        return r.fulfill({ status: reports.length === 1 ? 522 : 204 });
      });
      await fixture(page, "Off", false, "", false);
      await page.getByLabel("Settings").click();
      await page.getByText("Privacy and storage", { exact: true }).click();
      const toggle = page.getByRole("switch", { name: "Share error reports" });
      await toggle.check();
      await page.evaluate(() =>
        dispatchEvent(new ErrorEvent("error", { message: "private message" })),
      );
      await expect.poll(() => reports.length).toBe(1);
      const pending = () => page.evaluate((k) => localStorage.getItem(k), key);
      await expect.poll(pending).not.toBeNull();
      expect(await pending()).not.toContain("private message");
      if (mode === "disable") await toggle.uncheck();
      if (mode === "expire")
        await page.evaluate(
          (k) =>
            localStorage.setItem(
              k,
              JSON.stringify({
                ...JSON.parse(localStorage.getItem(k)!),
                expires: 1,
              }),
            ),
          key,
        );
      if (mode === "restart") await page.reload();
      else await page.evaluate(() => dispatchEvent(new Event("online")));
      release();
      await expect.poll(pending).toBeNull();
      if (mode === "disable" || mode === "expire")
        expect(reports).toHaveLength(1);
      else expect(reports).toEqual([reports[0], reports[0]]);
      expect(reports[0]).not.toHaveProperty("expires");
    });
  }
});
test.describe("native stream recovery", () => {
  test.use({ serviceWorkers: "block" });
  for (const mode of [
    "play rejection",
    "error event first",
    "persistent rejection",
  ])
    test("frozen native resume with " + mode, async ({ page }) => {
      await page.clock.install();
      const { tick } = await fixture(page, "Off");
      const video = page.locator("video");
      await tick(87);
      const requests = lookups(page);
      await video.evaluate((v, mode) => {
        let attempts = 0;
        const play = v.play.bind(v);
        Object.defineProperty(v, "error", {
          get: () => (v.dataset.rejected ? { code: 4, message: "" } : null),
        });
        v.play = async () => {
          v.currentTime = 0; // WebKit dropped the old timeline on source change.
          v.dataset.attempts = String(++attempts);
          if (attempts === 1 || mode === "persistent rejection") {
            v.dataset.rejected = "yes";
            if (mode === "error event first")
              v.dispatchEvent(new Event("error"));
            throw new DOMException("Source unavailable", "NotSupportedError");
          }
          delete v.dataset.rejected;
          v.dispatchEvent(new Event("loadedmetadata"));
          await play();
        };
        window.dispatchEvent(new Event("pagehide"));
        window.dispatchEvent(new Event("pageshow"));
      }, mode);
      await page.clock.fastForward(4100);
      await expect(video).toHaveAttribute("data-attempts", "1");
      await page.clock.fastForward(500);
      await expect(video).toHaveAttribute("data-attempts", "2");
      if (mode === "persistent rejection") {
        await expect(page.locator(".failure")).toBeVisible();
        await page.clock.fastForward(35000);
        await expect(video).toHaveAttribute("data-attempts", "2");
      } else {
        await expect(video).toHaveJSProperty("currentTime", 87);
        await expect(page.locator(".failure")).toHaveCount(0);
      }
      expect(requests).toEqual(["abcdefghijk", "abcdefghijk"]);
    });
  for (const mode of ["unreachable", "slow", "resumed", "paused"])
    test("stalled HLS with " + mode + " relay or player", async ({ page }) => {
      await page.clock.install();
      const { tick } = await fixture(page, "Off");
      const video = page.locator("video");
      await tick(64);
      let attempts = 0;
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      await page.route("**/relay", async (r) => {
        const { url } = r.request().postDataJSON();
        if (!url.includes("sw.js_data")) return r.fallback();
        attempts++;
        if (mode === "unreachable") return r.fulfill({ status: 522 });
        await gate;
        return r.fallback();
      });
      await video.evaluate((v) => {
        const load = v.load.bind(v);
        v.dataset.resets = "0";
        v.load = () => {
          v.dataset.resets = String(Number(v.dataset.resets) + 1);
          v.currentTime = 0;
          load();
        };
      });
      try {
        await video.dispatchEvent("waiting");
        await page.clock.fastForward(8100);
        await expect.poll(() => attempts).toBeGreaterThan(0);
        if (mode !== "unreachable")
          await expect(video).toHaveAttribute("data-resets", "0");
        if (mode === "resumed" || mode === "paused") {
          await video.dispatchEvent(mode === "resumed" ? "playing" : "pause");
          await tick(65);
          await page.clock.fastForward(5000);
          await expect(video).toHaveAttribute("data-resets", "0");
          await expect(video).toHaveJSProperty("currentTime", 65);
        } else {
          if (mode === "slow") await page.clock.fastForward(4600);
          await expect(video).toHaveAttribute("data-resets", "1");
          await video.dispatchEvent("loadedmetadata");
          await expect(video).toHaveJSProperty("currentTime", 64);
        }
        await expect(page.locator(".failure")).toHaveCount(0);
      } finally {
        release();
      }
    });
});

test("settled Shorts grid transfers its first silent preload without a second lookup", async ({
  page,
}) => {
  await healthyNetwork(page);
  // This case exercises decoder reuse. Apple browsers default to lookup only.
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:lookupOnly",
      "false",
    ),
  );
  const ids = lookups(page);
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/reel_watch_sequence"))
      return r.fallback();
    return r.fulfill({
      json: {
        entries: ["short000001", "short000002"].map((videoId) => ({
          command: { reelWatchEndpoint: { videoId } },
        })),
      },
    });
  });
  await page.evaluate(() => {
    const create = document.createElement.bind(document);
    document.createElement = ((name: string, ...args: any[]) => {
      const el = create(name, ...args);
      if (name === "video") (window as any).preparedClip = el;
      return el;
    }) as typeof document.createElement;
  });
  await page.getByRole("button", { name: "Shorts", exact: true }).click();
  const tile = page.locator(".clipOpen").first();
  await expect(tile).toBeVisible();
  await page.waitForFunction(
    () => {
      const v = (window as any).preparedClip;
      return v && !v.isConnected && v.muted && v.dataset.stream;
    },
    null,
    { timeout: 4000 },
  );
  const prepared = await page.evaluateHandle(
    () => (window as any).preparedClip,
  );
  expect(ids.filter((x) => x.startsWith("short"))).toEqual(["short000001"]);
  await tile.click();
  await expect(page.locator(".reel video")).toHaveJSProperty("muted", false);
  expect(
    await prepared.evaluate((v) => v === document.querySelector(".reel video")),
  ).toBe(true);
  expect(ids.filter((x) => x === "short000001")).toHaveLength(1);
});

test("system PiP refusal offers audio without interrupting playback and resyncs position on return", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.assign(HTMLVideoElement.prototype, {
      webkitSupportsPresentationMode: () => true,
      webkitSetPresentationMode: () => {},
    });
    Object.defineProperty(navigator, "mediaSession", {
      value: {
        setActionHandler(name: string, fn: Function) {
          Reflect.set(window, "remote" + name, fn);
        },
        setPositionState(state?: MediaPositionState) {
          Reflect.set(window, "lastPosition", state?.position);
        },
      },
    });
  });
  const { tick } = await fixture(page, "Off");
  await tick(37);
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  expect(await page.evaluate(() => Reflect.get(window, "lastPosition"))).toBe(
    37,
  );
  await page.evaluate(() =>
    Reflect.get(window, "remoteenterpictureinpicture")(),
  );
  await expect(page.getByText("Listen in background")).toBeVisible();
  await expect(page.locator(".watch video")).toHaveJSProperty(
    "currentTime",
    37,
  );
  await page.getByText("Listen in background").click();
  await expect(page.locator("audio")).toHaveAttribute(
    "data-stream",
    /audio.m4a/,
  );
  expect(
    await page.evaluate(() =>
      Reflect.get(window, "remoteenterpictureinpicture"),
    ),
  ).toBeNull();
});

test("silent media eviction restores the playback checkpoint on app return", async ({
  page,
}) => {
  const ids = lookups(page);
  const { tick } = await fixture(page, "Off");
  await tick(42);
  await page.locator(".watch video").evaluate((v: HTMLVideoElement) => {
    Object.defineProperty(v, "readyState", { value: 4, configurable: true });
    window.dispatchEvent(new Event("pagehide"));
    Object.defineProperty(v, "readyState", { value: 0, configurable: true });
    v.currentTime = 0;
    window.dispatchEvent(new Event("pageshow"));
  });
  await expect.poll(() => ids.length).toBe(2);
  await expect
    .poll(async () => {
      await page.locator(".watch video").dispatchEvent("loadedmetadata");
      return page.locator(".watch video").getAttribute("data-time");
    })
    .toBe("42");
});

test("remote track changes keep audio mode and only expose previous when available", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaSession", {
      value: {
        setActionHandler(name: string, fn: Function) {
          Reflect.set(window, "remote" + name, fn);
        },
      },
    });
  });
  await fixture(page, "Off");
  await page.getByLabel("Playback settings").click();
  await page.getByText("Listen in background").click();
  const audio = page.locator("audio");
  await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
  const remote = (name: string) =>
    page.evaluate((name) => Reflect.get(window, "remote" + name)(), name);
  await page.waitForFunction(
    () => Reflect.get(window, "remotenexttrack") instanceof Function,
  );
  await remote("nexttrack");
  await page.waitForFunction(
    () => Reflect.get(window, "remoteprevioustrack") instanceof Function,
    null,
    { timeout: 4000 },
  );
  await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
  await remote("previoustrack");
  await expect
    .poll(() => page.evaluate(() => Reflect.get(window, "remoteprevioustrack")))
    .toBeNull();
  await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
});

test("pinch zoom, pan and rotate preserve the player and its clock", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  await tick(28);
  const clip = page.locator(".watch video");
  const original = await clip.elementHandle();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const fingers = (span: number) => [
    { x: 195 - span, y: 150, id: 0 },
    { x: 195 + span, y: 150, id: 1 },
  ];
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: fingers(35),
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: fingers(85),
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  const reset = page.getByRole("button", { name: "Reset video zoom" });
  await expect(reset).toHaveCount(0);
  const transform = () => clip.evaluate((v) => v.style.transform);
  await expect.poll(transform).toContain("scale(2.");
  const initial = await transform();
  await page.mouse.move(150, 145);
  await page.mouse.down();
  await page.mouse.move(205, 174);
  await page.mouse.up();
  expect(await transform()).not.toBe(initial);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".watch.cinema")).toBeVisible();
  await expect.poll(transform).toContain("scale(2.");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".watch.cinema")).toHaveCount(0);
  expect(
    await original!.evaluate(
      (el) => el === document.querySelector(".watch video"),
    ),
  ).toBe(true);
  await expect(clip).toHaveJSProperty("currentTime", 28);
  await page.getByLabel("Playback settings").click();
  await reset.click();
  await expect.poll(transform).toBe("");
});

test("extra fine scrubbing shows tenths and cancels on rotation", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  await tick(26);
  const r = (await page.getByLabel("Seek", { exact: true }).boundingBox())!;
  const y = r.y + r.height / 2;
  await page.mouse.move(r.x + r.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.7, y - 110);
  await expect(page.locator(".scrub")).toContainText("1:41.0 · Extra fine");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator(".scrub")).toHaveCount(0);
  await page.mouse.up();
  await expect(page.locator("video")).toHaveJSProperty("currentTime", 26);
});

test("remembered channel speed survives audio mode and a second visit", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/next")) return r.fallback();
    return r.fulfill({
      json: {
        videoMetadataRenderer: {
          owner: {
            videoOwnerRenderer: {
              title: { simpleText: "Blue" },
              navigationEndpoint: {
                browseEndpoint: { browseId: "UCabcdefghijklmnopqrstuv" },
              },
            },
          },
        },
      },
    });
  });
  const open = () => page.getByText("Ocean sunset").click();
  await open();
  await page.getByLabel("Playback settings").click();
  await page
    .getByRole("switch", { name: "Disable SponsorBlock for this channel" })
    .check();
  const slider = page.getByRole("slider", { name: /Playback speed/ });
  await slider.press("ArrowRight");
  await page.getByRole("switch", { name: "Remember for this channel" }).check();
  await expect(page.locator(".watch video")).toHaveJSProperty(
    "playbackRate",
    1.05,
  );
  await page.getByText("Listen in background").click();
  await expect(page.locator("audio")).toHaveJSProperty("playbackRate", 1.05);
  await page.reload();
  await open();
  await expect(page.locator(".watch video")).toHaveJSProperty(
    "playbackRate",
    1.05,
  );
  await page.getByLabel("Playback settings").click();
  await expect(
    page.getByRole("switch", { name: "Disable SponsorBlock for this channel" }),
  ).toBeChecked();
  await page
    .getByRole("switch", { name: "Remember for this channel" })
    .uncheck();
  await expect(
    page.getByRole("switch", { name: "Remember for this channel" }),
  ).not.toBeChecked();
  await page
    .getByRole("slider", { name: "Glow intensity" })
    .press("ArrowRight");
  await expect(page.locator(".ambient")).toHaveCSS("opacity", "0.4");
});

test("offline buffered playback survives a network switch and stalled events", async ({
  page,
}) => {
  await page.clock.install();
  const ids = lookups(page);
  const { tick } = await fixture(page, "Off");
  await tick(17);
  await page.evaluate(() => window.dispatchEvent(new Event("offline")));
  await expect(page.locator(".networkBadge")).toHaveText("Offline");
  await tick(18);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator(".networkBadge")).toHaveCount(0);
  await page.locator("video").dispatchEvent("stalled");
  await tick(20);
  await page.clock.fastForward(4100);
  expect(ids).toHaveLength(1);
  await page.locator("video").dispatchEvent("stalled");
  await page.clock.fastForward(4100);
  await expect.poll(() => ids.length).toBe(2);
});

test("incoming Short keeps its image until the decoder has a frame", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (route) => {
    if (!route.request().postDataJSON().url.includes("/reel_watch_sequence"))
      return route.fallback();
    return route.fulfill({
      json: {
        entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
          command: { reelWatchEndpoint: { videoId } },
        })),
      },
    });
  });
  await page.getByLabel("Watch Shorts").click();
  await expect(page.locator(".swipePreview.ahead")).toHaveAttribute(
    "data-clip",
    "12345678901",
  );
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = () => new Promise<void>(() => {});
  });
  await page.mouse.move(160, 450);
  await page.mouse.down();
  await page.mouse.move(160, 200);
  await page.mouse.up();
  const layer = page.locator(".shortBridge");
  await expect(layer).toHaveCSS("background-image", /12345678901/);
  await expect(layer).toHaveCSS("pointer-events", "none");
  await page.locator(".reel video").dispatchEvent("loadeddata");
  await expect(layer).toHaveCount(0, { timeout: 750 });
});

test("skip countdown can be canceled and native sharing keeps the playback second", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Auto");
  await tick(8);
  await expect(page.locator(".skip")).toContainText("in 2");
  await page.getByText("Keep watching", { exact: true }).click();
  expect(await tick(11)).toBe(11);
  await page.evaluate(() =>
    Object.defineProperty(navigator, "share", {
      value: async ({ url }: ShareData) => (document.body.dataset.shared = url),
    }),
  );
  await page.getByLabel("Share", { exact: true }).first().click();
  await page.getByText("Share at 0:11").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-shared",
    "https://youtu.be/abcdefghijk?t=11",
  );
});
test("local dismissal survives refresh and the inbox opens a video", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page
    .locator("article")
    .filter({ hasText: "Ocean sunset" })
    .getByLabel("Video options")
    .click();
  await page.getByText("Hide for 24 hours").click();
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.getByText("Lake", { exact: true })).toBeVisible();
  await expect(page.getByText("Ocean sunset")).toHaveCount(0);
  await page.route("**/relay", (r) => {
    const { url, headers } = r.request().postDataJSON();
    if (!url.includes("get_notification_menu")) return r.fallback();
    expect(headers.authorization).toBe("Bearer test");
    return r.fulfill({
      json: {
        notificationRenderer: {
          read: false,
          shortMessage: { simpleText: "New on Blue" },
          navigationEndpoint: { watchEndpoint: { videoId: "abcdefghijk" } },
        },
      },
    });
  });
  await page.getByLabel("Notifications", { exact: true }).click();
  await expect(page.locator(".noticeDot")).toHaveAttribute(
    "data-unread",
    "true",
  );
  await page.getByText("New on Blue").click();
  await expect(page.locator("video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
});
test("history filters unfinished videos and removes only via offered action", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const tokens: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("/feedback")) {
      tokens.push(...JSON.parse(body).feedbackTokens);
      return r.fulfill({
        json: { feedbackResponses: [{ isProcessed: true }] },
      });
    }
    if (!url.includes("/browse") || JSON.parse(body).browseId !== "FEhistory")
      return r.fallback();
    return r.fulfill({
      json: {
        contents: [
          {
            videoRenderer: {
              title: { simpleText: "Partially watched" },
              videoId: "abcdefghijk",
              percentDurationWatched: 35,
              menu: {
                buttonRenderer: {
                  tooltip: "Remove from watch history",
                  serviceEndpoint: {
                    feedbackEndpoint: { feedbackToken: "remove-me" },
                  },
                },
              },
            },
          },
          {
            videoRenderer: {
              title: { simpleText: "Finished video" },
              videoId: "11111111111",
              percentDurationWatched: 100,
            },
          },
        ],
      },
    });
  });
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByLabel("Search history").fill("partially");
  await expect(page.getByText("Partially watched")).toBeVisible();
  await expect(page.getByText("Finished video")).toHaveCount(0);
  await page.getByLabel("Search history").fill("");
  await expect(page.getByText("Finished video")).toBeVisible();
  await page.getByText("Unfinished", { exact: true }).click();
  await expect(page.getByText("Finished video")).toHaveCount(0);
  await page.getByLabel("Video options").click();
  page.once("dialog", (d) => d.accept());
  await page.getByText("Remove from watch history").click();
  await expect(page.getByText("Partially watched")).toHaveCount(0);
  expect(tokens).toEqual(["remove-me"]);
});
test("private playlist creation, order, rename and confirmed deletion", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const changes: any[] = [];
  await page.route("**/relay", (r) => {
    const { url, body, headers } = r.request().postDataJSON();
    const req = JSON.parse(body || "{}");
    if (url.includes("/browse") && req.browseId === "VLPLtest")
      return r.fulfill({
        json: {
          playlistHeaderRenderer: { editableDetails: { canDelete: true } },
          playlistVideoListRenderer: {
            isEditable: true,
            contents: ["First", "Second"].map((name, i) => ({
              playlistVideoRenderer: {
                title: { simpleText: name },
                videoId: i ? "abcdefghijk" : "00000000000",
                setVideoId: "entry" + i,
              },
            })),
          },
        },
      });
    if (!/playlist\/(create|delete)|edit_playlist/.test(url))
      return r.fallback();
    expect(headers.authorization).toBe("Bearer test");
    changes.push(req);
    return r.fulfill({
      json: { status: "STATUS_SUCCEEDED", playlistId: "PLtest" },
    });
  });
  await page.getByRole("button", { name: "You", exact: true }).click();
  await page.getByRole("button", { name: "Playlists", exact: true }).click();
  await page.getByText("New playlist", { exact: true }).click();
  await page.getByLabel("Playlist name").fill("Private set");
  await page.getByText("Create playlist").click();
  await page.getByText("Edit playlist").click();
  await page.getByLabel("Move up Second").click();
  await expect(page.locator(".moveItem").first()).toHaveText("Second");
  await page.getByLabel("Playlist name").fill("Renamed");
  await page.getByText("Rename playlist").click();
  await expect(page.getByText("Playlist renamed")).toBeVisible();
  page.once("dialog", (d) => d.dismiss());
  await page.getByText("Delete playlist").click();
  expect(changes).toHaveLength(3);
  page.once("dialog", (d) => d.accept());
  await page.getByText("Delete playlist").click();
  await expect(page.getByText("New playlist", { exact: true })).toBeVisible();
  expect(changes).toMatchObject([
    { title: "Private set", privacyStatus: "PRIVATE" },
    {
      actions: [
        {
          action: "ACTION_MOVE_VIDEO_AFTER",
          setVideoId: "entry0",
          movedSetVideoIdPredecessor: "entry1",
        },
      ],
    },
    {
      actions: [
        { action: "ACTION_SET_PLAYLIST_NAME", playlistName: "Renamed" },
      ],
    },
    { playlistId: "PLtest" },
  ]);
});

test("profile storage isolates searches, positions and preferences through account changes", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => {
    sessionStorage.setItem("test-relaunch", "yes");
    localStorage.setItem("itube:search", JSON.stringify(["unclaimed query"]));
    const prefix = history.state.profile;
    localStorage.setItem(prefix + "search", JSON.stringify(["owner query"]));
    localStorage.setItem(
      prefix + "pos:abcdefghijk",
      JSON.stringify({ time: 120, length: 200 }),
    );
    localStorage.setItem(prefix + "previews", "false");
  });
  await page.getByLabel("Search", { exact: true }).click();
  await expect(page.getByText("owner query", { exact: true })).toBeVisible();
  await expect(page.getByText("unclaimed query")).toHaveCount(0);
  await page.getByLabel("Back", { exact: true }).click();
  await page.getByLabel("Settings").click();
  await page.getByText("Sign out of YouTube on this device").click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.evaluate(() =>
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        profile: "00000000-0000-4000-8000-000000000002",
        access_token: "test",
        refresh_token: "other",
        expiry_date: "2099-01-01",
      }),
    ),
  );
  await page.reload();
  await page.getByLabel("Settings").click();
  await expect(page.getByText("Import pre-1.19 local data")).toHaveCount(0);
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Search", { exact: true }).click();
  await expect(page.getByText(/owner query|unclaimed query/)).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      ["search", "pos:abcdefghijk", "previews"].map((k) =>
        localStorage.getItem(history.state.profile + k),
      ),
    ),
  ).toEqual([null, null, null]);
});
test("subscription strip filters live channels and continue watching resumes", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (
      !url.includes("/browse") ||
      !["FEsubscriptions", "FEhistory"].includes(JSON.parse(body).browseId)
    )
      return r.fallback();
    return r.fulfill({
      json: {
        contents: ["Blue", "Green"].map((name, i) => ({
          videoRenderer: {
            title: { simpleText: name + " upload" },
            videoId: i ? "abcdefghijk" : "00000000000",
            ownerText: { simpleText: name },
            lengthText: { simpleText: i ? "3:20" : "LIVE" },
            percentDurationWatched: i ? 40 : 0,
          },
        })),
      },
    });
  });
  await page
    .getByRole("button", { name: "Subscriptions", exact: true })
    .click();
  await expect(page.locator(".sourceStrip b")).toHaveText("LIVE");
  await page.getByText("Organize channels").click();
  await page.getByLabel("Manage channel").selectOption("Blue");
  await page.getByLabel("Favorite", { exact: true }).check();
  await page.getByLabel("Group", { exact: true }).fill("Science");
  const filter = page.getByLabel("Upload filter");
  for (const name of ["favorites", "group:Science", "unread"]) {
    await filter.selectOption(name);
    await expect(page.locator("article .caption")).toHaveText(["Blue upload"]);
  }
  await page.getByText("Mark 1 read").click();
  await expect(page.locator("article .caption")).toHaveCount(0);
  await filter.selectOption("");

  await page
    .locator(".sourceStrip")
    .getByText("Green", { exact: true })
    .click();
  await expect(page.locator("article .caption")).toHaveText(["Green upload"]);
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.locator(".resumeShelf").getByText("Green upload").click();
  const v = page.locator(".watch video");
  await expect(v).toHaveAttribute("data-stream", /googlevideo/);
  await v.dispatchEvent("loadedmetadata");
  await expect(v).toHaveJSProperty("currentTime", 80);
});
test("readable caption tracks offer styling, search, highlighting and seeking", async ({
  page,
}) => {
  await fixture(page, "Off");
  const media = page.locator(".watch video");
  await media.evaluate((v: HTMLVideoElement) => {
    v.addTextTrack("subtitles", "English", "en");
    const de = v.addTextTrack("captions", "Deutsch", "de");
    de.addCue(new VTTCue(0, 20, "Guten Morgen"));
    de.addCue(new VTTCue(20, 40, "Die Sonne"));
    v.dispatchEvent(new Event("loadedmetadata"));
  });
  await page.getByLabel("Playback settings").click();
  await page.getByText("Caption preferences").click();
  await page.getByLabel("Preferred language").selectOption("de");
  await page.getByLabel("Show captions").check();
  await page.getByLabel("Text size").selectOption("24px");
  await expect
    .poll(() => media.evaluate((v: HTMLVideoElement) => v.textTracks[1].mode))
    .toBe("showing");
  await expect(media).toHaveAttribute("data-cc-size", "");
  await page.getByText("Show transcript", { exact: true }).click();
  await page.getByLabel("Search transcript").fill("Sonne");
  await expect(page.locator(".transcript .cueList button")).toHaveCount(1);
  await page.locator(".transcript .cueList button").click();
  await expect(media).toHaveJSProperty("currentTime", 20);
  await expect(page.locator(".transcript .cueList button")).toHaveAttribute(
    "aria-current",
    "true",
  );
});
async function openPlaylistQueue(page: Page, names: string[]) {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/browse") || JSON.parse(body).browseId !== "VLLL")
      return r.fallback();
    return r.fulfill({
      json: {
        contents: names.map((name, i) => ({
          playlistVideoRenderer: {
            title: { simpleText: name },
            shortBylineText: { simpleText: i < 3 ? "Lake" : "Ocean" },
            lengthText: { simpleText: ["", "8:00", "6:00", "2:00", ""][i] },
            videoId: String(i).repeat(11),
          },
        })),
      },
    });
  });
  await page.getByRole("button", { name: "You", exact: true }).click();
  await page.getByText("Liked videos").click();
  await page.getByRole("button", { name: "Play all" }).click();
  await page.getByLabel("Minimize").click();
  const queue = page.getByRole("button", { name: "Queue", exact: true });
  await queue.click();
  return queue;
}
test("release 137 · plan a queue within a time budget and undo edits", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await openPlaylistQueue(page, ["Now", "Two", "Three", "Four", "Five"]);
  const rows = page.locator(".queueItem strong");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Plan queue");
  const plan = page.locator(".queuePlan");
  expect(await plan.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.getByLabel("Find in queue").fill("ocean");
  await expect(plan.getByRole("checkbox")).toHaveCount(2);
  await page.getByLabel("Filter queue").selectOption("Unknown duration");
  await click("Select matches");
  await expect(plan.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await page.getByLabel("Find in queue").fill("");
  await page.getByLabel("Filter queue").selectOption("All");
  await page.getByLabel("Time available").selectOption("10");
  await click("Select what fits");
  await expect(plan.locator(".queueTime")).toContainText("10:00");
  await click("Move to front");
  await expect(rows).toHaveText(["Two", "Four", "Three", "Five"]);
  await click("Undo reorder");
  await click("Plan queue");
  await click("Shortest first");
  await expect(rows).toHaveText(["Four", "Three", "Two", "Five"]);
  await click("Undo reorder");
  await click("Plan queue");
  await click("Space out channels");
  await expect(rows).toHaveText(["Two", "Four", "Three", "Five"]);
  await click("Plan queue");
  await page.getByLabel("Find in queue").fill("Lake");
  await click("Select matches");
  await click("Remove selected");
  await expect(rows).toHaveText(["Four", "Five"]);
  await click("Undo removal");
  await expect(rows).toHaveCount(4);
});
test("playlist queue supports drag and automatic repeat", async ({ page }) => {
  const queue = await openPlaylistQueue(page, ["One", "Two", "Three"]);
  await page.getByLabel("Repeat queue").click();
  await page.getByLabel("Drag Two").hover();
  const a = await page.getByLabel("Drag Two").boundingBox(),
    b = await page.getByLabel("Drag Three").boundingBox();
  await page.mouse.move(a!.x + a!.width / 2, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width / 2, b!.y + b!.height / 2, {
    steps: 10,
  });
  await expect(
    page.locator('.queueItem[data-target="true"] strong'),
  ).toHaveText("Three");
  await page.mouse.up();
  await expect(page.locator(".queueItem strong")).toHaveText(["Three", "Two"]);
  await page.getByLabel("Close", { exact: true }).click();
  await page.locator(".mini video").dispatchEvent("ended");
  await queue.click();
  await expect(page.locator(".queueItem strong")).toHaveText(["Two", "One"]);
});
test("Shorts double tap likes once and optional advancement changes the clip", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const writes: string[] = [];
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("reel_watch_sequence"))
      return r.fulfill({
        json: {
          entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
            command: { reelWatchEndpoint: { videoId } },
          })),
        },
      });
    if (url.includes("/next"))
      return r.fulfill({
        json: { likeButtonRenderer: { likeStatus: "INDIFFERENT" } },
      });
    if (url.includes("/like/")) {
      writes.push(url);
      return r.fulfill({ json: {} });
    }
    return r.fallback();
  });
  await page.getByLabel("Watch Shorts").click();
  await expect(
    page.getByRole("button", { name: "Like", exact: true }),
  ).toBeVisible();
  await page.locator(".shortSurface").dblclick();
  await expect(
    page.getByRole("button", { name: "Like", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.locator(".shortSurface").dblclick();
  await expect(
    page.getByRole("button", { name: "Like", exact: true }),
  ).toBeEnabled();
  expect(writes.length).toBe(1);
  await page.getByLabel("Playback settings").click();
  await page.getByLabel("Auto-advance Shorts").check();
  await page.getByLabel("Close", { exact: true }).click();
  const first = await page.locator(".reel video").elementHandle();
  await expect(page.locator(".reel video")).toHaveJSProperty("loop", false);
  await page.locator(".reel video").dispatchEvent("ended");
  await expect.poll(() => first!.evaluate((v) => v.isConnected)).toBe(false);
  await expect(page.locator(".reel video")).toBeInViewport();
  await page.getByLabel("Stop auto-advance").click();
  await expect(page.locator(".reel video")).toHaveJSProperty("loop", true);
});
test("account checks reject logged-out success shells and ambiguous writes", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const writes: string[] = [];
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("get_notification_menu"))
      return r.fulfill({
        json: {
          responseContext: { mainAppWebResponseContext: { loggedOut: true } },
          notificationRenderer: {
            shortMessage: { simpleText: "Invalid notice" },
          },
        },
      });
    if (url.includes("playlist/create")) {
      writes.push(url);
      return r.fulfill({
        json: {
          playlistId: "PLunconfirmed",
          alerts: [{ alertRenderer: { type: "ERROR" } }],
        },
      });
    }
    return r.fallback();
  });
  await page.getByLabel("Settings").click();
  await page.getByText("Diagnostics", { exact: true }).click();
  await page.getByText("Account diagnostics").click();
  await page.getByText("Check account features").click();
  await expect(page.getByText("Inbox unavailable")).toBeVisible();
  expect(writes).toHaveLength(0);
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Save video", { exact: true }).first().click();
  await page.getByText("New playlist", { exact: true }).click();
  await page.getByLabel("Playlist name").fill("Example");
  await page.getByText("Create playlist").click();
  await expect(page.getByText(/Couldn’t confirm creation/)).toBeVisible();
  expect(writes).toHaveLength(1);
});
test("1.18 upgrade imports only on confirmation and reopens the same selected channel", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (!url.includes("accounts_list")) return r.fallback();
    return r.fulfill({
      json: {
        contents: [
          {
            accountItem: {
              isSelected: false,
              channelId: "UC0000000000000000000000",
            },
          },
          {
            accountItem: {
              isSelected: true,
              channelId: "UCabcdefghijklmnopqrstuv",
            },
          },
        ],
      },
    });
  });
  await page.evaluate(() => {
    sessionStorage.setItem("test-relaunch", "yes");
    localStorage.setItem("itube:search", JSON.stringify(["my earlier search"]));
    sessionStorage.setItem(
      "itube-session",
      JSON.stringify({
        access_token: "test",
        refresh_token: "dummy",
        expiry_date: "2099-01-01",
      }),
    );
  });
  await page.reload();
  await page.getByLabel("Settings").click();
  const button = page.getByText("Import pre-1.19 local data");
  await expect(button).toBeVisible();
  expect(await page.evaluate(() => history.state.profile)).toBe(
    "itube:profile:UCabcdefghijklmnopqrstuv:",
  );
  page.once("dialog", (d) => d.dismiss());
  await button.click();
  expect(
    await page.evaluate(() =>
      localStorage.getItem(history.state.profile + "search"),
    ),
  ).toBeNull();
  page.once("dialog", (d) => d.accept());
  await Promise.all([page.waitForEvent("load"), button.click()]);
  await page.getByLabel("Search", { exact: true }).click();
  await expect(page.getByText("my earlier search")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("itube:search")),
  ).toBeNull();
});
test("transcript reads a YouTube endpoint on demand when native tracks are absent", async ({
  page,
}) => {
  await fixture(page, "Off");
  let requests = 0;
  await page.route("**/relay", (r) => {
    const { url, body, headers } = r.request().postDataJSON();
    if (url.includes("/next"))
      return r.fulfill({
        json: {
          engagementPanels: [{ getTranscriptEndpoint: { params: "offered" } }],
        },
      });
    if (!url.includes("/get_transcript")) return r.fallback();
    expect(JSON.parse(body).params).toBe("offered");
    expect(headers.authorization).toBe("Bearer test");
    requests++;
    return r.fulfill({
      json: {
        actions: [
          {
            transcriptSegmentRenderer: {
              startMs: "21000",
              endMs: "26500",
              snippet: { runs: [{ text: "Quiet water" }] },
            },
          },
        ],
      },
    });
  });
  await page.getByLabel("Playback settings").click();
  expect(requests).toBe(0);
  await page.getByText("Show transcript", { exact: true }).click();
  await page.getByText("Quiet water").click();
  await expect(page.locator(".watch video")).toHaveJSProperty(
    "currentTime",
    21,
  );
  expect(requests).toBe(1);
});
test("guest launch, public search, playback and local library never request account endpoints", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.canPlayType = () => "probably";
    Object.defineProperty(HTMLMediaElement.prototype, "src", {
      set(value) {
        this.setAttribute("data-stream", value);
      },
    });
    HTMLMediaElement.prototype.play = async function () {
      this.dispatchEvent(new Event("playing"));
    };
  });
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url, headers } = r.request().postDataJSON();
    requests.push(new URL(url).pathname);
    expect(headers.authorization).toBeUndefined();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    const responseContext = { mainAppWebResponseContext: { loggedOut: true } };
    if (url.includes("/search"))
      return r.fulfill({
        json: {
          responseContext,
          contents: [
            {
              videoRenderer: {
                title: { simpleText: "Public session" },
                videoId: "abcdefghijk",
                ownerText: { simpleText: "Studio" },
              },
            },
          ],
        },
      });
    if (url.includes("/player"))
      return r.fulfill({
        json: {
          playabilityStatus: { status: "OK" },
          videoDetails: { videoId: "abcdefghijk", title: "Public session" },
          streamingData: {
            formats: [],
            adaptiveFormats: [],
            hlsManifestUrl: "https://test.googlevideo.com/test.m3u8",
          },
        },
      });
    return r.fulfill({ json: { responseContext } });
  });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".welcome")).toHaveCount(0);
  await expect(
    page.getByLabel("Paste YouTube link", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Subscriptions" })).toHaveCount(
    0,
  );
  await page.getByText("Music", { exact: true }).click();
  await page.getByLabel("Save video", { exact: true }).click();
  await page.getByText("Public session").click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  await expect(
    page.getByRole("button", { name: "Like", exact: true }),
  ).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("itube:profile:guest:history")),
    )
    .toContain("Public session");
  await page.reload();
  await page.getByRole("button", { name: "You", exact: true }).click();
  await expect(page.getByText("Guest", { exact: true })).toBeVisible();
  await expect(page.locator(".historyStrip").first()).toContainText(
    "Public session",
  );
  await page
    .getByRole("button", { name: "Smart playlists", exact: true })
    .click();
  await page.getByRole("button", { name: "Following", exact: true }).click();
  await expect(page.getByText("No matching videos yet.")).toBeVisible();
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByRole("button", { name: /Saved.*On this device/ }).click();
  await expect(page.getByText("Public session")).toBeVisible();
  await page.getByLabel("Settings").click();
  await page.getByText("Sign in to YouTube", { exact: true }).click();
  await page.getByText("Continue as guest").click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("Explore", { exact: true })).toBeVisible();
  expect(
    requests.filter((p) =>
      /oauth|account|like|history|stats|feedback|subscription|playlist|notification/.test(
        p,
      ),
    ),
  ).toEqual([]);
});

test("low battery suspends speculative work and charging resumes it", async ({
  page,
}) => {
  await healthyNetwork(page);
  await page.addInitScript(() => {
    const power = Object.assign(new EventTarget(), {
      level: 0.1,
      charging: false,
    });
    Object.defineProperty(navigator, "getBattery", {
      value: async () => power,
    });
  });
  const ids = lookups(page);
  await page.clock.install();
  await fixture(page, "Off", false, "", false);
  await page.clock.fastForward(2500);
  expect(ids).toEqual([]);
  await page.evaluate(async () => {
    const b = await (navigator as any).getBattery();
    b.charging = true;
    b.dispatchEvent(new Event("chargingchange"));
  });
  await page.clock.fastForward(2500);
  await expect.poll(() => ids.length).toBe(1);
});

test("queued lookups use remaining wall time at double speed", async ({
  page,
}) => {
  const ids = lookups(page);
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:lookupOnly",
      "false",
    ),
  );
  const { tick } = await fixture(page, "Off");
  await page.getByLabel("Autoplay next video").dispatchEvent("click");
  await page
    .locator(".watch video")
    .evaluate((v: HTMLVideoElement) => (v.playbackRate = 2));
  await tick(150);
  expect(ids.length).toBe(1);
  await tick(165);
  await expect.poll(() => ids.length).toBe(2);
});
test("Safari defaults to limited preloading unless enabled explicitly", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "vendor", {
      value: "Apple Computer, Inc.",
    }),
  );
  const ids = lookups(page);
  const { tick } = await fixture(page, "Off");
  await page.getByLabel("Autoplay next video").dispatchEvent("click");
  await tick(185);
  await page.waitForTimeout(300);
  expect(ids).toHaveLength(1);
  await page.evaluate(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:lookupOnly",
      "false",
    ),
  );
  await tick(186);
  await expect.poll(() => ids.length).toBe(2);
});

test("watch cover waits for a presented frame and never captures taps", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      (window as any).present = cb;
      return 123;
    };
  });
  await fixture(page, "Off");
  const cover = page.locator(".frameCover");
  await expect(cover).toHaveCSS("pointer-events", "none");
  await page.evaluate(() => (window as any).present());
  await expect(cover).toHaveCount(0);
});

test("inbox separates unread items and exposes the channel behind a video", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("get_notification_menu"))
      return r.fallback();
    return r.fulfill({
      json: {
        contents: [true, false].map((read) => ({
          notificationRenderer: {
            read,
            shortMessage: {
              runs: [
                {
                  text: read ? "Older" : "Upload",
                  navigationEndpoint: {
                    browseEndpoint: { browseId: "UCabcdefghijklmnopqrstuv" },
                  },
                },
              ],
            },
            navigationEndpoint: { watchEndpoint: { videoId: "abcdefghijk" } },
          },
        })),
      },
    });
  });
  await page.getByLabel("Notifications", { exact: true }).click();
  await expect(page.locator(".inbox h3")).toHaveText(["Unread · 1", "Earlier"]);
  await expect(page.locator(".noticeMain").first()).toContainText("Upload");
  await page.getByText("View channel").first().click();
  await expect(page.locator(".inbox")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => history.state.route.arg))
    .toBe("UCabcdefghijklmnopqrstuv");
});

test("channel audio and caption defaults survive reload without changing global captions", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, "audioTracks", {
      get() {
        return ((this as any).nativeTracks ??= Object.assign(
          new EventTarget(),
          {
            length: 2,
            0: { label: "German", language: "de", enabled: false },
            1: { label: "English - original", language: "en", enabled: true },
          },
        ));
      },
    });
  });
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/player"))
      return r.fallback();
    return r.fulfill({
      json: {
        playabilityStatus: { status: "OK" },
        videoDetails: {
          videoId: "abcdefghijk",
          title: "Ocean sunset",
          channelId: "UCabcdefghijklmnopqrstuv",
        },
        streamingData: {
          formats: [],
          adaptiveFormats: [],
          hlsManifestUrl: "https://test.googlevideo.com/stream.m3u8",
        },
      },
    });
  });
  const open = async () => {
    await page.getByText("Ocean sunset").click();
    await page.getByLabel("Playback settings").click();
    await page.getByText("Caption preferences", { exact: true }).click();
  };
  await open();
  const track = page.getByLabel("Audio track", { exact: true });
  await expect(track).toHaveValue("1");
  await track.selectOption("0");
  await page.getByLabel("Remember audio language for this channel").check();
  await page.getByLabel("Remember captions for this channel").check();
  await page.getByLabel("Preferred language").selectOption("de");
  await page.reload();
  await open();
  await expect(track).toHaveValue("0");
  await expect(page.getByLabel("Preferred language")).toHaveValue("de");
  await page.getByLabel("Remember captions for this channel").uncheck();
  await expect(page.getByLabel("Preferred language")).toHaveValue("");
});

test("comment drafts survive dismissal and logged-out ratings stay unconfirmed", async ({
  page,
}) => {
  const { stats } = await fixture(page, "Off");
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/comment/perform_comment_action")
      ? r.fulfill({
          json: {
            actions: [{}],
            responseContext: { mainAppWebResponseContext: { loggedOut: true } },
          },
        })
      : r.fallback(),
  );
  const open = () => page.locator(".commentCard .preview").click();
  await open();
  const draft = page.getByRole("textbox", { name: "Comment", exact: true });
  await draft.fill("Keep here");
  const row = page.locator(".comment").first();
  await row.getByLabel("Reply", { exact: true }).click();
  await row.getByLabel("Public reply").fill("My reply");
  await page.getByLabel("Close", { exact: true }).click();
  await open();
  await expect(draft).toHaveValue("Keep here");
  await expect(row.getByLabel("Public reply")).toHaveValue("My reply");
  expect(stats.posts).toBe(0);
  const like = row.getByLabel("Like comment", { exact: true });
  await like.click();
  await expect(row.getByRole("alert")).toBeVisible();
  await expect(like).toHaveAttribute("aria-pressed", "false");
});

test("landscape fill and reset preserve the playback position", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off");
  await tick(34);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.getByRole("button", { name: "Zoom to fill" })).toHaveCount(
    0,
  );
  await page.getByLabel("Playback settings").click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Zoom to fill" })
    .click();
  const video = page.locator(".watch video");
  await expect(video).toHaveCSS("transform", /matrix/);
  await page.getByLabel("Playback settings").click();
  await page.getByRole("button", { name: "Reset video zoom" }).click();
  await expect(video).toHaveCSS("transform", "none");
  await expect(video).toHaveJSProperty("currentTime", 34);
});

test("search opens shared links without querying suggestions or recording the link", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const requests: string[] = [];
  await page.route("**/relay", (r) => {
    requests.push(r.request().postDataJSON().url);
    return r.fallback();
  });
  await page.getByLabel("Search", { exact: true }).click();
  await page
    .getByLabel("Search YouTube")
    .fill("https://youtu.be/abcdefghijk?si=example");
  await page.getByText("Open video in iTube").click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  expect(
    requests.some(
      (url) => url.includes("suggestqueries") || url.includes("/search"),
    ),
  ).toBe(false);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(
    "si=example",
  );
});

test("expired stream on foreground refreshes once at the saved second", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Off", false, "", false);
  let requests = 0;
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/player"))
      return r.fallback();
    requests++;
    return r.fulfill({
      json: {
        playabilityStatus: { status: "OK" },
        videoDetails: { videoId: "abcdefghijk", title: "Ocean sunset" },
        streamingData: {
          formats: [],
          adaptiveFormats: [],
          hlsManifestUrl:
            "https://test.googlevideo.com/" +
            requests +
            ".m3u8?expire=" +
            (requests === 1 ? Math.floor(Date.now() / 1000) + 90 : 4102444800),
        },
      },
    });
  });
  await page.getByText("Ocean sunset").click();
  const video = page.locator(".watch video");
  await expect(video).toHaveAttribute("data-stream", /1\.m3u8/);
  await tick(64);
  await page.evaluate(() => {
    window.dispatchEvent(new Event("pagehide"));
    const now = Date.now();
    Date.now = () => now + 120000;
    window.dispatchEvent(new Event("pageshow"));
  });
  await expect(video).toHaveAttribute("data-stream", /2\.m3u8/);
  await video.dispatchEvent("loadedmetadata");
  await expect(video).toHaveJSProperty("currentTime", 64);
  expect(requests).toBe(2);
});

test("shared launch asks before playing and honors the timestamp", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.goto(
    "/?text=" + encodeURIComponent("Watch https://youtu.be/abcdefghijk?t=42"),
  );
  const play = page.getByText("Play shared video");
  await expect(play).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
  await expect(page.locator(".watch video")).toHaveCount(0);
  await play.click();
  const video = page.locator(".watch video");
  await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  await video.dispatchEvent("loadedmetadata");
  await expect(video).toHaveJSProperty("currentTime", 42);
});

test("shortcut links validate the host and appearance persists", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.evaluate(
    () => (location.hash = "share=https://example.com/watch?v=abcdefghijk"),
  );
  await page.getByLabel("Settings").click();
  await page.getByText("Appearance and gestures").click();
  await page.getByLabel("Compact feed").check();
  await page.getByLabel("Show History before Shorts").check();
  await page.getByLabel("Theme", { exact: true }).selectOption("light");
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/denseFeed/);
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await expect(page.locator("nav button").nth(1)).toHaveAttribute(
    "aria-label",
    "History",
  );
  await page.evaluate(
    () =>
      (location.hash =
        "share=" +
        encodeURIComponent("https://youtube.com/shorts/abcdefghijk")),
  );
  await expect(page.getByText("Play shared Short")).toBeVisible();
});

test("live DVR and chat only start on request and upcoming cards export reminders", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let calls = 0;
  const start = Math.floor(Date.now() / 1000) + 3600;
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (
      url.includes("/browse") &&
      JSON.parse(body).browseId === "FEsubscriptions"
    )
      return r.fulfill({
        json: {
          contents: [
            {
              videoRenderer: {
                title: { simpleText: "Studio now" },
                videoId: "abcdefghijk",
                thumbnailBadgeViewModel: {
                  text: "LIVE",
                  badgeStyle: "THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE",
                },
              },
            },
            {
              videoRenderer: {
                title: { simpleText: "Studio soon" },
                videoId: "00000000000",
                upcomingEventData: { startTime: String(start) },
              },
            },
          ],
        },
      });
    if (
      url.includes("/next") &&
      JSON.parse(body).context?.client?.clientName === "WEB"
    )
      return r.fulfill({
        json: {
          liveChatRenderer: {
            continuations: [
              { reloadContinuationData: { continuation: "next" } },
            ],
          },
        },
      });
    if (url.includes("/live_chat/get_live_chat")) {
      calls++;
      return r.fulfill({
        json: {
          continuationContents: {
            liveChatContinuation: {
              actions: [
                {
                  addChatItemAction: {
                    item: {
                      liveChatTextMessageRenderer: {
                        id: "a",
                        authorName: { simpleText: "Blue" },
                        message: { runs: [{ text: "Studio message" }] },
                      },
                    },
                  },
                },
              ],
              continuations: [
                {
                  timedContinuationData: {
                    continuation: "again",
                    timeoutMs: 10000,
                  },
                },
              ],
            },
          },
        },
      });
    }
    return r.fallback();
  });
  await page
    .getByRole("button", { name: "Subscriptions", exact: true })
    .click();
  const file = page.waitForEvent("download");
  await page.getByText(/Add reminder/).click();
  const download = await file;
  const data = await (
    await import("node:fs/promises")
  ).readFile(await download.path(), "utf8");
  expect(data).toContain("TRIGGER:-PT10M");
  expect(data).toContain("SUMMARY:Studio soon");
  await page.getByText("Studio now").click();
  const video = page.locator(".watch video");
  await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  await expect(page.getByLabel("Live DVR")).toHaveCount(0);
  await video.evaluate(
    (v) =>
      Object.defineProperty(v, "seekable", {
        value: { length: 1, start: () => 30, end: () => 180 },
      }) && true,
  );
  await expect(page.getByLabel("Live DVR")).toHaveAttribute("min", "30");
  await page.getByText("Go live", { exact: true }).click();
  await expect(video).toHaveJSProperty("currentTime", 179.75);
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Live chat" }).click();
  await expect(page.getByText(/Studio message/)).toBeVisible();
  expect(calls).toBe(1);
  await page.getByLabel("Close", { exact: true }).click();
  await video.dispatchEvent("error");
  await expect(page.getByText("Use YouTube player")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  await page.getByText("Use YouTube player").click();
  await expect(page.locator(".liveEmbed")).toHaveAttribute(
    "src",
    "https://www.youtube-nocookie.com/embed/abcdefghijk?playsinline=1",
  );
});

test("feed navigation stays anchored during rapid scroll reversals and viewport changes", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.addStyleTag({
    content: "main {min-height: 3600px} .navAnchor {padding-bottom: 34px}",
  });
  const bar = page.locator("nav");
  for (const height of [844, 535, 844]) {
    await page.setViewportSize({ width: 390, height });
    const anchored = await bar.evaluate(async (nav) => {
      const anchor = nav.parentElement!;
      for (const y of [620, 450, 860, 715, 940, 670, 530]) {
        window.scrollTo(0, y);
        await new Promise(requestAnimationFrame);
        const r = nav.getBoundingClientRect();
        const frame = anchor.getBoundingClientRect();
        if (
          Math.abs(frame.bottom - innerHeight) > 1 ||
          r.top < innerHeight - 34 - r.height - 1 ||
          getComputedStyle(anchor).transform !== "none"
        )
          return false;
      }
      return true;
    });
    expect(anchored).toBe(true);
    await expect
      .poll(() =>
        bar.evaluate((nav) => {
          const rect = nav.getBoundingClientRect();
          return (
            Math.abs(innerHeight - 34 - rect.bottom) < 1 &&
            nav.contains(
              document.elementFromPoint(rect.left + 32, rect.top + 22),
            )
          );
        }),
      )
      .toBe(true);
  }
  await page.getByRole("button", { name: "History", exact: true }).click();
  await expect(page.locator("nav [aria-current]")).toHaveAttribute(
    "aria-label",
    "History",
  );
});

test("installed feed isolates scrolling and keeps navigation at the bottom of short subscriptions", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await fixture(page, "Off", false, "", false);
  const feed = page.locator(".installedFeed");
  const nav = page.locator("nav");
  const pinned = async () => {
    await expect
      .poll(() =>
        nav.evaluate((n) => {
          const r = n.getBoundingClientRect();
          return (
            window.scrollY === 0 &&
            Math.abs(innerHeight - r.bottom - 8) < 1 &&
            n.contains(document.elementFromPoint(r.left + 30, r.top + 24))
          );
        }),
      )
      .toBe(true);
  };
  await page.addStyleTag({ content: "main:has(.brand) {min-height:3200px}" });
  await feed.evaluate((el) => el.scrollTo(0, 840));
  await expect(page.locator("main")).toHaveClass(/readingHome/);
  await feed.evaluate((el) => el.scrollTo(0, 460));
  await pinned();
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (
      !url.includes("/browse") ||
      JSON.parse(body).browseId !== "FEsubscriptions"
    )
      return r.fallback();
    return r.fulfill({
      json: {
        contents: Array.from({ length: 10 }, (_, i) => ({
          videoRenderer: {
            title: { simpleText: "Upload " + i },
            videoId: String(i).padStart(11, "0"),
            ownerText: { simpleText: i ? "Blue" : "Green" },
          },
        })),
      },
    });
  });
  await page
    .getByRole("button", { name: "Subscriptions", exact: true })
    .click();
  await expect(page.locator("article")).toHaveCount(10);
  await feed.evaluate((el) => el.scrollTo(0, 700));
  await expect(feed).toHaveJSProperty("scrollTop", 700);
  await pinned();
  await page
    .locator(".sourceStrip")
    .getByText("Green", { exact: true })
    .click();
  await expect(page.locator("article")).toHaveCount(1);
  await expect(feed).toHaveJSProperty("scrollTop", 0);
  for (const height of [530, 844]) {
    await page.setViewportSize({ width: 390, height });
    await pinned();
  }
});

for (const tab of ["Home", "Subscriptions"]) {
  test(
    "installed mini-player remains visible after swipe into scrolled " + tab,
    async ({ page }) => {
      await page.addInitScript(() =>
        Object.defineProperty(navigator, "standalone", { value: true }),
      );
      await fixture(page, "Off", false, "", false);
      if (tab !== "Home")
        await page.getByRole("button", { name: tab, exact: true }).click();
      await page.addStyleTag({
        content:
          "main .grid{padding-top:1200px;padding-bottom:1400px}.watch{min-height:2000px}.navAnchor{padding-bottom:34px}",
      });
      const feed = page.locator(".installedFeed");
      const card = page
        .locator("article .card")
        .filter({ hasText: "Ocean sunset" })
        .first();
      await card.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const y = await feed.evaluate((el) => el.scrollTop);
      expect(y).toBeGreaterThan(500);
      await card.click();
      const video = page.locator(".watch video");
      await expect(video).toHaveAttribute("data-stream", /googlevideo/);
      const original = await video.elementHandle();
      await video.evaluate((v: HTMLVideoElement) => {
        v.currentTime = 47;
        v.dispatchEvent(new Event("playing"));
      });
      for (let pass = 0; pass < 2; pass++) {
        await page.evaluate(() => window.scrollTo(0, 320));
        await page.mouse.move(160, 138);
        await page.mouse.down();
        await page.mouse.move(160, 410, { steps: 9 });
        await page.mouse.up();
        const mini = page.locator(".mini .dock");
        await expect(mini).toBeVisible();
        await expect(feed).toHaveJSProperty("scrollTop", y);
        await expect(page.locator(".pullBackdrop")).toHaveCount(0);
        await expect(mini).toHaveCSS("transform", "none");
        for (const height of [844, 590, 844]) {
          await page.setViewportSize({ width: 390, height });
          await feed.evaluate((el) => el.scrollBy(0, 80));
          await expect
            .poll(() =>
              mini.evaluate((el) => {
                const r = el.getBoundingClientRect();
                const bar = document
                  .querySelector(".navAnchor")!
                  .getBoundingClientRect();
                const v = el.querySelector("video")!;
                return (
                  window.scrollY === 0 &&
                  r.top >= 0 &&
                  r.bottom <= bar.top &&
                  r.left >= 0 &&
                  r.right <= innerWidth + 1 &&
                  r.width > 140 &&
                  r.height > 70 &&
                  el.contains(
                    document.elementFromPoint(
                      r.x + r.width / 2,
                      r.y + r.height / 2,
                    ),
                  ) &&
                  !v.paused &&
                  v.currentTime >= 47 &&
                  getComputedStyle(el).opacity === "1"
                );
              }),
            )
            .toBe(true);
        }
        await expect(mini.getByLabel("Close player")).toBeInViewport();
        expect(
          await original!.evaluate(
            (v) => v === document.querySelector(".mini video"),
          ),
        ).toBe(true);
        await feed.evaluate((el, y) => el.scrollTo(0, y), y);
        await mini.locator(".expand").click();
        await expect(video).toBeVisible();
        await expect(page.locator(".watch .stage")).toHaveCSS(
          "transform",
          "none",
        );
      }
    },
  );
}

test("settings pages share a readable layout and restore navigation focus", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.getByLabel("Settings", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator(".build")).toContainText("iTube");
  await expect(dialog.getByText("Clear local data")).toHaveCount(0);
  for (const [width, scheme] of [
    [390, "dark"],
    [320, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: scheme });
    const check = async (id: string) => {
      expect(
        await dialog
          .locator("header strong")
          .evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      if (process.env.SETTINGS_CAPTURE)
        await page.screenshot({
          path: "/tmp/prefs-" + width + "-" + id + ".png",
        });
    };
    await check("main");
    for (const id of [
      "appearance",
      "feed",
      "playback",
      "community",
      "privacy",
      "diagnostics",
      "links",
    ]) {
      const entry = dialog.locator('[data-page="' + id + '"]');
      await expect(entry).toHaveCSS("font-size", "16px");
      await entry.click();
      if (id === "privacy")
        await expect(dialog.getByText("Clear local data")).toBeVisible();
      if (id === "community")
        await dialog
          .getByLabel("SponsorBlock", { exact: true })
          .selectOption("Auto");
      await check(id);
      await dialog.getByLabel("Back to settings").click();
      await expect(entry).toBeFocused();
    }
  }
  await dialog.getByLabel("Close", { exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

for (const outcome of [
  "stalled",
  "failed",
  "paused",
  "blocked",
  "playing",
  "suspended",
]) {
  test("lock screen Play while hidden – " + outcome, async ({ page }) => {
    await page.clock.install();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaSession", {
        value: {
          setActionHandler(name: string, fn: Function) {
            Reflect.set(window, "remote" + name, fn);
          },
        },
      });
    });
    const ids = lookups(page);
    const { tick } = await fixture(page, "Off");
    await tick(42);
    const count = ids.length;
    const video = page.locator(".watch video");
    await video.evaluate((v: HTMLVideoElement, outcome) => {
      Object.defineProperty(document, "hidden", {
        value: true,
        configurable: true,
      });
      document.dispatchEvent(new Event("visibilitychange"));
      v.play = async function () {
        if (outcome === "blocked")
          throw new DOMException("", "NotAllowedError");
        if (outcome === "failed") throw new DOMException("", "AbortError");
      };
      Reflect.get(window, "remoteplay")();
      if (outcome === "paused") Reflect.get(window, "remotepause")();
    }, outcome);
    if (outcome === "playing") await tick(43);
    if (outcome === "suspended") {
      await page.clock.setSystemTime(new Date(Date.now() + 60000));
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          value: false,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    } else await page.clock.fastForward(5500);
    if (
      outcome === "stalled" ||
      outcome === "failed" ||
      outcome === "suspended"
    ) {
      await expect.poll(() => ids.length).toBe(count + 1);
      await video.dispatchEvent("loadedmetadata");
      await expect(video).toHaveJSProperty("currentTime", 42);
    } else expect(ids).toHaveLength(count);
  });
}
test("mobile navigation uses a glass pill with named icon buttons", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixture(page, "Off", false, "", false);
  const bar = page.getByRole("navigation");
  await expect(bar.getByRole("button", { name: "Home" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(bar.locator(".tabLabel").first()).toBeHidden();
  expect(
    await bar.evaluate(
      (n) =>
        getComputedStyle(n).backdropFilter ||
        getComputedStyle(n).getPropertyValue("-webkit-backdrop-filter"),
    ),
  ).toContain("blur");
  await page.setViewportSize({ width: 810, height: 844 });
  await expect(bar.locator(".tabLabel").first()).toBeVisible();
});

test("glass drag previews tabs and commits once on release", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const nav = page.getByRole("navigation");
  const home = nav.getByRole("button", { name: "Home" });
  const history = nav.getByRole("button", { name: "History" });
  const a = (await home.boundingBox())!,
    b = (await history.boundingBox())!;
  const y = a.y + a.height / 2;
  await page.mouse.move(a.x + a.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, y, { steps: 5 });
  await expect(nav).toHaveAttribute("data-tracking", "");
  await expect(home).toHaveAttribute("aria-current", "page");
  expect(
    await nav.evaluate((el) =>
      parseFloat(el.style.getPropertyValue("--tab-x")),
    ),
  ).toBeCloseTo(300, 0);
  await page.mouse.up();
  await expect(history).toHaveAttribute("aria-current", "page");
  const clock = history.locator("svg");
  await expect(clock).toHaveCSS("fill", "none");
  await expect(clock).toHaveCSS("stroke-width", "2.4px");
  await page.goBack();
  await expect(clock).toHaveCSS("stroke-width", "1.9px");
  await expect(home).toHaveAttribute("aria-current", "page");
});

test("lock playback defaults to the same video and persists opt-out", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "audioSession", {
      value: { type: "auto" },
    }),
  );
  const { tick } = await fixture(page, "Off");
  await tick(31);
  const session = () =>
    page.evaluate(() => Reflect.get(navigator, "audioSession").type);
  await expect.poll(session).toBe("playback");
  expect(
    await page.locator(".watch video").evaluate((v) => {
      const audio = Reflect.get(navigator, "audioSession");
      function start(type: string, state: string) {
        Object.assign(audio, { type, state });
        v.dispatchEvent(new Event("playing"));
        return audio.type;
      }
      return [
        start("auto", "interrupted"),
        start("play-and-record", "active"),
        start("auto", "active"),
      ];
    }),
  ).toEqual(["auto", "play-and-record", "playback"]);
  const video = await page.locator(".watch video").elementHandle();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  expect(
    await video!.evaluate(
      (v: HTMLVideoElement) => v.isConnected && v.currentTime === 31,
    ),
  ).toBe(true);
  await page.getByLabel("Playback settings").click();
  const toggle = page.getByRole("switch", { name: "Keep playing when locked" });
  await expect(toggle).toBeChecked();
  await toggle.click();
  await expect.poll(session).toBe("auto");
  await page.evaluate(() => sessionStorage.setItem("test-relaunch", "yes"));
  await page.reload();
  await page.getByLabel("Settings", { exact: true }).click();
  await page.locator('[data-page="playback"]').click();
  await expect(toggle).not.toBeChecked();
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByText("Ocean sunset").first().click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  expect(await session()).toBe("auto");
});

test("route entry motion respects reduced motion and clears after back", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = Element.prototype.animate;
    Element.prototype.animate = function (frames, opts) {
      if (typeof opts === "object" && opts?.id === "route-entry")
        Reflect.set(
          window,
          "routeCount",
          (Reflect.get(window, "routeCount") || 0) + 1,
        );
      return original.call(this, frames, opts);
    };
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await fixture(page, "Off", false, "", false);
  await page.getByLabel("Search", { exact: true }).click();
  await expect(page.getByLabel("Search YouTube")).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "routeCount"))).toBe(1);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByLabel("Back", { exact: true }).click();
  await expect(page.locator("article")).toHaveCount(2);
  expect(await page.evaluate(() => Reflect.get(window, "routeCount"))).toBe(1);
});

test("touch tab drag cancels outside the bar and commits the released tab", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CDP touch injection");
  await fixture(page, "Off", false, "", false);
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setTouchEmulationEnabled", { enabled: true });
  const nav = page.getByRole("navigation");
  const selected = nav.locator("[aria-current]");
  const box = (await nav.boundingBox())!;
  const y = box.y + box.height / 2;
  for (const outside of [true, false]) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: 55, y }],
    });
    for (const x of [88, 145, 211, 266]) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: outside && x === 266 ? y - 100 : y }],
      });
    }
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(selected).toHaveAttribute(
      "aria-label",
      outside ? "Home" : "History",
    );
  }
});
test("signed Home preview does not wait for a slow saved page archive", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await expect
    .poll(() =>
      page.evaluate(() =>
        ["home", "feeds"].every(
          (slot) => !!localStorage.getItem("itube:snapshot:" + slot),
        ),
      ),
    )
    .toBe(true);
  await page.evaluate(() => sessionStorage.setItem("test-relaunch", "yes"));
  await page.addInitScript(() => {
    const read = crypto.subtle.decrypt.bind(crypto.subtle);
    crypto.subtle.decrypt = (options, key, bytes) => {
      const name = new TextDecoder().decode(
        (options as AesGcmParams).additionalData,
      );
      if (name === "itube:snapshot:feeds")
        return new Promise<ArrayBuffer>((resolve) => {
          Reflect.set(window, "releasePages", () =>
            resolve(read(options, key, bytes)),
          );
        });
      return read(options, key, bytes);
    };
  });
  await page.reload();
  await expect(page.locator(".restoring article").first()).toBeVisible();
  await page.evaluate(() => Reflect.get(window, "releasePages")());
  await expect(page.locator("main .card").first()).toBeVisible();
});

test("3g skips speculative feed lookups and still opens the chosen video", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      value: Object.assign(new EventTarget(), { effectiveType: "3g" }),
    });
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:previews",
      "false",
    );
  });
  const ids = lookups(page);
  await page.clock.install();
  await fixture(page, "Off", false, "", false);
  await page.clock.fastForward(1100);
  expect(ids).toHaveLength(0);
  await page.getByText("Ocean sunset").click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  expect(ids).toHaveLength(1);
});

test("phone sheets share readable headers and fit compact widths", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 670 });
  await fixture(page, "Off");
  await page.getByLabel("Playback settings").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.locator("header")).toHaveCSS("font-size", "17px");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  if (process.env.SETTINGS_CAPTURE)
    await page.screenshot({ path: "/tmp/125-playback.png" });
  await page.getByLabel("Close", { exact: true }).click();
  await page.getByLabel("Minimize").click();
  await expect(page.locator(".mini")).toBeVisible();
  await page.getByLabel("Video options").first().click();
  await expect(dialog.locator("header")).toHaveCSS("font-size", "17px");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  if (process.env.SETTINGS_CAPTURE)
    await page.screenshot({ path: "/tmp/125-menu.png" });
});

for (const scenario of [
  "playing",
  "aborted",
  "before hide",
  "early user",
  "early remote",
  "early stale",
  "early disabled",
  "early interrupted",
  "early sleep",
  "early denied",
  "early muted",
  "early opt out",
  "opt out",
  "relaunch",
  "denied",
  "disabled",
  "interrupted",
  "remote pause",
  "already paused",
  "late",
  "pagehide",
  "muted",
]) {
  test("automatic lock continuation · " + scenario, async ({ page }) => {
    const reports: string[][] = [];
    await page.route("**/diagnostics", (r) => {
      const report = r.request().postDataJSON();
      if (report.code === "background") reports.push(report.steps);
      return r.fulfill({ status: 204 });
    });
    await page.addInitScript((scenario) => {
      if (!scenario.endsWith("opt out"))
        localStorage.setItem("itube:reportErrors", "true");
      Object.defineProperty(navigator, "audioSession", {
        value: { type: "auto", state: "active" },
      });
      Object.defineProperty(navigator, "mediaSession", {
        value: {
          setActionHandler(key: string, fn: Function) {
            Reflect.set(window, "remote" + key, fn);
          },
        },
      });
      if (scenario.endsWith("disabled"))
        localStorage.setItem(
          "itube:profile:00000000-0000-4000-8000-000000000001:lockPlayback",
          "false",
        );
    }, scenario);
    const ids = lookups(page);
    const { tick } = await fixture(page, "Off");
    await tick(37);
    if (scenario === "early sleep") {
      await page.getByLabel("Playback settings").click();
      await page.getByLabel("Sleep timer").selectOption("15");
      await page.getByLabel("Close", { exact: true }).click();
    }
    const count = ids.length;
    const calls = await page
      .locator(".watch video")
      .evaluate(async (v: HTMLVideoElement, scenario) => {
        let clock = 1000;
        const order: string[] = [];
        if (scenario === "before hide" || scenario === "playing") {
          Object.defineProperty(performance, "now", {
            configurable: true,
            value: () => clock,
          });
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function (key, value) {
            if (key.includes("pos:") || key.endsWith("pendingError:background"))
              order.push("save");
            set.call(this, key, value);
          };
        }
        let attempts = 0,
          paused = scenario === "already paused";
        Object.defineProperty(v, "paused", { get: () => paused });
        v.muted = scenario.endsWith("muted");
        v.play = async () => {
          attempts++;
          order.push("play");
          clock += 310;
          if (scenario === "aborted") throw new DOMException("", "AbortError");
          if (scenario.endsWith("denied"))
            throw new DOMException("", "NotAllowedError");
          paused = false;
          v.dispatchEvent(new Event("playing"));
        };
        v.pause = () => {
          paused = true;
          v.dispatchEvent(new Event("pause"));
        };
        if (scenario === "early user") {
          const button = document.querySelector<HTMLButtonElement>(
            '.watch button[aria-label="Pause"]',
          );
          if (!button) throw new Error("Missing video pause button");
          button.click();
        } else if (scenario === "early sleep") {
          const now = Date.now();
          Date.now = () => now + 960000;
          // Expire the real sleep timer immediately before the lock.
          document.dispatchEvent(new Event("visibilitychange"));
          if (!paused) throw new Error("Sleep timer did not pause playback");
        } else if (scenario === "early remote")
          Reflect.get(window, "remotepause")();
        else if (scenario === "before hide" || scenario.startsWith("early "))
          v.pause();
        if (scenario === "early interrupted")
          Reflect.get(navigator, "audioSession").state = "interrupted";
        if (scenario === "early stale") {
          const now = Date.now();
          Date.now = () => now + 1100;
        }
        clock += 175;
        Object.defineProperty(document, "hidden", {
          value: true,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
        if (scenario === "playing") {
          // Include hide-time storage writes, not just the pause handler.
          clock += 35;
        }
        if (scenario === "pagehide")
          window.dispatchEvent(new Event("pagehide"));
        if (scenario === "interrupted")
          Reflect.get(navigator, "audioSession").state = "interrupted";
        if (scenario === "late") {
          const now = Date.now();
          Date.now = () => now + 3000;
        }
        if (scenario === "remote pause") Reflect.get(window, "remotepause")();
        else if (scenario !== "before hide" && !scenario.startsWith("early "))
          v.pause();
        await Promise.resolve();
        if (
          (scenario === "before hide" || scenario === "playing") &&
          (order[0] !== "play" || !order.includes("save"))
        )
          throw new Error("Resume order: " + order.join(","));
        const first = attempts;
        v.pause();
        return [first, attempts, v.currentTime];
      }, scenario);
    const expected = [
      "playing",
      "before hide",
      "early denied",
      "early opt out",
      "denied",
      "aborted",
      "relaunch",
      "opt out",
    ].includes(scenario)
      ? 1
      : 0;
    expect(calls).toEqual([expected, expected, 37]);
    expect(ids).toHaveLength(count);
    await expect(page.locator("audio[data-stream]")).toHaveCount(0);
    const draft = await page.evaluate(() =>
      localStorage.getItem("itube:pendingError:background"),
    );
    expect(reports).toEqual([]);
    if (scenario.endsWith("opt out")) {
      expect(draft).toBeNull();
      return;
    }
    expect(draft).toContain('"hidden"');
    if (scenario === "before hide")
      expect(JSON.parse(draft!).body).toMatchObject({
        pauseMs: -175,
        attemptMs: 0,
        playingMs: 310,
      });
    if (scenario === "playing")
      expect(JSON.parse(draft!).body).toMatchObject({
        pauseMs: 35,
        attemptMs: 35,
        playingMs: 345,
      });
    if (scenario === "early denied")
      expect(JSON.parse(draft!).body.playingMs).toBeNull();
    if (scenario === "relaunch") {
      await page.reload();
    } else {
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          value: false,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
    }
    await expect.poll(() => reports.length).toBe(1);
    const marker: Record<string, string> = {
      playing: "resolved",
      "remote pause": "remote_pause",
      "already paused": "paused",
      muted: "silent",
      "before hide": "pause_before_hide",
      "early user": "paused",
      "early remote": "paused",
      "early stale": "paused",
      "early muted": "paused",
      "early interrupted": "interrupted",
      "early disabled": "disabled",
      "early sleep": "paused",
      "early denied": "denied",
      relaunch: "attempt",
    };
    expect(reports[0]).toContain(marker[scenario] ?? scenario);
    if (scenario === "before hide")
      expect(reports[0].slice(0, 7)).toEqual([
        "pause_before_hide",
        "hidden",
        "active",
        "armed",
        "attempt",
        "playing",
        "resolved",
      ]);
    if (scenario !== "relaunch")
      expect(reports[0].at(-1)).toBe("returned_paused");
  });
}

test.describe("fullscreen touch", () => {
  test.use({ hasTouch: true, isMobile: true });
  for (const nativeClick of [true, false])
    test(
      "Fill, pause, reset and play respond exactly once " +
        (nativeClick ? "with browser taps" : "without compatibility clicks"),
      async ({ page }) => {
        async function tap(button: import("@playwright/test").Locator) {
          if (nativeClick) return button.tap();
          await button.tap({ trial: true });
          await button.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const point = {
              clientX: r.left + r.width / 2,
              clientY: r.top + r.height / 2,
            };
            for (const type of ["touchstart", "touchend"]) {
              const event = new Event(type, {
                bubbles: true,
                cancelable: true,
              });
              Object.assign(event, {
                touches: type === "touchstart" ? [point] : [],
                changedTouches: [point],
              });
              el.dispatchEvent(event);
            }
          });
        }
        const { tick } = await fixture(page, "Off");
        await tick(34);
        const video = page.locator(".watch video");
        await video.evaluate((v: HTMLVideoElement) => {
          let paused = false;
          Object.defineProperty(v, "paused", { get: () => paused });
          v.pause = () => {
            paused = true;
            v.dispatchEvent(new Event("pause"));
          };
          v.play = async () => {
            paused = false;
            v.dispatchEvent(new Event("playing"));
          };
        });
        await page.setViewportSize({ width: 844, height: 390 });
        const fill = page.getByRole("button", { name: "Zoom to fill" }),
          reset = page.getByRole("button", { name: "Reset video zoom" });
        const toggle = page.locator(".transport button").nth(1);
        const settings = page.getByLabel("Playback settings");
        await expect(fill).toHaveCount(0);
        await tap(settings);
        await fill.tap();
        await expect(reset).toHaveCount(0);
        await expect(video).toHaveCSS("transform", /matrix/);
        await tap(toggle);
        await expect(toggle).toHaveAttribute("aria-label", "Play");
        await tap(settings);
        await reset.tap();
        await expect(fill).toHaveCount(0);
        await expect(video).toHaveCSS("transform", "none");
        await tap(toggle);
        await expect(toggle).toHaveAttribute("aria-label", "Pause");
        await expect(video).toHaveJSProperty("currentTime", 34);
      },
    );
});

test.describe("clipboard links", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const paste = "Paste YouTube link";
  async function setup(page: Page, text: string | null) {
    await page.addInitScript((text) => {
      Reflect.set(window, "reads", 0);
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          readText: async () => {
            Reflect.set(window, "reads", Reflect.get(window, "reads") + 1);
            if (text === null) throw new DOMException("", "NotAllowedError");
            return text;
          },
        },
      });
    }, text);
    await fixture(page, "Off", false, "", false);
    const button = page.getByRole("button", { name: paste });
    await expect(button).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "reads"))).toBe(0);
    expect(
      await button.evaluate((b) =>
        b.nextElementSibling?.getAttribute("aria-label"),
      ),
    ).toBe("Search");
    await button.tap();
    const sheet = page.getByRole("dialog", { name: paste });
    await expect(sheet).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "reads"))).toBe(1);
    return sheet;
  }
  test("release 165 · narrow German sheet and clean clipboard write", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(() => {
      localStorage.setItem("itube:language", "de");
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          readText: async () =>
            "youtu.be/abcdefghijk?t=42 youtu.be/abcdefghijk?t=85 youtube.com/shorts/otherclip12?si=private",
          writeText: async (text: string) =>
            Reflect.set(window, "output165", text),
        },
      });
    });
    await fixture(page, "Off", false, "", false);
    await page
      .locator("header button:has(.lucide-clipboard-paste)")
      .first()
      .tap();
    const d = page.getByRole("dialog");
    await d.getByText("Sortieren und teilen").click();
    await d.getByText("Bereinigte YouTube-Links kopieren").click();
    await expect(d.getByText("Links kopiert")).toBeVisible();
    expect(await page.evaluate(() => Reflect.get(window, "output165"))).toBe(
      "https://youtu.be/abcdefghijk?t=42\nhttps://www.youtube.com/shorts/otherclip12",
    );
    expect(await d.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  });
  test("release 165 · combine messages, choose a duplicate time and copy selected clean links", async ({
    page,
  }) => {
    const d = await setup(
      page,
      "private note youtu.be/abcdefghijk?t=42&si=private",
    );
    await expect(d).toContainText("Start at 0:42");
    await d.getByText("Organize and share").click();
    await d.getByText("Paste more links").click();
    const field = d.getByLabel("Additional links");
    await field.fill("nothing valid");
    await expect(d.getByRole("status")).toContainText("No additional");
    await field.fill(
      "youtube.com/watch?v=abcdefghijk&t=60&end=82 youtu.be/12345678901?t=9",
    );
    await expect(d.locator(".pasteEntry")).toHaveCount(2);
    await d.getByText("1:00 – 1:22", { exact: true }).click();
    await d.getByLabel("Move up", { exact: true }).last().click();
    await d.getByText("Copy clean YouTube links").click();
    await expect(d.getByLabel("Select links to copy")).toHaveValue(
      "https://youtu.be/12345678901?t=9\nhttps://youtu.be/abcdefghijk?t=60&end=82",
    );
    await d.getByLabel("Include in queue").first().uncheck();
    await expect(d.getByLabel("Select links to copy")).toHaveCount(0);
    await d.getByText("Copy clean YouTube links").click();
    await expect(d.getByLabel("Select links to copy")).toHaveValue(
      "https://youtu.be/abcdefghijk?t=60&end=82",
    );
    expect(
      await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
    ).not.toContain("private note");
    expect(await page.evaluate(() => Reflect.get(window, "reads"))).toBe(1);
  });
  test("release 165 · order and bulk selection keep the requested queue", async ({
    page,
  }) => {
    const d = await setup(
      page,
      "youtu.be/abcdefghijk youtube.com/shorts/otherclip12 youtu.be/12345678901",
    );
    await d.getByText("Organize and share").click();
    await d.getByText("Deselect all").click();
    await expect(d.locator("button.queueAll")).toBeDisabled();
    await d.getByText("Select all", { exact: true }).click();
    await expect(d.getByText("Queue all 3 videos")).toBeEnabled();
    await d.getByText("Exclude Shorts").click();
    await d.getByLabel("Move up", { exact: true }).last().click();
    await d.getByLabel("Move down", { exact: true }).first().click();
    await d.getByText("Queue selected 2 videos").click();
    await page.getByLabel("Queue", { exact: true }).click();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "Lake",
      "Ocean sunset",
    ]);
  });
  test("release 165 · queue next preserves waiting videos", async ({
    page,
  }) => {
    const d = await setup(page, "youtu.be/abcdefghijk");
    await d.getByText("Add to queue").tap();
    await page.evaluate(
      () =>
        (navigator.clipboard.readText = async () =>
          "youtu.be/12345678901?t=17"),
    );
    await page.getByRole("button", { name: paste }).tap();
    await d.getByText("Organize and share").tap();
    await d.getByText("Queue next · 1").tap();
    await page.getByLabel("Queue", { exact: true }).tap();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "Lake",
      "Ocean sunset",
    ]);
  });
  test("release 165 · manual iTube copy preserves explicit zero", async ({
    page,
  }) => {
    const d = await setup(page, "youtu.be/abcdefghijk?t=0&si=secret");
    await d.getByText("Timing and sharing").click();
    await d.getByText("Copy iTube link").click();
    await expect(d.getByLabel("Select links to copy")).toHaveValue(
      new URL(page.url()).origin +
        "/#share=" +
        encodeURIComponent("https://youtu.be/abcdefghijk?t=0"),
    );
  });
  test("release 145 · search honors embed bounds without storing the URL", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.getByLabel("Search", { exact: true }).click();
    await page
      .getByLabel("Search YouTube")
      .fill(
        "https://www.youtube-nocookie.com/embed/abcdefghijk?start=1:12&end=81&si=private-token",
      );
    await expect(page.locator(".searchStart")).toHaveText(
      "Start at 1:12 – 1:21",
    );
    await page.getByText("Open video in iTube").click();
    const v = page.locator(".watch video");
    await expect(v).toHaveAttribute("data-stream", /googlevideo/);
    await v.dispatchEvent("loadedmetadata");
    await expect(v).toHaveJSProperty("currentTime", 72);
    expect(
      await page.evaluate(() => JSON.stringify(localStorage)),
    ).not.toContain("private-token");
  });
  test("release 145 · search reviews a message locally and queues only selected videos", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url() + (r.postData() || "")));
    await page.getByLabel("Search", { exact: true }).click();
    const field = page.getByLabel("Search YouTube");
    await field.fill(
      "private-note https://youtu.be/otherclip12 https://youtu.be/abcdefghijk?t=42&si=secret-tag",
    );
    await page.getByRole("button", { name: "Review links" }).click();
    await expect(field).toHaveValue("");
    await page.getByLabel("Include in queue").first().uncheck();
    await page.getByText(/Queue selected 1/).click();
    await page.getByRole("button", { name: "Home", exact: true }).click();
    await page.getByLabel("Queue", { exact: true }).click();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "Ocean sunset",
    ]);
    expect(requests.join(" ")).not.toMatch(
      /private-note|secret-tag|suggestqueries/,
    );
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(
      /private-note|secret-tag/,
    );
  });
  test("release 145 · cached section survives editing, copying and playback", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const sheet = await setup(
      page,
      "https://youtu.be/abcdefghijk?t=1m&end=90&si=example",
    );
    await expect(sheet).toContainText("Start at 1:00 – 1:30");
    await page.evaluate(() =>
      Object.assign(navigator.clipboard, {
        writeText: async (s: string) => Reflect.set(window, "copied", s),
      }),
    );
    await sheet.getByText("Timing and sharing").click();
    await sheet.getByLabel("Start time").fill("95");
    await sheet.getByText("Apply timing").click();
    await expect(sheet.getByRole("status")).toContainText("Enter valid times");
    await sheet.getByLabel("Start time").fill("75");
    await sheet.getByText("Apply timing").click();
    await sheet.getByText("Timing and sharing").click();
    await sheet.getByText("Copy iTube link").click();
    await expect(sheet.getByRole("status")).toHaveText("Link copied");
    expect(
      await page.evaluate(() =>
        decodeURIComponent(Reflect.get(window, "copied")),
      ),
    ).toBe(
      new URL(page.url()).origin +
        "/#share=https://youtu.be/abcdefghijk?t=75&end=90",
    );
    await sheet.getByText("Play now").click();
    const v = page.locator(".watch video");
    await expect(v).toHaveAttribute("data-stream", /googlevideo/);
    await v.dispatchEvent("loadedmetadata");
    await expect(v).toHaveJSProperty("currentTime", 75);
    await v.evaluate((e: HTMLVideoElement) => {
      e.pause = () => {
        e.dataset.stops = String(Number(e.dataset.stops || 0) + 1);
      };
      e.currentTime = 90;
      e.dispatchEvent(new Event("timeupdate"));
      e.dispatchEvent(new Event("timeupdate"));
    });
    await expect(v).toHaveAttribute("data-stops", "1");
  });
  test("release 145 · explicit zero overrides an existing resume point", async ({
    page,
  }) => {
    const sheet = await setup(page, "https://youtu.be/abcdefghijk?t=0");
    await expect(sheet).toContainText("Start at 0:00");
    await page.evaluate(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:pos:abcdefghijk",
        JSON.stringify({ time: 64, length: 200 }),
      ),
    );
    await sheet.getByText("Play now").click();
    const v = page.locator(".watch video");
    await expect(v).toHaveAttribute("data-stream", /googlevideo/);
    await v.dispatchEvent("loadedmetadata");
    await expect(v).toHaveJSProperty("currentTime", 0);
  });
  test("release 145 · a shared launch keeps the time when queued", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      () =>
        (location.hash =
          "share=" +
          encodeURIComponent("https://youtu.be/abcdefghijk?t=42&end=94")),
    );
    const sheet = page.getByRole("dialog", { name: "Shared video" });
    await expect(sheet).toContainText("Start at 0:42 – 1:34");
    await sheet.getByText("Add to queue").tap();
    await page.getByLabel("Queue", { exact: true }).tap();
    await page.getByText("Play next", { exact: true }).tap();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 42);
  });
  test("preview stays private and Play now honors a copied timestamp", async ({
    page,
  }) => {
    const requests: string[] = [];
    page.on("request", (r) => requests.push(r.url() + (r.postData() || "")));
    const sheet = await setup(
      page,
      "private-message (https://youtu.be/abcdefghijk?si=secret-tag&t=1m12s).",
    );
    await expect(sheet).toContainText("Start at 1:12");
    await expect(sheet).toContainText("Ocean sunset");
    await expect(page.locator(".watch video")).toHaveCount(0);
    if (process.env.PASTE_CAPTURE)
      await page.screenshot({ path: "/tmp/itube-paste.png" });
    await sheet.getByText("Play now").tap();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 72);
    expect(requests.join(" ")).not.toMatch(
      /private-message|secret-tag|suggestqueries/,
    );
    expect(
      await page.evaluate(() =>
        JSON.stringify([localStorage, sessionStorage, location.href]),
      ),
    ).not.toMatch(/private-message|secret-tag/);
  });
  test("multiple links keep order, resolve public titles and save a private queue", async ({
    page,
  }) => {
    const sheet = await setup(page, null);
    const writes: unknown[] = [];
    await page.route("**/relay", (r) => {
      const { url, body, headers } = r.request().postDataJSON();
      if (url.includes("playlist/create")) {
        writes.push(JSON.parse(body));
        return r.fulfill({ json: { playlistId: "PLcreated" } });
      }
      if (!url.includes("/next?") || JSON.parse(body).videoId !== "otherclip12")
        return r.fallback();
      expect(headers.authorization).toBeUndefined();
      const videoMetadataRenderer = {
        title: { simpleText: "River" },
        owner: { videoOwnerRenderer: { title: { simpleText: "Green" } } },
      };
      const results = {
        contents: [
          { itemSectionRenderer: { contents: [{ videoMetadataRenderer }] } },
        ],
      };
      return r.fulfill({
        json: {
          contents: { singleColumnWatchNextResults: { results: { results } } },
        },
      });
    });
    await page.evaluate(() => {
      for (const id of ["otherclip12", "abcdefghijk"])
        localStorage.setItem(
          "itube:profile:00000000-0000-4000-8000-000000000001:pos:" + id,
          JSON.stringify({ time: 20, length: 120 }),
        );
    });
    await sheet
      .getByLabel("YouTube link", { exact: true })
      .fill(
        "https://youtu.be/otherclip12?t=30 https://youtu.be/abcdefghijk https://youtu.be/otherclip12",
      );
    await expect(sheet).toContainText("Green");
    await sheet.getByText("Queue all 2 videos").tap();
    await page.getByLabel("Queue", { exact: true }).tap();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "River",
      "Ocean sunset",
    ]);
    await expect(page.locator(".queueTime")).toContainText("3:10");
    await expect(page.locator(".queueTime")).toContainText("Finish around");
    await page.evaluate(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:speedPresets",
        JSON.stringify({ regular: 2, short: 2, long: 2 }),
      ),
    );
    await page.getByLabel("Remove River", { exact: true }).tap();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "Ocean sunset",
    ]);
    await page.getByText("Undo removal").tap();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "River",
      "Ocean sunset",
    ]);
    await expect(page.locator(".queueTime")).toContainText("1:35");
    await expect(page.locator(".queueTime")).toContainText("2×");
    await page.getByText("Clear queue", { exact: true }).tap();
    await expect(page.locator(".queueItem")).toHaveCount(0);
    await page.getByText("Undo removal").tap();
    await expect(page.locator(".queueItem")).toHaveCount(2);
    await page.getByText("Save queue as playlist").tap();
    await page.getByLabel("Playlist name").fill("Road trip");
    expect(writes).toEqual([]);
    await page.getByText("Create playlist", { exact: true }).tap();
    await expect(page.locator(".queueTime")).toHaveCount(0);
    expect(writes).toEqual([
      expect.objectContaining({
        privacyStatus: "PRIVATE",
        videoIds: ["otherclip12", "abcdefghijk"],
        title: "Road trip",
      }),
    ]);
  });
  test("playlist links open only on tap and strip sharing parameters", async ({
    page,
  }) => {
    const sheet = await setup(
      page,
      "(https://www.youtube.com/playlist?list=PLdemo&si=unwanted).",
    );
    const browse = page.waitForRequest(
      (r) => r.url().endsWith("/relay") && !!r.postData()?.includes("VLPLdemo"),
    );
    await sheet.getByText("Open playlist", { exact: false }).tap();
    expect((await browse).postData()).not.toContain("unwanted");
    await expect(sheet).toHaveCount(0);
  });
  test("Shorts open vertically", async ({ page }) => {
    const sheet = await setup(
      page,
      "https://www.youtube.com/shorts/abcdefghijk",
    );
    await expect(sheet).toContainText("YouTube Short");
    await sheet.getByText("Play now").tap();
    await expect(page.locator(".reel video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
  });
  for (const path of [
    "watch?v=abcdefghijk&t=1m",
    "shorts/abcdefghijk?start=60",
  ])
    test(
      "queue keeps position and does not start playback " + path,
      async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 680 });
        const sheet = await setup(page, "https://m.youtube.com/" + path);
        await sheet.getByText("Add to queue").tap();
        await expect(sheet).toHaveCount(0);
        await expect(page.locator(".watch video")).toHaveCount(0);
        expect(
          await page
            .locator("header.top")
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        await page.getByRole("button", { name: paste }).tap();
        await sheet.getByText("Add to queue").tap();
        await page.getByLabel("Queue", { exact: true }).tap();
        await expect(page.locator(".queueItem")).toHaveCount(1);
        await page.getByText("Play next", { exact: true }).tap();
        const video = page.locator(".watch:not(.reel) video");
        await expect(video).toHaveAttribute("data-stream", /googlevideo/);
        await video.dispatchEvent("loadedmetadata");
        await expect(video).toHaveJSProperty("currentTime", 60);
      },
    );
  test("denied clipboard and unsupported text allow manual paste or cancel", async ({
    page,
  }) => {
    const sheet = await setup(page, null);
    await expect(sheet).toContainText("Clipboard unavailable");
    const field = sheet.getByLabel("YouTube link", { exact: true });
    await field.fill("https://youtube.com.example.org/watch?v=abcdefghijk");
    await expect(sheet).toContainText("No YouTube link found");
    await expect(sheet.getByText("Play now")).toHaveCount(0);
    await field.evaluate((el) => {
      const event = new Event("paste", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "clipboardData", {
        value: { getData: () => "https://youtube.com/live/abcdefghijk#t=9" },
      });
      el.dispatchEvent(event);
    });
    await expect(sheet).toContainText("Start at 0:09");
    await sheet.getByLabel("Close", { exact: true }).tap();
    await expect(page.locator(".watch video")).toHaveCount(0);
    await expect(page.getByLabel("Queue", { exact: true })).toHaveCount(0);
  });
});
test("repeated player sessions release media and transition layers", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:previews",
      "false",
    ),
  );
  await fixture(page, "Off", false, "", false);
  for (let i = 0; i < 8; i++) {
    await page.locator("main .card").first().dispatchEvent("click");
    await expect(page.locator(".watch video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
    await page.getByLabel("Minimize").dispatchEvent("click");
    await page.getByLabel("Close player").dispatchEvent("click");
    await expect(
      page.locator("video,audio,.backPreview,.pagingShort,.slidingBack"),
    ).toHaveCount(0);
  }
  await expect(page.locator("body > .movingPoster")).toHaveCount(0);
});

test.describe("personal tools", () => {
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
  const close = async (page: Page) =>
    page.getByLabel("Close", { exact: true }).click();
  async function library(page: Page) {
    await page.getByLabel("Minimize").click();
    await page.getByLabel("Close player").click();
    await button(page, "You").click();
  }
  test("muted channel, title filter and watched videos stay out of Home", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.getByLabel("Video options", { exact: true }).first().click();
    await page.getByText("Mute channel in feeds").click();
    await expect(page.getByText("Ocean sunset")).toHaveCount(0);
    await button(page, "Settings").click();
    await page.getByText("Feed and previews", { exact: true }).click();
    await page.getByText("Unmute Blue").click();
    await page.getByLabel("Filter title phrase").fill("sUNset");
    await button(page, "Add").click();
    await page.getByLabel("Hide watched videos").check();
    await close(page);
    await expect(page.getByText("Ocean sunset")).toHaveCount(0);
    await expect(page.getByText("Lake", { exact: true })).toBeVisible();
    await page.evaluate(
      (prefix) =>
        localStorage.setItem(
          prefix + "pos:12345678901",
          JSON.stringify({ time: 95, length: 100 }),
        ),
      prefix,
    );
    await page.reload();
    await expect(
      page.getByText("All loaded videos hidden by your feed filters."),
    ).toBeVisible();
  });
  test("timestamp note opens at the saved second", async ({ page }) => {
    const { tick } = await fixture(page, "Off");
    await tick(37);
    await button(page, "Playback settings").click();
    await page.getByText("Save moment", { exact: true }).click();
    await page.getByLabel("Moment note").fill("Private highlight");
    await page
      .getByRole("button", { name: "Save moment", exact: true })
      .click();
    await tick(85);
    await library(page);
    await button(page, "Moments").click();
    await page.getByText(/Private highlight/).click();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 37);
    expect(
      await page.evaluate(() =>
        JSON.stringify(
          Object.entries(localStorage).filter(([k]) =>
            k.startsWith("itube:profile:guest:"),
          ),
        ),
      ),
    ).not.toContain("Private highlight");
  });
  test("smart playlists select favorite and unwatched uploads", async ({
    page,
  }) => {
    await page.addInitScript((prefix) => {
      localStorage.setItem(
        prefix + "subscriptions",
        JSON.stringify({ Blue: { name: "Blue", favorite: true } }),
      );
      localStorage.setItem(
        prefix + "pos:abcdefghijk",
        JSON.stringify({ time: 40, length: 200 }),
      );
    }, prefix);
    await fixture(page, "Off", false, "", false);
    await button(page, "You").click();
    await button(page, "Smart playlists").click();
    const sheet = page.getByRole("dialog", { name: "Smart playlists" });
    await expect(sheet.locator(".smartEntry").first()).toContainText(
      "Ocean sunset",
    );
    await sheet.getByText("Favorites", { exact: true }).click();
    await expect(sheet.locator(".smartEntry")).toContainText("Ocean sunset");
    await sheet.getByText("Unwatched", { exact: true }).click();
    await expect(sheet.locator(".smartEntry")).toHaveCount(0);
    await sheet.getByText("Load more uploads").click();
    await expect(sheet.locator(".smartEntry")).toContainText("Lake");
    await sheet.getByText(/Play all/).click();
    await expect(page.locator(".watch video")).toHaveCount(1);
  });
  test("loaded replies, creator filter and comment seek", async ({ page }) => {
    await fixture(page, "Off");
    await page.locator(".excerpt").click();
    await button(page, "2 replies").click();
    await expect(page.getByText("First reply")).toBeVisible();
    await button(page, "Find comments").click();
    const box = page.getByLabel("Search loaded comments");
    await box.fill("second viewer");
    await expect(page.getByText("Second reply")).toBeVisible();
    await box.fill("");
    await button(page, "Creator replies").click();
    await expect(page.getByText("Second reply")).toBeVisible();
    await expect(page.getByText("First reply")).not.toBeVisible();
    await button(page, "Timestamps").click();
    await page.locator(".stampResult").first().click();
    await expect(page.locator(".watch video")).toHaveJSProperty(
      "currentTime",
      34,
    );
  });
  test("release 142 · tune and shift a recent section on a small phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const { tick } = await fixture(page, "Off", true);
    await tick(40);
    await button(page, "Playback settings").click();
    await page.getByText("Quick replay", { exact: true }).click();
    await button(page, "Last 10 seconds").click();
    const video = page.locator(".watch video");
    await expect(video).toHaveJSProperty("currentTime", 30);
    await page.getByText("Adjust section").click();
    for (const name of ["A +0.5 s", "B −0.5 s", "Move both +5 s"])
      await button(page, name).click();
    await expect(video).toHaveJSProperty("currentTime", 35.5);
    await button(page, "Preview end").click();
    await expect(video).toHaveJSProperty("currentTime", 42.5);
    await button(page, "Restart section").click();
    await expect(video).toHaveJSProperty("currentTime", 35.5);
    await expect(page.locator(".practiceSpan")).toHaveCount(1);
    await close(page);
    expect(await tick(44.6)).toBe(35.5);
  });
  test("release 142 · finish two passes and continue without an extra seek", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off", true);
    await tick(17);
    await button(page, "Playback settings").click();
    await page.getByText("Quick replay").click();
    await button(page, "Last 30 seconds").click();
    await page.getByText("Adjust section").click();
    await button(page, "A −0.5 s").click();
    await expect(
      page.getByText("Keep at least one second inside the video."),
    ).toBeVisible();
    await page
      .locator(".practice")
      .getByRole("button", { name: "2×", exact: true })
      .click();
    expect(await tick(17)).toBe(0);
    await expect(page.getByText("Pass 2", { exact: true })).toBeVisible();
    expect(await tick(17)).toBe(17);
    await expect(page.locator(".practiceSpan")).toHaveCount(0);
    expect(await tick(18)).toBe(18);
  });
  test("release 142 · whole video restarts on ended", async ({ page }) => {
    const { tick } = await fixture(page, "Off", true);
    await tick(17);
    await button(page, "Playback settings").click();
    await page.getByText("Quick replay").click();
    await button(page, "Repeat video").click();
    await close(page);
    await tick(199);
    const video = page.locator(".watch video");
    await video.dispatchEvent("ended");
    await expect(video).toHaveJSProperty("currentTime", 0);
  });
  test("release 142 · auto skip cannot jump over B and returns after stopping", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Auto");
    await tick(5);
    const gear = button(page, "Playback settings");
    await gear.click();
    await button(page, "Set start A").click();
    await page
      .locator(".watch video")
      .evaluate((v: HTMLVideoElement) => (v.currentTime = 16));
    await button(page, "Set end B").click();
    await close(page);
    expect(await tick(11)).toBe(11);
    await gear.click();
    await button(page, "Stop loop").click();
    await close(page);
    expect(await tick(12)).toBe(24);
  });
  test("A–B and chapter loops, remaining time and turning repeat off", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off", true);
    await tick(31);
    const gear = button(page, "Playback settings");
    await gear.click();
    await button(page, "Set start A").click();
    await close(page);
    await tick(40);
    await gear.click();
    await button(page, "Set end B").click();
    await close(page);
    expect(await tick(41)).toBe(31);
    await gear.click();
    await button(page, "Repeat chapter").click();
    await close(page);
    expect(await tick(76)).toBe(0);
    await gear.click();
    await button(page, "Stop loop").click();
    await close(page);
    expect(await tick(80)).toBe(80);
    await page.locator(".watch video").evaluate((el: HTMLVideoElement) => {
      el.playbackRate = 2;
      el.dispatchEvent(new Event("ratechange"));
    });
    const time = page.getByLabel("Toggle remaining time");
    await time.dispatchEvent("click");
    await expect(time).toContainText("−1:00 · 2×");
  });
  test("watch statistics count actual skips, respect opt out and clear", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Auto");
    for (let i = 1; i <= 9; i++) await tick(i);
    expect(await tick(11)).toBe(24);
    await library(page);
    await button(page, "Viewing statistics").click();
    await expect(page.locator(".timeTotals")).toContainText("0:13");
    await expect(page.locator(".timeTotals")).toContainText("0:11");
    await page.getByLabel("Track viewing on this device").uncheck();
    page.once("dialog", (d) => d.accept());
    await button(page, "Clear viewing statistics").click();
    expect(
      await page.evaluate(
        (prefix) => [
          localStorage.getItem(prefix + "measureViewing"),
          localStorage.getItem(prefix + "viewing"),
        ],
        prefix,
      ),
    ).toEqual(["false", "[]"]);
  });
  test("battery saver suppresses speculative lookups and ambient canvas", async ({
    page,
  }) => {
    const ids = lookups(page);
    await page.addInitScript(
      (prefix) => localStorage.setItem(prefix + "economy", "true"),
      prefix,
    );
    await fixture(page, "Off", false, "", false);
    await page.waitForTimeout(1100);
    expect(ids).toEqual([]);
    await page.getByText("Ocean sunset").click();
    await expect(page.locator(".watch video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
    await expect(page.locator(".ambient canvas")).toHaveCount(0);
    expect(ids).toHaveLength(1);
  });
});
test("personal tools · feed timestamps open the player without posting", async ({
  page,
}) => {
  const { stats } = await fixture(page, "Off", false, "", false);
  await page.getByLabel("Open comments").first().click();
  await page.getByLabel("Find comments").click();
  await page.getByRole("button", { name: "Timestamps" }).click();
  await page.locator(".stampResult").first().click();
  const video = page.locator(".watch video");
  await expect(video).toHaveAttribute("data-stream", /googlevideo/);
  await video.dispatchEvent("loadedmetadata");
  await expect(video).toHaveJSProperty("currentTime", 34);
  expect(stats.posts).toBe(0);
});
test("personal tools · undo removes saved sponsor time and disabling tracking prevents new rows", async ({
  page,
}) => {
  const { tick } = await fixture(page, "Auto");
  await tick(12);
  const key = "itube:profile:00000000-0000-4000-8000-000000000001:viewing";
  await page.getByText("Undo", { exact: true }).click();
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)!)[0].saved,
      key,
    ),
  ).toBe(0);
  await page.evaluate((k) => {
    localStorage.removeItem(k);
    localStorage.setItem(k.replace(":viewing", ":measureViewing"), "false");
  }, key);
  await tick(13);
  await page.getByLabel("Minimize").click();
  await page.getByLabel("Close player").click();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
});

test.describe("release 128", () => {
  const p = "itube:profile:00000000-0000-4000-8000-000000000001:";
  const v = {
    id: "abcdefghijk",
    title: "Ocean sunset",
    channel: "",
    by: "Blue",
    duration: "10:00",
    progress: 0,
    stats: "",
  };
  const button = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
  async function privacy(page: Page) {
    await button(page, "Settings").click();
    await page.getByText("Privacy and storage", { exact: true }).click();
    await expect(button(page, "Export backup")).toBeVisible();
  }
  for (const mode of ["export", "add", "stale", "invalid", "replace"]) {
    test("release 178 · list transfer " + mode, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await fixture(page, "Off", false, "", false);
      const clips = ["Weekend", "Ocean", "Morning"].map((name, i) => ({
        id: String(i + 1) + "0000000-0000-4000-8000-000000000001",
        name,
        items: [
          { ...v, short: true, avatar: "omit", title: name + " clip" },
          { ...v, id: "12345678901", short: true, title: "Finale" },
        ],
      }));
      await page.evaluate(
        ({ p, clips }) => {
          localStorage.setItem(p + "clipLists", JSON.stringify(clips));
          localStorage.setItem(p + "saved", JSON.stringify([]));
          localStorage.setItem(
            "itube:profile:guest:clipLists",
            JSON.stringify([{ ...clips[0], name: "Guest only" }]),
          );
        },
        { p, clips: mode === "export" ? clips : clips.slice(0, 1) },
      );
      await privacy(page);
      if (mode === "export") {
        await page.getByText("Choose file contents").click();
        await button(page, "Lists only").click();
        await page
          .locator(".backupRows")
          .getByLabel("Weekend", { exact: true })
          .uncheck();
        const dl = page.waitForEvent("download");
        await button(page, "Export backup").click();
        let raw = "";
        for await (const chunk of await (await dl).createReadStream())
          raw += chunk;
        expect(raw).not.toMatch(/Guest only|Weekend|omit|saved"/);
        const data = JSON.parse(raw).data;
        expect(data.clipLists.map((l: any) => l.name)).toEqual([
          "Ocean",
          "Morning",
        ]);
        expect(data.clipLists[0].items.map((v: any) => v.title)).toEqual([
          "Ocean clip",
          "Finale",
        ]);
        return;
      }
      if (mode === "invalid") clips[1].items[0].short = false;
      await page
        .getByLabel("Restore backup")
        .setInputFiles({
          name: "lists.json",
          mimeType: "application/json",
          buffer: Buffer.from(
            JSON.stringify({ format: "iTube-1", data: { clipLists: clips } }),
          ),
        });
      if (mode === "invalid") {
        await expect(page.getByRole("alert")).toContainText("No changes");
        return;
      }
      const form = page.locator(".restoreGroups");
      await form.locator("summary").click();
      await expect(form.getByText(/Already present/)).toHaveCount(1);
      await expect(form.locator("li").first()).toHaveText("Weekend clip");
      expect(
        await form.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      if (mode === "stale") {
        await page.evaluate((p) => localStorage.removeItem(p + "clipLists"), p);
        await button(page, "Replace and reload").click();
        await expect(page.getByRole("alert")).toContainText("Lists changed");
        return;
      }
      if (mode === "add") {
        await form.getByLabel("Morning", { exact: true }).uncheck();
        await expect(button(page, "Replace and reload")).toBeDisabled();
      }
      await Promise.all([
        page.waitForEvent("load"),
        button(
          page,
          mode === "add" ? "Add missing lists and reload" : "Replace and reload",
        ).click(),
      ]);
      const rows = await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "clipLists")!),
        p,
      );
      expect(rows.map((l: any) => l.name)).toEqual(
        mode === "add" ? ["Weekend", "Ocean"] : ["Weekend", "Ocean", "Morning"],
      );
      if (mode === "add") expect(rows[0].items[0].avatar).toBe("omit");
    });
  }
  for (const mode of [
    "export",
    "share",
    "fallback",
    "merge",
    "select",
    "invalid",
    "quota",
  ]) {
    test("release 169 · " + mode, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await fixture(page, "Off", false, "", false);
      const list = {
        id: "10000000-0000-4000-8000-000000000001",
        name: "Weekend",
        items: [{ ...v, queueStart: 0, sectionEnd: 90, avatar: "omit-me" }],
      };
      const mix = { id: "RDabcdefghijk", title: "Road", cover: v.id, seed: v.id };
      await page.evaluate(
        ({ p, list, mix, mode }) => {
          localStorage.setItem(p + "savedQueues", JSON.stringify([list]));
          localStorage.setItem(p + "savedMixes", JSON.stringify([mix]));
          localStorage.setItem(p + "saved", JSON.stringify([]));
          localStorage.setItem(
            "itube:profile:guest:savedMixes",
            JSON.stringify([{ ...mix, title: "Guest only" }]),
          );
          Object.defineProperty(navigator, "canShare", {
            value: () => mode !== "fallback",
          });
          Object.defineProperty(navigator, "share", {
            value: async ({ files }: { files: File[] }) =>
              (document.body.dataset.shared = await files[0].text()),
          });
        },
        { p, list, mix, mode },
      );
      await privacy(page);
      const imports = {
        savedQueues: [
          { ...list, name: "Imported" },
          {
            ...list,
            id: "20000000-0000-4000-8000-000000000002",
            name: " weekend ",
          },
          {
            ...list,
            id: "30000000-0000-4000-8000-000000000003",
            name: "Evening",
          },
        ],
        savedMixes: [
          { ...mix, title: "Changed" },
          { ...mix, id: "RDnew", title: "Sun" },
        ],
        saved: [v],
      };
      if (mode === "export" || mode === "share" || mode === "fallback") {
        await page.getByText("Choose file contents").click();
        await page.getByLabel("Other profile data").uncheck();
        if (mode === "export") {
          const dl = page.waitForEvent("download");
          await button(page, "Export backup").click();
          let raw = "";
          for await (const chunk of await (await dl).createReadStream())
            raw += chunk;
          expect(raw).not.toMatch(/omit-me|Guest only|dummy/);
          const { data } = JSON.parse(raw);
          expect(Object.keys(data).sort()).toEqual(["savedMixes", "savedQueues"]);
          expect(data.savedQueues[0].items[0]).toMatchObject({
            queueStart: 0,
            sectionEnd: 90,
          });
          expect(data.savedMixes).toEqual([mix]);
          return;
        }
        await page.getByLabel("Saved Mixes", { exact: true }).uncheck();
        await button(page, "Share unencrypted backup").click();
        if (mode === "fallback") {
          await expect(page.getByRole("alert")).toContainText(
            "Use Export backup",
          );
          return;
        }
        await expect(page.locator("body")).toHaveAttribute(
          "data-shared",
          /Weekend/,
        );
        expect(
          await page.locator("body").getAttribute("data-shared"),
        ).not.toContain("savedMixes");
        return;
      }
      if (mode === "invalid") imports.savedQueues[0].items[0].queueStart = -1;
      await page
        .getByLabel("Restore backup")
        .setInputFiles({
          name: "test.json",
          mimeType: "application/json",
          buffer: Buffer.from(
            JSON.stringify({ format: "iTube-1", data: imports }),
          ),
        });
      if (mode === "invalid") {
        await expect(page.getByRole("alert")).toContainText("No changes");
        await expect(button(page, "Replace and reload")).toHaveCount(0);
        return;
      }
      const form = page.locator(".restoreGroups");
      await form.locator("summary").click();
      await expect(form).toContainText("Evening");
      expect(
        await form.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      if (mode === "select") {
        await form.getByLabel("Other profile data").uncheck();
        await form.getByLabel("Saved queues").uncheck();
      }
      if (mode === "quota") {
        await page.evaluate(() => {
          const orig = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) {
            if (k.endsWith(":savedMixes")) throw new Error();
            orig.call(this, k, v);
          };
        });
        await button(page, "Replace and reload").click();
        await expect(page.getByRole("alert")).toContainText("Restore failed");
      } else
        await Promise.all([
          page.waitForEvent("load"),
          button(
            page,
            mode === "merge"
              ? "Add missing lists and reload"
              : "Replace and reload",
          ).click(),
        ]);
      const state = await page.evaluate(
        (p) =>
          ["savedQueues", "savedMixes", "saved"].map((k) =>
            JSON.parse(localStorage.getItem(p + k)!),
          ),
        p,
      );
      expect(state[0].map((r: any) => r.name)).toEqual(
        mode === "merge" ? ["Weekend", "Evening"] : ["Weekend"],
      );
      expect(state[1].map((r: any) => r.title)).toEqual(
        mode === "select"
          ? ["Changed", "Sun"]
          : mode === "merge"
            ? ["Road", "Sun"]
            : ["Road"],
      );
      expect(state[2]).toEqual([]);
    });
  }
  test("backup exports only the active library and restores after confirmation", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      ({ p, v }) => {
        localStorage.setItem(
          p + "saved",
          JSON.stringify([{ ...v, avatar: "private", tracking: "token" }]),
        );
        localStorage.setItem(
          p + "moments",
          JSON.stringify([{ video: v, time: 9, note: "keep this" }]),
        );
        localStorage.setItem(p + "reportErrors", "true");
        localStorage.setItem("itube:profile:guest:moments", '["unrelated"]');
      },
      { p, v },
    );
    await privacy(page);
    const dl = page.waitForEvent("download");
    await button(page, "Export backup").click();
    const stream = await (await dl).createReadStream();
    let raw = "";
    for await (const chunk of stream) raw += chunk;
    expect(raw).not.toMatch(
      /dummy|token|unrelated|reportErrors|private|00000000/,
    );
    expect(JSON.parse(raw).data.saved).toEqual([v]);
    await page.evaluate((p) => localStorage.removeItem(p + "moments"), p);
    const upload = (s: string) =>
      page.getByLabel("Restore backup").setInputFiles({
        name: "backup.json",
        mimeType: "application/json",
        buffer: Buffer.from(s),
      });
    await upload('{"format":"iTube-1","data":{"reportErrors":true}}');
    await expect(page.getByRole("alert")).toContainText("No changes");
    await upload(raw);
    await expect(button(page, "Replace and reload")).toBeVisible();
    expect(
      await page.evaluate((p) => localStorage.getItem(p + "moments"), p),
    ).toBeNull();
    await Promise.all([
      page.waitForEvent("load"),
      button(page, "Replace and reload").click(),
    ]);
    expect(
      await page.evaluate((p) => localStorage.getItem(p + "moments"), p),
    ).toContain("keep this");
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:moments"),
      ),
    ).toContain("unrelated");
  });
  test("library scopes local notes without sending queries to YouTube", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      ({ p, v }) => {
        localStorage.setItem(
          p + "moments",
          JSON.stringify([{ video: v, time: 33, note: "private marker" }]),
        );
        localStorage.setItem(p + "saved", JSON.stringify([v]));
      },
      { p, v },
    );
    const queries: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("relay")) queries.push(r.postData() || "");
    });
    await button(page, "Search").click();
    await button(page, "Search library").click();
    const sheet = page.getByRole("dialog", { name: "Search library" });
    await sheet.getByRole("searchbox").fill("marker blue");
    await expect(
      sheet.getByText("private marker", { exact: false }).first(),
    ).toBeVisible();
    await button(page, "Saved").click();
    await expect(sheet).toContainText("No matches");
    await button(page, "Moments").click();
    await sheet.locator(".smartEntry").click();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveAttribute("data-time", "33");
    expect(queries.join("")).not.toContain("marker");
  });
  test("optional shelves share the subscription query and respect mutes", async ({
    page,
  }) => {
    const { stats } = await fixture(page, "Off", false, "", false);
    await page.evaluate(
      (p) =>
        localStorage.setItem(
          p + "subscriptions",
          JSON.stringify({ Blue: { name: "Blue", favorite: true } }),
        ),
      p,
    );
    const before = stats.feed;
    await button(page, "Settings").click();
    await page.getByText("Feed and previews", { exact: true }).click();
    for (const name of ["Favorite channels", "Recent uploads", "Watch later"])
      await page.getByRole("switch", { name, exact: true }).check();
    await button(page, "Close").click();
    for (const name of ["Favorite channels", "Recent uploads", "Watch later"])
      await expect(page.getByRole("region", { name })).toContainText(
        "Ocean sunset",
      );
    expect(stats.feed - before).toBe(2);
    await page.getByLabel("Video options", { exact: true }).first().click();
    await page.getByText("Mute channel in feeds").click();
    await expect(
      page.getByRole("region", { name: "Favorite channels" }),
    ).toHaveCount(0);
  });
  test("speed presets track content length without overriding manual playback", async ({
    page,
  }) => {
    await fixture(page, "Off");
    await button(page, "Playback settings").click();
    await page.getByText("Automatic speeds").click();
    await page.getByLabel("Videos under 30 min").selectOption("1.25");
    await page.getByLabel("Videos 30 min or longer").selectOption("1.5");
    const el = page.locator(".watch video");
    await expect(el).toHaveJSProperty("playbackRate", 1.25);
    await el.evaluate((v) => {
      Object.defineProperty(v, "duration", { value: 2000 });
      v.dispatchEvent(new Event("durationchange"));
    });
    await expect(el).toHaveJSProperty("playbackRate", 1.5);
    await page.locator(".rateQuick").getByRole("button",{name:"2×",exact:true}).click();
    await page.getByLabel("Videos 30 min or longer").selectOption("1");
    await expect(el).toHaveJSProperty("playbackRate", 2);
  });
  test("played Shorts yield to fresh entries without changing the initial back boundary", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      (p) =>
        localStorage.setItem(
          p + "recentShorts",
          JSON.stringify(["abcdefghijk"]),
        ),
      p,
    );
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("reel_watch_sequence")
        ? r.fulfill({
            json: {
              entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
                command: { reelWatchEndpoint: { videoId } },
              })),
            },
          })
        : r.fallback(),
    );
    await button(page, "Watch Shorts").click();
    await expect(page.locator(".watch video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
    await expect
      .poll(() =>
        page.evaluate(
          (p) => JSON.parse(localStorage.getItem(p + "recentShorts")!)[0],
          p,
        ),
      )
      .toBe("12345678901");
  });
});
test("release 128 · WebKit probe warms once and never during Battery saver", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "vendor", {
      value: "Apple Computer, Inc.",
    });
    const m = HTMLMediaElement.prototype;
    let calls = 0;
    Object.defineProperty(window, "formatChecks", { get: () => calls });
    Object.defineProperty(m, "canPlayType", {
      configurable: true,
      get: () => (t: string) => {
        if (t === "application/vnd.apple.mpegurl") calls++;
        return "probably";
      },
      set: () => {},
    });
  });
  await page.evaluate(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:economy",
      "true",
    ),
  );
  await page.reload();
  await expect(page.locator("article")).toHaveCount(2);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as any).formatChecks)).toBe(0);
  await page.evaluate(() =>
    localStorage.removeItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:economy",
    ),
  );
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => (window as any).formatChecks))
    .toBe(1);
  await page.getByText("Ocean sunset").click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  expect(await page.evaluate(() => (window as any).formatChecks)).toBe(1);
});
test("release 128 · silence needs an audible signal, restores normal rate and releases analysis", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "vendor", { value: "Google Inc." });
    const w = window as any;
    w.peak = 0;
    w.stopped = false;
    const v = document.querySelector(".watch video")!;
    Object.defineProperty(v, "readyState", { value: 4 });
    const track = {
      stop: () => {
        w.stopped = true;
      },
      readyState: "live",
    };
    Object.defineProperty(HTMLMediaElement.prototype, "captureStream", {
      value: () => ({
        getAudioTracks: () => [track],
        getTracks: () => [track],
      }),
    });
    w.MediaStream = class {};
    w.AudioContext = class {
      state = "running";
      createAnalyser() {
        return { getFloatTimeDomainData: (x: Float32Array) => x.fill(w.peak) };
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      async resume() {}
      async close() {}
    };
  });
  await page.getByLabel("Playback settings").click();
  const toggle = page.getByRole("switch", { name: "Skip silence" });
  await toggle.check();
  const v = page.locator(".watch video");
  await page.waitForTimeout(500);
  await expect(v).toHaveJSProperty("playbackRate", 1);
  await page.evaluate(() => ((window as any).peak = 0.5));
  await page.waitForTimeout(160);
  await page.evaluate(() => ((window as any).peak = 0));
  await expect(v).toHaveJSProperty("playbackRate", 3);
  await page.evaluate(() => ((window as any).peak = 0.3));
  await expect(v).toHaveJSProperty("playbackRate", 1);
  await toggle.uncheck();
  expect(await page.evaluate(() => (window as any).stopped)).toBeTruthy();
});

test.describe("comment rating confirmation", () => {
  for (const mode of [
    "success",
    "ambiguous",
    "lost",
    "rejected",
    "already",
    "unknown",
    "lookup",
  ]) {
    test(
      mode + " · use TV detail for the exact target without replaying writes",
      async ({ page }) => {
        await fixture(page, "Off");
        const writes: string[][] = [];
        let reads = 0,
          liked = false;
        const reports: any[] = [];
        await page.evaluate(() =>
          localStorage.setItem("itube:reportErrors", "true"),
        );
        await page.route("**/diagnostics", (r) => {
          reports.push(r.request().postDataJSON());
          return r.fulfill({ status: 204 });
        });
        const row = (commentId: string, detail = false) => ({
          commentRenderer: {
            commentId,
            authorText: { simpleText: "Creator" },
            contentText: { simpleText: "Comment text" },
            voteCount: { simpleText: "4" },
            voteStatus: liked ? "LIKE" : "INDIFFERENT",
            detailViewEndpoint: {
              reloadContinuationData: { continuation: "target-detail" },
            },
            ...(detail
              ? {
                  actionButtons: {
                    commentActionButtonsRenderer: {
                      likeButton: {
                        toggleButtonRenderer: {
                          defaultServiceEndpoint: {
                            performCommentActionEndpoint: {
                              action: "like-" + commentId,
                            },
                          },
                          toggledServiceEndpoint: {
                            performCommentActionEndpoint: {
                              action: "undo-" + commentId,
                            },
                          },
                        },
                      },
                    },
                  },
                }
              : {}),
          },
        });
        await page.route("**/relay", (r) => {
          const request = r.request().postDataJSON();
          const data = JSON.parse(request.body || "{}");
          const next = request.url.includes("/next") && data.continuation;
          if (!next && !request.url.includes("/comment/perform_comment_action"))
            return r.fallback();
          expect(request.headers.authorization).toBe("Bearer test");
          expect(request.headers["x-youtube-client-name"]).toBe("7");
          expect(data.context.client.clientName).toBe("TVHTML5");
          if (next) {
            const detail = next === "target-detail";
            if (detail) {
              reads++;
              if (mode === "lookup") return r.fulfill({ status: 503 });
              if (mode === "already") liked = true;
            }
            return r.fulfill({
              json: {
                continuationContents: {
                  itemSectionContinuation: {
                    contents: detail
                      ? [row("other", true), row("target", true)]
                      : [row("target")],
                  },
                },
              },
            });
          }
          writes.push(data.actions);
          if (mode === "rejected")
            return r.fulfill({
              json: {
                actionResults: [{ status: "STATUS_FAILED" }],
                actions: [{}],
              },
            });
          if (mode === "unknown")
            return r.fulfill({ json: { actions: [{ addToToastAction: {} }] } });
          liked = !liked;
          if (mode === "lost") return r.abort();
          return r.fulfill({
            json:
              mode === "ambiguous"
                ? { responseContext: {} }
                : { actionResults: [{ status: "STATUS_SUCCEEDED" }] },
          });
        });
        await page.locator(".commentCard .preview").click();
        const comment = page.locator(".comment").first();
        const like = comment.getByLabel("Like comment", { exact: true });
        await like.click();
        if (mode === "rejected" || mode === "unknown" || mode === "lookup") {
          const code = {
            rejected: "comment_rejected",
            unknown: "comment_unconfirmed",
            lookup: "comment_lookup",
          }[mode];
          await expect(comment.getByRole("alert")).toBeVisible();
          await expect(like).toHaveAttribute("aria-pressed", "false");
          await expect.poll(() => reports.map((x) => x.code)).toContain(code);
          expect(JSON.stringify(reports)).not.toMatch(
            /target|Creator|Comment text|Bearer/,
          );
          expect(writes.length).toBe(mode === "lookup" ? 0 : 1);
          return;
        }
        await expect(like).toHaveAttribute("aria-pressed", "true");
        await expect(like).toBeEnabled();
        await expect(like).toContainText("5");
        if (mode === "already") {
          expect(writes).toEqual([]);
          return;
        }
        expect(writes).toEqual([["like-target"]]);
        await like.click();
        await expect(like).toHaveAttribute("aria-pressed", "false");
        await expect(like).toBeEnabled();
        expect(writes).toEqual([["like-target"], ["undo-target"]]);
        expect(reads).toBe(mode === "success" ? 2 : 4);
      },
    );
  }
});

test("1.29 · follow transcript, pause on manual scroll and save a private excerpt", async ({
  page,
}) => {
  await fixture(page, "Off");
  const media = page.locator(".watch video");
  await media.evaluate((v: HTMLVideoElement) => {
    const track = v.addTextTrack("captions", "English", "en");
    track.mode = "showing";
    for (let i = 0; i < 80; i++)
      track.addCue(new VTTCue(i, i + 1, "Example sentence " + i));
    v.dispatchEvent(new Event("loadedmetadata"));
  });
  await page.getByLabel("Playback settings").click();
  await page.getByText("Caption preferences").click();
  await page.getByLabel("Caption position").selectOption("top");
  await page.getByText("Show transcript", { exact: true }).click();
  const list = page.locator(".cueList");
  await expect(list.locator("button")).toHaveCount(80);
  const seek = (at: number) =>
    media.evaluate((v: HTMLVideoElement, at) => {
      v.currentTime = at;
      v.dispatchEvent(new Event("timeupdate"));
    }, at);
  await seek(58);
  await expect(list.locator("[aria-current]")).toBeInViewport();
  await list.dispatchEvent("wheel");
  await seek(4);
  await expect(list.locator("[aria-current]")).not.toBeInViewport();
  await page.getByText("Follow playback").click();
  await expect(list.locator("[aria-current]")).toBeInViewport();
  await page.getByText("Save current line").click();
  await expect(page.getByLabel("Moment note")).toHaveValue(
    "Example sentence 4",
  );
  await seek(8);
  await page.getByText("Save moment", { exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(
            localStorage.getItem(
              "itube:profile:00000000-0000-4000-8000-000000000001:moments",
            ) || "[]",
          )[0],
      ),
    )
    .toMatchObject({ time: 4, note: "Example sentence 4" });
});

test.describe("release 130", () => {
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  test("repeated Shorts sessions release the video and gesture layers", async ({
    page,
  }) => {
    await page.addInitScript(
      (p) => localStorage.setItem(p + "previews", "false"),
      prefix,
    );
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (route) =>
      route.request().postDataJSON().url.includes("/reel_watch_sequence")
        ? route.fulfill({
            json: {
              entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
                command: { reelWatchEndpoint: { videoId } },
              })),
            },
          })
        : route.fallback(),
    );
    for (let i = 0; i < 5; i++) {
      await page.getByLabel("Watch Shorts").click();
      await expect(page.locator(".reel video")).toHaveAttribute(
        "data-stream",
        /googlevideo/,
      );
      await page.getByLabel("Back to feed").click();
      await expect(
        page.locator("video,audio,.swipePreview,.pagingShort,.slidingBack"),
      ).toHaveCount(0);
    }
  });
  test("channel audio preference applies on entry and video can take over", async ({
    page,
  }) => {
    const channel = "UCabcdefghijklmnopqrstuv";
    await page.addInitScript(
      ([p, channel]) =>
        localStorage.setItem(p + "listenChannels", JSON.stringify([channel])),
      [prefix, channel],
    );
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/browse")
        ? r.fulfill({
            json: {
              contents: [
                {
                  videoRenderer: {
                    title: { simpleText: "Audio episode" },
                    ownerText: {
                      runs: [
                        {
                          text: "Podcast",
                          navigationEndpoint: {
                            browseEndpoint: { browseId: channel },
                          },
                        },
                      ],
                    },
                    videoId: "abcdefghijk",
                  },
                },
              ],
            },
          })
        : r.fallback(),
    );
    await page.getByLabel("Refresh", { exact: true }).click();
    await page.getByText("Audio episode", { exact: true }).click();
    await expect(page.locator(".watch audio")).toHaveAttribute(
      "data-stream",
      /audio.m4a/,
    );
    await page.getByLabel("Return to video").click();
    await expect(page.locator(".watch video")).toBeVisible();
  });
  async function settings(page: Page) {
    await page.getByLabel("Playback settings").click();
    return page.getByRole("dialog", { name: "Playback", exact: true });
  }
  test("local lenses rank a cold creator, explain picks and reset", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) => {
      if (!r.request().postDataJSON().url.includes("/browse"))
        return r.fallback();
      return r.fulfill({
        json: {
          contents: ["Blue", "Black", "White"].map((by, i) => ({
            videoRenderer: {
              title: { simpleText: by + " film" },
              ownerText: { simpleText: by },
              lengthText: { simpleText: i ? "3:00" : "45:00" },
              videoId: "abcdefghij" + i,
            },
          })),
        },
      });
    });
    await page.evaluate(
      (prefix) =>
        localStorage.setItem(
          prefix + "discoveryModel",
          JSON.stringify({
            events: [
              {
                channel: "blue",
                seconds: 200,
                id: "abcdef11111",
                vote: 1,
                skip: false,
              },
            ],
            seen: [],
          }),
        ),
      prefix,
    );
    await page.getByLabel("Refresh", { exact: true }).click();
    await expect(page.getByText("Blue film")).toBeVisible();
    await page.getByLabel("Settings", { exact: true }).click();
    await page.locator('[data-page="feed"]').click();
    await page.getByLabel("Local recommendations", { exact: true }).check();
    await page.getByLabel("Discovery", { exact: true }).fill("100");
    await page.getByLabel("Close", { exact: true }).click();
    await page.getByRole("button", { name: "For you", exact: true }).click();
    await expect(page.locator("article .caption").first()).toHaveText(
      "Black film",
    );
    await page.getByText("Why this video?").first().click();
    await expect(page.locator("details.why").first()).toContainText("Outside");
    await page.getByText("Long-form", { exact: true }).click();
    await expect(page.locator("article .caption")).toHaveText(["Blue film"]);
    await page.getByText("Quick watch", { exact: true }).click();
    await expect(page.locator("article .caption")).toHaveCount(2);
    await page.getByLabel("Settings", { exact: true }).click();
    await page.locator('[data-page="feed"]').click();
    page.once("dialog", (d) => d.accept());
    await page.getByText("Reset local recommendations").click();
    await expect(
      page.getByLabel("Local recommendations", { exact: true }),
    ).not.toBeChecked();
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "discoveryModel")!),
        prefix,
      ),
    ).toEqual({ events: [], seen: [] });
  });
  test("local rule, nested folders and bulk membership survive reload", async ({
    page,
  }) => {
    await page.addInitScript(
      (p) =>
        localStorage.setItem(
          p + "saved",
          JSON.stringify(
            ["Sun", "Moon"].map((title, i) => ({
              id: "abcdefghij" + i,
              title,
              by: "Blue",
              duration: "12:00",
              channel: "",
              stats: "",
              progress: 0,
            })),
          ),
        ),
      prefix,
    );
    await fixture(page, "Off", false, "", false);
    async function open() {
      await page.getByRole("button", { name: "You", exact: true }).click();
      await page
        .getByRole("button", { name: "Collections", exact: true })
        .click();
    }
    await open();
    const panel = page.getByRole("dialog", { name: "Collections" });
    await panel.getByText("Build a smart playlist").click();
    await panel.getByLabel("include", { exact: true }).fill("blue");
    await panel.getByLabel("exclude", { exact: true }).fill("moon");
    await panel.getByLabel("Rule name").fill("Daytime");
    await panel.getByText("Save rule").click();
    await expect(panel.locator(".selectEntry")).toHaveCount(1);
    await panel.getByText("Select all").click();
    await panel
      .locator("summary")
      .getByText("Collections", { exact: true })
      .click();
    await panel.getByLabel("Collection name").fill("Space");
    await panel.getByText("Create with 1").click();
    await panel.getByText("Space · 1").click();
    await panel.getByLabel("Collection name").fill("Solar");
    await panel.getByText("Create collection").click();
    await panel.getByText("Select all").click();
    await panel
      .getByLabel("Destination collection")
      .selectOption({ label: "Space / Solar" });
    await panel.getByText("Add selected").click();
    await page.reload();
    await open();
    await panel
      .locator("summary")
      .getByText("Collections", { exact: true })
      .click();
    await panel.getByText("Space · 1").click();
    await panel.getByText("Solar · 1").click();
    await expect(panel.getByText("Daytime")).toBeVisible();
    await expect(panel.locator(".smartEntry")).toContainText("Sun");
  });
  test("SponsorBlock reviews, voting, heat and segment submission require confirmation", async ({
    page,
  }) => {
    const writes: string[] = [];
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      (p) => localStorage.setItem(p + "skip", JSON.stringify("Ask")),
      prefix,
    );
    await page.route("https://sponsor.ajay.app/api/**", (r) => {
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "content-type",
        "access-control-allow-methods": "POST",
      };
      if (r.request().method() === "OPTIONS")
        return r.fulfill({ headers, status: 204 });
      if (r.request().method() === "POST") {
        writes.push(new URL(r.request().url()).pathname);
        return r.fulfill({ headers, json: [{ UUID: "confirmed" }] });
      }
      return r.fulfill({
        headers,
        json: [
          {
            videoID: "abcdefghijk",
            segments: [
              {
                category: "sponsor",
                segment: [3, 7],
                actionType: "skip",
                UUID: "test-vote",
              },
            ],
          },
        ],
      });
    });
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/next")
        ? r.fulfill({
            json: {
              heatMarkers: [
                {
                  heatMarkerRenderer: {
                    timeRangeStartMillis: "23000",
                    heatMarkerIntensityScoreNormalized: 1,
                  },
                },
              ],
            },
          })
        : r.fallback(),
    );
    await page.getByLabel("Settings", { exact: true }).click();
    await page.locator('[data-page="community"]').click();
    await page.getByLabel("SponsorBlock", { exact: true }).selectOption("Ask");
    await page.getByLabel("Close", { exact: true }).click();
    await page.getByText("Ocean sunset").click();
    const panel = await settings(page);
    await panel.getByText("Segments & most replayed").click();
    await expect(page.getByText(/Most replayed · 0:23/)).toBeVisible();
    await page.getByText("Upvote", { exact: true }).click();
    expect(writes).toEqual([]);
    await page.getByText("Cancel", { exact: true }).click();
    expect(writes).toEqual([]);
    await page.getByText("Upvote", { exact: true }).click();
    await page.getByText("Confirm and send").click();
    await expect(page.getByText("Sent to SponsorBlock")).toBeVisible();
    await page.getByText("Submit a segment").click();
    await page.getByLabel("From (seconds)").fill("25");
    await page.getByLabel("To (seconds)").fill("42");
    await page.getByText("Review segment").click();
    expect(writes).toEqual(["/api/voteOnSponsorTime"]);
    await page.getByText("Confirm and send").click();
    await expect.poll(() => writes.length).toBe(2);
    await page.getByText(/Most replayed · 0:23/).click();
    await expect(page.locator(".watch video")).toHaveJSProperty(
      "currentTime",
      23,
    );
  });
  test("listening artwork, transport, resume rewind and queue", async ({
    page,
  }) => {
    await page.addInitScript((p) => {
      localStorage.setItem(
        p + "pos:abcdefghijk",
        JSON.stringify({ length: 200, time: 75 }),
      );
      localStorage.setItem(p + "podcastRewind", "10");
    }, prefix);
    await fixture(page, "Off", false, "", false);
    await page.getByLabel("Video options", { exact: true }).first().click();
    await page.getByText("Add to queue", { exact: true }).click();
    await page.getByLabel("Queue", { exact: true }).click();
    await page.getByText("Listen to queue").click();
    const audio = page.locator(".watch audio");
    if (process.env.ITUBE_LAYOUT_SCREENSHOTS)
      await page.screenshot({ path: test.info().outputPath("listening.png") });
    await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
    await audio.dispatchEvent("loadedmetadata");
    await expect(audio).toHaveJSProperty("currentTime", 65);
    await page.getByLabel("Forward 30 seconds").click();
    await expect(audio).toHaveJSProperty("currentTime", 95);
    await page.getByLabel("Rewind 15 seconds").click();
    await expect(audio).toHaveJSProperty("currentTime", 80);
    await page.getByText("Watch video", { exact: true }).click();
    await expect(page.locator(".watch video")).toBeVisible();
  });
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1366, 850],
  ]) {
    test("visual layout and controls at " + width, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await fixture(page, "Off", false, "Intro 0:34", false);
      const nav = await page.locator("nav").boundingBox();
      expect(nav!.width < nav!.height).toBe(width >= 768);
      if (width >= 768) {
        await page.getByText("Lake", { exact: true }).hover();
        await page.locator("article").nth(1).locator(".thumb").hover();
        await expect(
          page.locator("article").nth(1).locator(".feedPlayback"),
        ).toBeVisible();
      }
      await page.getByText("Ocean sunset").click();
      const dock = page.locator(".watch .dock"),
        rec = page.locator(".recommendations");
      await expect(rec).toBeVisible();
      if (process.env.ITUBE_LAYOUT_SCREENSHOTS)
        await page.screenshot({
          path: test.info().outputPath("watch-" + width + ".png"),
        });
      if (width >= 768) {
        const first = await dock.boundingBox();
        const rail = await rec.boundingBox();
        expect(rail!.x).toBeGreaterThan(first!.x + first!.width);
        await page.getByLabel("Player width").fill("51");
        await expect
          .poll(async () => (await dock.boundingBox())!.width)
          .toBeLessThan(first!.width);
        await page.getByText("Theater", { exact: true }).click();
        await expect
          .poll(async () => (await dock.boundingBox())!.width)
          .toBeGreaterThan(first!.width);
        await page.getByText("Theater", { exact: true }).click();
      }
      await page.evaluate(() =>
        (document.activeElement as HTMLElement)?.blur(),
      );
      await page.keyboard.press("l");
      const video = page.locator(".watch video");
      await expect(video).toHaveJSProperty("currentTime", 10);
      await page.keyboard.press("Period");
      expect(
        await video.evaluate((v: HTMLVideoElement) => v.currentTime),
      ).toBeCloseTo(10 + 1 / 30);
      await page.locator(".excerpt").click();
      const panel = page.getByRole("dialog", { name: "Comments" });
      await expect(panel).toBeVisible();
      if (width >= 768)
        expect((await panel.boundingBox())!.x).toBeGreaterThanOrEqual(
          (await dock.boundingBox())!.width,
        );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    });
  }
});

test.describe("release 131", () => {
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  const btn = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true });
  const home = (page: Page) => fixture(page, "Off", false, "", false);
  const close = (page: Page) => btn(page, "Close").click();
  test("encrypted backup authenticates content before showing the restore preview", async ({
    page,
  }) => {
    await home(page);
    await btn(page, "Settings").click();
    await page.getByText("Privacy and storage", { exact: true }).click();
    await page.getByText("Encrypted backup & WebDAV").click();
    const key = page.getByLabel("Backup passphrase");
    await key.fill("sample test passphrase");
    const file = page.waitForEvent("download");
    await btn(page, "Export encrypted file").click();
    const chunks: Buffer[] = [];
    for await (const chunk of await (await file).createReadStream())
      chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    expect(buffer.toString()).not.toContain("iTube-1");
    const input = page.getByLabel("Open encrypted file");
    const upload = () =>
      input.setInputFiles({
        name: "file.bin",
        mimeType: "application/octet-stream",
        buffer,
      });
    buffer[buffer.length - 1] ^= 1;
    await upload();
    await expect(page.getByText(/Couldn’t open or save/)).toBeVisible();
    await expect(btn(page, "Replace and reload")).toHaveCount(0);
    buffer[buffer.length - 1] ^= 1;
    await upload();
    await expect(btn(page, "Replace and reload")).toBeVisible();
  });
  test("QR photo round trips current position, detects conflict and rejects foreign links", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off");
    await tick(64);
    await btn(page, "Playback settings").click();
    await btn(page, "Queue").click();
    await page.getByText("Transfer between devices").click();
    await btn(page, "Send current position").click();
    const link = page.getByRole("dialog").locator("input[readonly]");
    await expect(link).toHaveValue(/#queue=vabcdefghijk:64$/);
    await page
      .getByPlaceholder("Paste transfer link")
      .fill("https://example.com/#queue=vabcdefghijk:69");
    await btn(page, "Review transfer").click();
    await expect(page.getByText(/Choose a queue/)).toBeVisible();
    await page.evaluate(
      (p) =>
        localStorage.setItem(
          p + "pos:abcdefghijk",
          JSON.stringify({ time: 24, length: 200 }),
        ),
      prefix,
    );
    const canvas = page.locator("canvas[aria-label='Queue QR code']");
    await expect(canvas).toHaveAttribute("width", "800");
    const png = await canvas.evaluate(
      (el: HTMLCanvasElement) => el.toDataURL().split(",")[1],
    );
    await page.getByLabel("Read QR photo").setInputFiles({
      name: "qr.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
    await expect(page.getByText(/Use this device’s position/)).toBeVisible();
    await btn(page, "Play and replace queue").click();
    await expect(page.locator(".watch video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
    await page.locator(".watch video").dispatchEvent("loadedmetadata");
    await expect(page.locator(".watch video")).toHaveJSProperty(
      "currentTime",
      64,
    );
  });
  test("indexed transcript survives closing the player and seeks across videos", async ({
    page,
  }) => {
    await fixture(page, "Off");
    await page.locator(".watch video").evaluate((v: HTMLVideoElement) => {
      const en = v.addTextTrack("captions", "English", "en");
      en.mode = "showing";
      en.addCue(new VTTCue(0, 20, "Beginning"));
      en.addCue(new VTTCue(21, 40, "Cliff geology"));
      v.dispatchEvent(new Event("loadedmetadata"));
    });
    await btn(page, "Playback settings").click();
    await btn(page, "Show transcript").click();
    await page.getByText("Passages & transcript library").click();
    await btn(page, "Index transcript").click();
    await expect(page.getByText(/Indexed on this device/)).toBeVisible();
    await close(page);
    await btn(page, "Minimize").click();
    await btn(page, "Close player").click();
    await btn(page, "You").click();
    await btn(page, "Transcripts").click();
    await page.getByPlaceholder("Search indexed transcripts").fill("geology");
    await page.getByText(/Cliff geology/).click();
    const media = page.locator(".watch video");
    await expect(media).toHaveAttribute("data-stream", /googlevideo/);
    await media.dispatchEvent("loadedmetadata");
    await expect(media).toHaveJSProperty("currentTime", 21);
  });
  test("shared range stops once at the section end", async ({ page }) => {
    await home(page);
    await page.evaluate(() => {
      location.hash =
        "share=" +
        encodeURIComponent("https://youtu.be/abcdefghijk?t=20&end=50");
    });
    await btn(page, "Play shared video").click();
    const media = page.locator(".watch video");
    await expect(media).toHaveAttribute("data-stream", /googlevideo/);
    await media.evaluate((v: HTMLVideoElement) => {
      v.dispatchEvent(new Event("loadedmetadata"));
      v.pause = () => (v.dataset.stopped = String(v.currentTime));
      v.currentTime = 50;
      v.dispatchEvent(new Event("timeupdate"));
      v.currentTime = 70;
      v.dispatchEvent(new Event("timeupdate"));
    });
    await expect(media).toHaveAttribute("data-stopped", "50");
  });
  test("clip favorites and reminder settings persist separately from history", async ({
    page,
  }) => {
    await home(page);
    await page.route("**/relay", (route) =>
      route.request().postDataJSON().url.includes("/reel_watch_sequence")
        ? route.fulfill({
            json: {
              entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
                command: { reelWatchEndpoint: { videoId } },
              })),
            },
          })
        : route.fallback(),
    );
    await btn(page, "Watch Shorts").click();
    await expect(page.locator(".reel video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
    await btn(page, "Playback settings").click();
    await page.getByText("Favorites & related videos").click();
    await btn(page, "Favorite Short").click();
    await page.getByLabel("Break reminder").selectOption("5");
    await close(page);
    await btn(page, "Back to feed").click();
    await btn(page, "You").click();
    await btn(page, "Shorts library").click();
    await btn(page, "Favorites").click();
    await expect(page.locator(".miniRow")).toHaveCount(1);
    expect(
      await page.evaluate((p) => localStorage.getItem(p + "clipBreak"), prefix),
    ).toBe("5");
  });
  test("live destination fetches subscriptions only on demand and shows upcoming streams", async ({
    page,
  }) => {
    await home(page);
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (
        url.includes("/browse") &&
        JSON.parse(body).browseId === "FEsubscriptions"
      )
        return r.fulfill({
          json: {
            contents: [
              {
                videoRenderer: {
                  title: { simpleText: "Countdown" },
                  videoId: "12345678900",
                  upcomingEventData: {
                    startTime: String(Math.floor(Date.now() / 1000) + 3600),
                  },
                },
              },
            ],
          },
        });
      return r.fallback();
    });
    await btn(page, "Live").click();
    await expect(page.getByText("Starting soon")).toBeVisible();
    await expect(page.getByText(/Countdown · .*Add to calendar/)).toBeVisible();
  });
  test("ignored recommendations stay hidden only in ranked views", async ({
    page,
  }) => {
    await page.addInitScript((p) => {
      localStorage.setItem(p + "localRank", "true");
      localStorage.setItem(
        p + "discoveryModel",
        JSON.stringify({
          events: [],
          seen: ["abcdefghijk"],
          ignored: { abcdefghijk: 3 },
        }),
      );
    }, prefix);
    await home(page);
    await btn(page, "For you").click();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.locator("article")).toContainText("Lake");
    await btn(page, "All").click();
    await expect(page.locator("article")).toHaveCount(2);
  });
  test("left sweep opens context preview without starting playback", async ({
    page,
  }) => {
    await home(page);
    await page
      .locator(".card")
      .first()
      .evaluate((el) => {
        for (const [type, clientX] of [
          ["touchstart", 250],
          ["touchmove", 105],
          ["touchend", 100],
        ] as const) {
          const e = new Event(type, { bubbles: true, cancelable: true });
          Object.defineProperty(e, "touches", {
            value: [{ clientX, clientY: 180 }],
          });
          el.dispatchEvent(e);
        }
      });
    await expect(page.locator(".contextPreview")).toBeVisible();
    await expect(page.locator(".watch")).toHaveCount(0);
  });
});

test.describe("release 131 · reliability", () => {
  test("replay only exposes messages up to the playback clock", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    let calls = 0;
    await page.route("**/relay", (r) => {
      const { url } = r.request().postDataJSON();
      if (url.includes("/next"))
        return r.fulfill({
          json: {
            liveChatRenderer: {
              continuations: [
                {
                  liveChatReplayContinuationData: {
                    continuation: "test-replay",
                  },
                },
              ],
            },
          },
        });
      if (!url.includes("/get_live_chat_replay")) return r.fallback();
      calls++;
      return r.fulfill({
        json: {
          continuationContents: {
            liveChatContinuation: {
              actions: [0, 20].map((t) => ({
                replayChatItemAction: {
                  videoOffsetTimeMsec: String(t * 1000),
                  actions: [
                    {
                      addChatItemAction: {
                        item: {
                          liveChatTextMessageRenderer: {
                            id: "msg" + t,
                            message: { runs: [{ text: "replay-" + t }] },
                          },
                        },
                      },
                    },
                  ],
                },
              })),
            },
          },
        },
      });
    });
    await page.getByText("Ocean sunset").click();
    const chat = page.getByText("Chat replay", { exact: true });
    await expect(chat).toBeVisible();
    expect(calls).toBe(0);
    await chat.click();
    await expect(page.getByText(/replay-0/)).toBeVisible();
    await expect(page.getByText(/replay-20/)).toHaveCount(0);
    await page
      .locator(".watch video")
      .evaluate((v: HTMLVideoElement) => (v.currentTime = 21));
    await expect(page.getByText(/replay-20/)).toBeVisible();
  });
  test("extended playback and minimization keep one active picture and bounded history", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await fixture(page, "Off", false, "", false);
    for (let i = 0; i < 14; i++) {
      await page
        .locator("article .card")
        .nth(i % 2)
        .dispatchEvent("click");
      const media = page.locator(".watch video");
      await expect(media).toHaveAttribute("data-stream", /googlevideo/);
      await media.evaluate((el: HTMLVideoElement) => {
        for (let i = 1; i <= 180; i++) {
          el.currentTime = i;
          el.dispatchEvent(new Event("timeupdate"));
        }
      });
      await page.getByLabel("Minimize").dispatchEvent("click");
      await expect(page.locator(".mini video")).toHaveCount(1);
      await expect(page.locator(".mini .dock")).toBeInViewport();
      await page.getByLabel("Close player").dispatchEvent("click");
      await expect(
        page.locator(".mini,.watch,video,audio,.swipePreview,.backPreview"),
      ).toHaveCount(0);
    }
    expect(
      await page.evaluate(
        () =>
          Object.keys(localStorage).filter((k) => k.includes(":pos:")).length,
      ),
    ).toBeLessThanOrEqual(2);
  });
  for (const [width, height] of [
    [390, 844],
    [820, 1180],
    [1366, 850],
  ]) {
    test(
      "visual regression of settings and navigation " + width,
      async ({ page, browserName }) => {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({
          colorScheme: "dark",
          reducedMotion: "reduce",
        });
        await fixture(page, "Off", false, "", false);
        await page.getByLabel("Settings", { exact: true }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();
        expect(
          await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        await expect(dialog.locator("[data-page]")).toHaveCount(7);
        // Isolate the sheet and navigation from asynchronous thumbnail loads.
        await page.addStyleTag({
          content:
            "main .grid{visibility:hidden} dialog::backdrop{transition:none!important}",
        });
        await page.evaluate(async () => {
          await document.fonts.ready;
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
        });
        const screenshot = await page.screenshot({ animations: "disabled" });
        // A low-resolution luminance baseline tolerates platform font hinting.
        const sharp = (await import("sharp")).default;
        const pixels = await sharp(screenshot)
          .resize(20, 32, { fit: "fill" })
          .grayscale()
          .raw()
          .toBuffer();
        const fs = await import("node:fs"),
          path = "tests/layout/" + browserName + "-" + width + ".png";
        if (process.env.ITUBE_VISUAL_BASELINES === "write") {
          await sharp(screenshot)
            .resize(20, 32, { fit: "fill" })
            .grayscale()
            .png()
            .toFile(path);
          fs.writeFileSync(test.info().outputPath("screen.png"), screenshot);
        }
        const baseline = await sharp(path).grayscale().raw().toBuffer();
        const error =
          pixels.reduce((sum, n, i) => sum + Math.abs(n - baseline[i]), 0) /
          pixels.length;
        if (error >= 5 || process.env.ITUBE_LAYOUT_SCREENSHOTS)
          await test.info().attach("layout-" + width, {
            body: screenshot,
            contentType: "image/png",
          });
        expect(error).toBeLessThan(5);
      },
    );
  }
});

test("release 131 · WebDAV encrypts before upload, restricts origins and rejects concurrent replacements", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = window.fetch;
    let remote: Blob | undefined;
    window.fetch = async (input, init) => {
      const url = String(input);
      if (url === "/webdav-origin")
        return new Response("https://backup.example.org");
      if (url !== "https://backup.example.org/user.bin")
        return original(input, init);
      const headers = new Headers(init?.headers);
      if (init?.method === "PUT") {
        if (remote && headers.get("If-Match") === '"first"')
          return new Response("", { status: 412 });
        if (
          headers.get("If-None-Match") !== "*" ||
          !(init.body instanceof Blob) ||
          (await init.body.text()).includes("iTube-1")
        )
          throw Error();
        remote = init.body;
        return new Response("", { status: 201 });
      }
      return new Response(remote, { headers: { ETag: '"first"' } });
    };
  });
  await fixture(page, "Off", false, "", false);
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Privacy and storage", { exact: true }).click();
  await page.getByText("Encrypted backup & WebDAV").click();
  await page.getByLabel("Backup passphrase").fill("long test passphrase");
  await page.getByText("Sync manually via WebDAV").click();
  const url = page.getByLabel("WebDAV file"),
    upload = page.getByText("Upload new copy");
  await url.fill("https://unapproved.example.org/user.bin");
  await upload.click();
  await expect(page.getByText(/origin not enabled/)).toBeVisible();
  await url.fill("https://backup.example.org/user.bin");
  await upload.click();
  await expect(page.getByText(/Uploaded encrypted backup/)).toBeVisible();
  await page.getByText("Download for review").click();
  await expect(page.getByText("Replace and reload")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByText("Update remote copy").click();
  await expect(page.getByText(/Remote copy exists or changed/)).toBeVisible();
});

test.describe("release 132", () => {
  const p = "itube:profile:00000000-0000-4000-8000-000000000001:";
  const btn = (page: Page, name: string) =>
    page.getByRole("button", { name, exact: true });
  test("catch up, order episodes and mark one upload read", async ({
    page,
  }) => {
    await page.addInitScript(
      (p) =>
        localStorage.setItem(
          p + "visitUploads",
          JSON.stringify(["00000000000"]),
        ),
      p,
    );
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/browse")
        ? r.fulfill({
            json: {
              contents: [2, 1, 0].map((n) => ({
                videoRenderer: {
                  title: { simpleText: "Ocean · Episode " + n },
                  videoId: String(n).repeat(11),
                  ownerText: { simpleText: "Blue" },
                },
              })),
            },
          })
        : r.fallback(),
    );
    await btn(page, "Subscriptions").click();
    await page.getByLabel("Upload filter").selectOption("catchup");
    await expect(page.locator("article")).toHaveCount(2);
    await page.getByText(/^Upload inbox/).click();
    await page.getByLabel("Episode series").selectOption({ index: 1 });
    await expect(page.locator(".inboxRow").first()).toContainText("Episode 1");
    await btn(page, "Mark read").first().click();
    await page.getByLabel("Upload filter").selectOption("read");
    await expect(page.locator("article")).toContainText("Episode 1");
  });
  test("ending, completion signals and offline checkpoint", async ({
    page,
  }) => {
    await page.addInitScript(
      (p) => localStorage.setItem(p + "localRank", "true"),
      p,
    );
    const { tick } = await fixture(page, "Off");
    await tick(115);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "pos:abcdefghijk")!).time,
        p,
      ),
    ).toEqual(115);
    await page.locator(".watch video").dispatchEvent("ended");
    await expect(btn(page, "Replay")).toBeVisible();
    expect(
      await page.evaluate(
        (p) =>
          JSON.parse(localStorage.getItem(p + "discoveryModel")!).events[0]
            .finished,
        p,
      ),
    ).toBe(true);
    await btn(page, "Close suggestions").click();
    await expect(page.locator(".ending")).toHaveCount(0);
  });
  test("paired captions keep the second track hidden from native rendering", async ({
    page,
  }) => {
    await fixture(page, "Off");
    const v = page.locator(".watch video");
    await v.evaluate((e: HTMLVideoElement) => {
      e.addTextTrack("subtitles", "English", "en");
      e.addTextTrack("captions", "Deutsch", "de");
      e.dispatchEvent(new Event("loadedmetadata"));
    });
    await btn(page, "Playback settings").click();
    await page.getByText("Caption preferences").click();
    await page.getByLabel("Preferred language").selectOption("en");
    await page.getByLabel("Second caption language").selectOption("de");
    await expect
      .poll(() =>
        v.evaluate((e: HTMLVideoElement) =>
          Array.from(e.textTracks).map((t) => t.mode),
        ),
      )
      .toEqual(["showing", "hidden"]);
  });
  test("offered transcript translation can be searched and stored with chapters", async ({
    page,
  }) => {
    await fixture(page, "Off");
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (url.includes("/next"))
        return r.fulfill({
          json: {
            engagementPanels: [{ getTranscriptEndpoint: { params: "en" } }],
          },
        });
      if (!url.includes("/get_transcript")) return r.fallback();
      return r.fulfill({
        json: {
          languageMenu: {
            sortFilterSubMenuRenderer: {
              subMenuItems: [
                {
                  title: "Deutsch",
                  continuation: {
                    reloadContinuationData: { continuation: "de" },
                  },
                },
              ],
            },
          },
          transcriptSegmentRenderer: {
            startMs: "12000",
            endMs: "20000",
            snippet: {
              simpleText:
                JSON.parse(body).params === "de"
                  ? "Blaues Wasser"
                  : "Blue water",
            },
          },
        },
      });
    });
    await page.locator(".watch .title").first().click();
    await btn(page, "Save for offline reading").click();
    await expect(
      page.getByText(/Saved without thumbnail|Saved for offline reading/),
    ).toBeVisible();
    await btn(page, "Show transcript").click();
    await page.getByLabel("Transcript language").selectOption("de");
    await page.getByLabel("Search transcript").fill("Blaues");
    await expect(page.locator(".transcript")).toContainText("Blaues Wasser");
    await btn(page, "Save transcript offline").click();
    await expect
      .poll(() => page.evaluate((p) => localStorage.getItem(p + "reading"), p))
      .toContain("Blaues Wasser");
    const data = await page.evaluate(
      (p) => localStorage.getItem(p + "reading"),
      p,
    );
    expect(data).toContain("Waves");
    expect(data).not.toContain("googlevideo.com");
  });
  test("search pins retain compound filters and expose indexed matches", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      (p) =>
        localStorage.setItem(
          p + "transcriptIndex",
          JSON.stringify([
            {
              video: { id: "abcdefghijk", title: "Ocean" },
              lines: [{ start: 12, text: "unusual demo" }],
            },
          ]),
        ),
      p,
    );
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/search")
        ? r.fulfill({
            json: {
              contents: [
                {
                  videoRenderer: {
                    title: { simpleText: "demo video" },
                    videoId: "zyxwvutsrqp",
                  },
                },
              ],
            },
          })
        : r.fallback(),
    );
    await btn(page, "Search").click();
    await page.getByLabel("Search YouTube").fill("demo");
    await btn(page, "Submit search").click();
    await btn(page, "This week").click();
    await btn(page, "Subtitles").click();
    await btn(page, "Save search").click();
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "searchPins")!)[0],
        p,
      ),
    ).toEqual({ term: "demo", selection: "This week|Subtitles" });
    await btn(page, "Search library").click();
    await btn(page, "Transcripts").click();
    await expect(page.locator(".smartEntry")).toContainText("unusual demo");
  });
  test("landscape swipe skips without leaving cinema", async ({ page }) => {
    await fixture(page, "Off");
    await page.setViewportSize({ width: 852, height: 393 });
    await expect(page.locator(".cinema")).toBeVisible();
    await page.mouse.move(600, 265);
    await page.mouse.down();
    await page.mouse.move(225, 264, { steps: 10 });
    await page.mouse.up();
    await expect(page.locator(".cinema")).toBeVisible();
    await expect(page.locator(".watch .title h1")).toHaveText(
      "Another Blue video",
    );
  });
});

test.describe("instant ratings", () => {
  test("player and feed share the pending icon and roll back together", async ({
    page,
  }) => {
    await fixture(page, "Off");
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    let writes = 0;
    await page.route("**/relay", async (r) => {
      if (!r.request().postDataJSON().url.includes("/like/"))
        return r.fallback();
      if (++writes === 1) return r.fulfill({ json: { actions: [{}] } });
      await hold;
      return r.fulfill({ json: { status: "STATUS_FAILED" } });
    });
    const like = page.getByLabel("Like", { exact: true });
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await like.click();
    await expect(like).toBeEnabled();
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(like.locator("svg")).not.toHaveCSS("fill", "none");
    await page.getByLabel("Minimize").click();
    const feed = page.getByLabel("Like video").first();
    await expect(feed).toBeDisabled();
    await expect(feed).toHaveAttribute("aria-pressed", "true");
    release();
    await expect(feed).toBeEnabled();
    await expect(feed).toHaveAttribute("aria-pressed", "false");
    expect(writes).toBe(2);
  });
  test("comment count and thumb update before confirmation and revert on rejection", async ({
    page,
  }) => {
    await fixture(page, "Off");
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/relay", async (r) => {
      if (
        !r
          .request()
          .postDataJSON()
          .url.includes("/comment/perform_comment_action")
      )
        return r.fallback();
      await hold;
      return r.fulfill({ json: { error: { code: 403 } } });
    });
    await page.locator(".commentCard .preview").click();
    const like = page.getByLabel("Like comment", { exact: true }).first();
    await like.click();
    await expect(like).toHaveAttribute("aria-pressed", "true");
    await expect(like).toContainText("26");
    release();
    await expect(like).toBeEnabled();
    await expect(like).toHaveAttribute("aria-pressed", "false");
    await expect(like).toContainText("25");
  });
});

test.describe("release 133", () => {
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  test("chapter timer pauses once at the next boundary", async ({ page }) => {
    const { tick } = await fixture(page, "Off");
    await tick(34);
    await page.locator("video").evaluate((v) => {
      (v as HTMLVideoElement).pause = () =>
        v.setAttribute("data-stopped", "yes");
    });
    await page.getByLabel("Playback settings").click();
    const timer = page.getByLabel("Sleep timer");
    await timer.selectOption("-2");
    await tick(74);
    await expect(page.locator("video")).not.toHaveAttribute(
      "data-stopped",
      "yes",
    );
    await tick(75);
    await expect(page.locator("video")).toHaveAttribute("data-stopped", "yes");
    await expect(timer).toHaveValue("0");
  });
  test("restore discussion scroll, expanded replies and sort", async ({
    page,
  }) => {
    await fixture(page, "Off");
    const card = page.locator(".commentCard .preview"),
      panel = page.locator(".discussion"),
      list = panel.locator(".commentList");
    await card.click();
    await panel.getByText("2 replies").click();
    await panel.getByText("More replies").click();
    await expect(panel.getByText("Second reply")).toBeVisible();
    await list.evaluate((n) => (n.scrollTop = 248));
    await expect(list).toHaveClass(/scrollingDown/);
    await panel.getByLabel("Close", { exact: true }).click();
    await card.click();
    await expect(panel.getByText("Second reply")).toBeVisible();
    await expect
      .poll(() => list.evaluate((n) => n.scrollTop))
      .toBeGreaterThan(220);
    await panel.getByText("Newest").click();
    await expect(panel.getByText("New comment")).toBeVisible();
    await panel.getByLabel("Close", { exact: true }).click();
    await card.click();
    await expect(panel.getByText("New comment")).toBeVisible();
  });
  test("paused Short resumes on release and stays paused on interruption", async ({
    page,
  }) => {
    await page.addInitScript(
      (p) =>
        localStorage.setItem(
          p + "appearance",
          JSON.stringify({ pauseShort: true }),
        ),
      prefix,
    );
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/reel_watch_sequence")
        ? r.fulfill({
            json: {
              entries: [
                { command: { reelWatchEndpoint: { videoId: "abcdefghijk" } } },
              ],
            },
          })
        : r.fallback(),
    );
    await page.getByLabel("Watch Shorts").click();
    const video = page.locator(".reel video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.evaluate((v: HTMLVideoElement) => {
      Object.defineProperty(v, "paused", {
        get: () => v.dataset.state === "paused",
      });
      v.pause = () => {
        v.dataset.state = "paused";
        v.dispatchEvent(new Event("pause"));
      };
      v.play = async () => {
        v.dataset.state = "playing";
        v.dispatchEvent(new Event("playing"));
      };
    });
    await page.mouse.move(160, 330);
    await page.mouse.down();
    await expect(video).toHaveAttribute("data-state", "paused");
    await page.mouse.up();
    await expect(video).toHaveAttribute("data-state", "playing");
    await page.mouse.down();
    await expect(video).toHaveAttribute("data-state", "paused");
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.mouse.up();
    await expect(video).toHaveAttribute("data-state", "paused");
  });
  test("bound old playback positions within the active profile", async ({
    page,
  }) => {
    await page.addInitScript((p) => {
      for (let i = 0; i < 509; i++)
        localStorage.setItem(
          p + "pos:" + String(i).padStart(11, "0"),
          JSON.stringify({ time: 10, length: 100, updated: i }),
        );
      localStorage.setItem("itube:profile:other:pos:abcdefghijk", "untouched");
    }, prefix);
    const { tick } = await fixture(page, "Off");
    await tick(34);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    expect(
      await page.evaluate(
        (p) => [
          Object.keys(localStorage).filter((k) => k.startsWith(p + "pos:"))
            .length,
          localStorage.getItem("itube:profile:other:pos:abcdefghijk"),
          JSON.parse(localStorage.getItem(p + "pos:abcdefghijk")!).time,
        ],
        prefix,
      ),
    ).toEqual([500, "untouched", 34]);
  });
  test("quoted public reply appears before network confirmation and cannot be submitted twice", async ({
    page,
  }) => {
    await fixture(page, "Off");
    let done!: () => void,
      count = 0;
    const pending = new Promise<void>((r) => (done = r));
    await page.route("**/relay", async (r) => {
      if (!r.request().postDataJSON().url.includes("/comment/"))
        return r.fallback();
      count++;
      await pending;
      await r.fulfill({
        json: { actionResults: [{ status: "STATUS_SUCCEEDED" }] },
      });
    });
    await page.locator(".commentCard .preview").click();
    const row = page.locator(".comment").first();
    await row.getByLabel("Reply", { exact: true }).click();
    await expect(row.locator("blockquote")).toContainText("Intro");
    await row.getByLabel("Public reply").fill("Test reply");
    try {
      const feedback = await row
        .getByText("Post public reply")
        .evaluate((b: HTMLButtonElement) => {
          const start = performance.now();
          b.click();
          b.click();
          return new Promise<number>((resolve) =>
            requestAnimationFrame(() =>
              resolve(
                document.querySelector(".inlineReply [role=status]")
                  ? performance.now() - start
                  : Infinity,
              ),
            ),
          );
        });
      expect(feedback).toBeLessThan(100);
      await expect(row.getByText(/Sending reply/)).toContainText("Test reply");
      await expect.poll(() => count).toBe(1);
    } finally {
      done();
    }
    await expect(row.getByText("Reply sent to YouTube.")).toBeVisible();
    expect(count).toBe(1);
  });
});
test("release 133 · multi-page channel search and creator controls fit an iPhone", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const id = "UC" + "a".repeat(22),
    other = "UC" + "b".repeat(22);
  const requests: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("/search"))
      return r.fulfill({
        json: {
          contents: [
            {
              channelRenderer: {
                channelId: id,
                title: { simpleText: "Blue Channel" },
              },
            },
          ],
        },
      });
    if (!url.includes("/browse")) return r.fallback();
    const req = JSON.parse(body),
      n = Number(req.continuation || 0);
    requests.push(String(n));
    return r.fulfill({
      json: {
        contents: [
          {
            channelRenderer: {
              channelId: other,
              title: { simpleText: "Friends" },
            },
          },
          ...Array.from({ length: 10 }, (_, i) => ({
            videoRenderer: {
              title: {
                simpleText: (n === 2 ? "Needle " : "Upload ") + n + "-" + i,
              },
              videoId: String(n * 100 + i).padStart(11, "0"),
              publishedTimeText: { simpleText: 10 - i + " days ago" },
              ownerText: {
                runs: [id, other].map((browseId, j) => ({
                  text: j ? "Partner" : "Blue",
                  navigationEndpoint: { browseEndpoint: { browseId } },
                })),
              },
            },
          })),
          { nextContinuationData: { continuation: String(n + 1) } },
        ],
      },
    });
  });
  await page.getByLabel("Search", { exact: true }).click();
  await page.getByLabel("Search YouTube").fill("Blue");
  await page.getByLabel("Search YouTube").press("Enter");
  await page.getByRole("button", { name: /Blue Channel/ }).click();
  await page.getByText("Channel preferences", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Audio language" })
    .selectOption("de");
  await page.getByText("Collaborators", { exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Partner", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Related channels", { exact: true }),
  ).toBeVisible();
  expect(
    await page
      .locator(".channelHero")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThan(2);
  await page.getByLabel("Sort loaded videos").selectOption("Oldest");
  await page.getByLabel("Search channel", { exact: true }).fill("Needle");
  await page.getByText("Search next 4 pages").click();
  await expect(page.locator("article").first()).toContainText("Needle 2-0");
  await expect.poll(() => requests.join(",")).toBe("0,1,2,3,4");
});
test("release 133 · subscription toggles immediately and rolls back a rejection", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let finish!: () => void,
    count = 0;
  const pending = new Promise<void>((r) => (finish = r));
  await page.route("**/relay", async (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("/next"))
      return r.fulfill({
        json: {
          videoMetadataRenderer: {
            owner: {
              videoOwnerRenderer: {
                title: { simpleText: "Blue" },
                subscribeButton: {
                  subscribeButtonRenderer: {
                    channelId: "UC" + "a".repeat(22),
                    subscribed: false,
                  },
                },
              },
            },
          },
        },
      });
    if (!url.includes("/subscription/subscribe")) return r.fallback();
    count++;
    await pending;
    return r.fulfill({ json: { error: { code: 403 } } });
  });
  await page.locator("article").first().locator("button").first().click();
  const button = page.locator(".subscribe");
  try {
    await button.click();
    await expect(button).toHaveText("Subscribed");
    await expect(button).toBeDisabled();
    await expect.poll(() => count).toBe(1);
  } finally {
    finish();
  }
  await expect(button).toHaveText("Subscribe");
  await expect(button).toBeEnabled();
});
test("release 133 · long listening pauses rewind once and respect a seek", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:pauseRewind",
      "10",
    ),
  );
  const { tick } = await fixture(page, "Off");
  await tick(34);
  await page.getByLabel("Playback settings").click();
  await page.getByText("Listen in background").click();
  const audio = page.locator("audio");
  await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
  await audio.dispatchEvent("loadedmetadata");
  expect(
    await audio.evaluate((el: HTMLAudioElement) => {
      const now = Date.now;
      let offset = 0;
      Date.now = () => now() + offset;
      const event = (n: string) => el.dispatchEvent(new Event(n));
      try {
        event("pause");
        offset += 61000;
        event("play");
        event("play");
        const first = el.currentTime;
        event("pause");
        offset += 61000;
        el.currentTime = 102;
        event("seeking");
        event("play");
        return [first, el.currentTime];
      } finally {
        Date.now = now;
      }
    }),
  ).toEqual([24, 102]);
});
test.describe("release 134", () => {
  const p = "itube:profile:00000000-0000-4000-8000-000000000001:";
  for (const [width, height] of [
    [320, 568],
    [375, 812],
    [430, 932],
  ]) {
    test("German iPhone layout " + width, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await page.addInitScript(() =>
        Object.defineProperties(navigator, {
          language: { value: "de-DE" },
          standalone: { value: true },
        }),
      );
      await fixture(page, "Off", false, "", false);
      await expect(page.locator("html")).toHaveAttribute("lang", "de");
      await expect(page.locator("nav")).toContainText("Startseite");
      await expect(page.getByText("Ocean sunset")).toBeVisible();
      await page.getByLabel("Einstellungen", { exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText("Darstellung und Gesten").click();
      await expect(
        dialog.getByLabel("Sprache der App", { exact: true }),
      ).toHaveValue("system");
      await page.addStyleTag({
        content:
          "main .grid{visibility:hidden} dialog::backdrop{transition:none!important}",
      });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      });
      expect(
        await dialog.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      const screenshot = await page.screenshot({ animations: "disabled" });
      const sharp = (await import("sharp")).default;
      const pixels = await sharp(screenshot)
        .resize(20, 32, { fit: "fill" })
        .grayscale()
        .raw()
        .toBuffer();
      const path = "tests/layout/de-" + browserName + "-" + width + ".png";
      if (process.env.ITUBE_VISUAL_BASELINES === "write") {
        await sharp(screenshot)
          .resize(20, 32, { fit: "fill" })
          .grayscale()
          .png()
          .toFile(path);
        (await import("node:fs")).writeFileSync(
          test.info().outputPath("screen.png"),
          screenshot,
        );
      }
      const baseline = await sharp(path).grayscale().raw().toBuffer();
      const error =
        pixels.reduce((sum, n, i) => sum + Math.abs(n - baseline[i]), 0) /
        pixels.length;
      expect(error).toBeLessThan(5);
      await dialog
        .getByLabel("Sprache der App", { exact: true })
        .selectOption("en");
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(page.getByLabel("Settings", { exact: true })).toBeVisible();
    });
  }
  test("bulk save and queue from loaded subscriptions preserve unique items", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page
      .getByRole("button", { name: "Subscriptions", exact: true })
      .click();
    await page.getByText("Select videos", { exact: true }).waitFor();
    await page.evaluate(() =>
      window.scrollTo(0, document.documentElement.scrollHeight),
    );
    await expect(page.locator("article")).toHaveCount(2);
    await page.getByText("Select videos", { exact: true }).click();
    const panel = page.getByRole("dialog");
    await panel.getByText("Select all", { exact: true }).click();
    await panel.getByText("Save on device", { exact: true }).click();
    expect(
      await page.evaluate(
        (p) =>
          JSON.parse(localStorage.getItem(p + "saved")!).map((v: any) => v.id),
        p,
      ),
    ).toEqual(["abcdefghijk", "12345678901"]);
    for (let i = 0; i < 2; i++) {
      await panel.getByText("Select all", { exact: true }).click();
      await panel.getByText("Add to queue", { exact: true }).click();
    }
    await panel.getByLabel("Close", { exact: true }).click();
    await page.getByText("Ocean sunset").click();
    await expect(page.locator("video")).toHaveAttribute(
      "data-stream",
      /googlevideo/,
    );
  });
  test("encrypted sync writes once, skips unchanged values, blocks a racing update", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      let file: Blob | undefined;
      const fetch = window.fetch;
      Object.assign(window, { puts: 0 });
      window.fetch = async (input, init) => {
        if (input === "/webdav-origin")
          return new Response("https://backup.example.org");
        if (String(input) !== "https://backup.example.org/personal")
          return fetch(input, init);
        if (init?.method === "PUT") {
          const headers = new Headers(init.headers);
          if (file)
            return new Response("", {
              status: headers.get("If-Match") === '"one"' ? 412 : 400,
            });
          if (
            headers.get("If-None-Match") !== "*" ||
            !(init.body instanceof Blob) ||
            (await init.body.text()).includes("abcdefghijk")
          )
            throw Error();
          file = init.body;
          (window as any).puts++;
          return new Response("", { status: 201 });
        }
        return file
          ? new Response(file, { headers: { ETag: '"one"' } })
          : new Response("", { status: 404 });
      };
    });
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      (p) =>
        localStorage.setItem(
          p + "pos:abcdefghijk",
          JSON.stringify({ time: 37, length: 75, updated: 1 }),
        ),
      p,
    );
    await page.getByLabel("Settings", { exact: true }).click();
    await page.getByText("Privacy and storage", { exact: true }).click();
    await page.getByText("Encrypted backup & WebDAV").click();
    await page.getByLabel("Backup passphrase").fill("long test passphrase");
    await page.getByText("Sync manually via WebDAV").click();
    await page
      .getByLabel("WebDAV file")
      .fill("https://backup.example.org/personal");
    const sync = page.getByText("Sync changes", { exact: true });
    await sync.click();
    await expect(page.getByText("Encrypted changes synced.")).toBeVisible();
    await sync.click();
    await expect(page.getByText("Already in sync.")).toBeVisible();
    await page.evaluate((p) => localStorage.setItem(p + "seek", "30"), p);
    await sync.click();
    await expect(page.getByText(/Remote changes detected/)).toBeVisible();
    expect(await page.evaluate(() => (window as any).puts)).toBe(1);
    await page.evaluate((p) => {
      localStorage.removeItem(p + "seek");
      localStorage.removeItem(p + "syncBase");
      localStorage.removeItem(p + "pos:abcdefghijk");
      localStorage.setItem(p + "skip", JSON.stringify("Ask"));
    }, p);
    await sync.click();
    await expect(page.getByText(/Conflicting changes/)).toBeVisible();
    await page.evaluate(
      (p) => localStorage.setItem(p + "skip", JSON.stringify("Off")),
      p,
    );
    page.once("dialog", (dialog) => dialog.accept());
    await Promise.all([page.waitForEvent("domcontentloaded"), sync.click()]);
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "pos:abcdefghijk")!).time,
        p,
      ),
    ).toBe(37);
  });
  test("Shorts retain playback positions across repeated reverse swipes", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/reel_watch_sequence")
        ? r.fulfill({
            json: {
              entries: ["abcdefghijk", "12345678901", "zyxwvutsrqp"].map(
                (videoId) => ({ command: { reelWatchEndpoint: { videoId } } }),
              ),
            },
          })
        : r.fallback(),
    );
    await page.getByLabel("Watch Shorts").click();
    const v = page.locator(".reel video");
    await expect(v).toHaveAttribute("data-stream", /googlevideo/);
    await page.locator(".shortTitle").click();
    await expect(page.getByText("Full description")).toBeVisible();
    await page.locator(".shortTitle").click();
    await v.evaluate((e: HTMLVideoElement) => (e.currentTime = 16));
    const swipe = async (d: number) => {
      const old = await v.elementHandle();
      await page.mouse.move(160, 360);
      await page.mouse.down();
      await page.mouse.move(160, 360 + d * 175, { steps: 3 });
      await page.mouse.up();
      await page.waitForFunction((old) => !old?.isConnected, old);
      await old?.dispose();
      await expect(v).toHaveAttribute("data-stream", /googlevideo/);
      await v.dispatchEvent("loadedmetadata");
    };
    for (let i = 0; i < 6; i++) {
      await swipe(-1);
      await swipe(1);
      await expect(v).toHaveJSProperty("currentTime", 16);
      expect(await page.locator(".reel video").count()).toBe(1);
    }
    await expect(page.locator(".pagingShort")).toHaveCount(0);
  });
});
test("release 134 · deeper refresh traverses a repeated page once and preserves fresh ordering", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "itube:profile:00000000-0000-4000-8000-000000000001:freshPull",
      "true",
    ),
  );
  await fixture(page, "Off", false, "", false);
  const pages: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/browse")) return r.fallback();
    const more = JSON.parse(body).continuation || "first";
    pages.push(more);
    const ids =
      more === "first"
        ? ["abcdefghijk", "12345678901", "99999999999"]
        : more === "again"
          ? ["abcdefghijk"]
          : ["44444444444", "55555555555", "66666666666", "77777777777"];
    return r.fulfill({
      json: {
        contents: ids.map((videoId) => ({
          videoRenderer: {
            title: { simpleText: "Upload " + videoId },
            videoId,
          },
        })),
        continuations: [
          {
            nextContinuationData: {
              continuation: more === "first" ? "again" : "last",
            },
          },
        ],
      },
    });
  });
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.getByText("Upload 44444444444")).toBeAttached();
  expect(pages).toEqual(["first", "again", "last"]);
  expect(
    (await page.locator("article .caption").allTextContents()).slice(0, 2),
  ).toEqual(["Upload 99999999999", "Upload 44444444444"]);
});
test("release 134 · long mobile feed keeps navigation, controls and preview ownership stable", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await fixture(page, "Off", false, "", false);
  let calls = 0;
  await page.route("**/relay", (r) => {
    if (!r.request().postDataJSON().url.includes("/browse"))
      return r.fallback();
    calls++;
    return r.fulfill({
      json: {
        contents: Array.from({ length: 120 }, (_, i) => ({
          videoRenderer: {
            videoId: String(i).padStart(11, "0"),
            title: { simpleText: "Video " + i },
          },
        })),
      },
    });
  });
  await page.getByLabel("Refresh", { exact: true }).click();
  await expect(page.locator("article")).toHaveCount(120);
  await page.evaluate(async () => {
    const root = document.querySelector(".installedFeed")!;
    for (let i = 0; i < 80; i++) {
      root.scrollTop =
        (root.scrollHeight - root.clientHeight) * Math.abs(Math.sin(i / 9));
      await new Promise(requestAnimationFrame);
      if (document.querySelectorAll("main video").length > 1)
        throw Error("Multiple previews");
    }
    root.scrollTop = 0;
  });
  expect(calls).toBe(1);
  await expect(page.locator("nav")).toBeInViewport();
  expect(
    await page
      .locator("nav button")
      .evaluateAll((rows) =>
        rows.every(
          (b) =>
            b.clientWidth >= 44 &&
            b.clientHeight >= 44 &&
            (b.textContent?.trim() || b.getAttribute("aria-label")),
        ),
      ),
  ).toBeTruthy();
});

test("release 134 · confirmed bulk history removal clears only selected progress", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const p = "itube:profile:00000000-0000-4000-8000-000000000001:";
  const ids = ["abcdefghijk", "11111111111"];
  await page.evaluate(
    ({ p, ids }) => {
      for (const id of ids)
        localStorage.setItem(
          p + "pos:" + id,
          JSON.stringify({ time: 10, length: 75 }),
        );
    },
    { p, ids },
  );
  const tokens: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("/feedback")) {
      tokens.push(...JSON.parse(body).feedbackTokens);
      return r.fulfill({
        json: { feedbackResponses: ids.map(() => ({ isProcessed: true })) },
      });
    }
    if (!url.includes("/browse") || JSON.parse(body).browseId !== "FEhistory")
      return r.fallback();
    return r.fulfill({
      json: {
        contents: ids.map((videoId) => ({
          videoRenderer: {
            title: { simpleText: "Watched " + videoId },
            videoId,
            menu: {
              buttonRenderer: {
                tooltip: "Remove from watch history",
                serviceEndpoint: {
                  feedbackEndpoint: { feedbackToken: "remove-" + videoId },
                },
              },
            },
          },
        })),
      },
    });
  });
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByText("Select videos", { exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.getByText("Select all", { exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await panel.getByText("Remove from watch history").click();
  await expect(panel).toBeHidden();
  expect(tokens).toEqual(ids.map((id) => "remove-" + id));
  expect(
    await page.evaluate(
      ({ p, ids }) =>
        ids.map((id) => JSON.parse(localStorage.getItem(p + "pos:" + id)!)),
      { p, ids },
    ),
  ).toEqual([null, null]);
});

test.describe("release 135", () => {
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  test("dragging away cancels without seeking and returning resumes scrubbing", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off");
    await tick(13);
    const r = (await page.getByLabel("Seek", { exact: true }).boundingBox())!;
    const y = r.y + r.height / 2,
      x = r.x + r.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await expect(page.locator(".seekDelta")).toContainText("+1:27");
    await page.mouse.move(x, y + 78);
    await expect(page.locator(".scrub")).toContainText("Release to cancel");
    await page.mouse.up();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 13);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 80);
    await page.mouse.move(x, y);
    await page.mouse.up();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 100);
  });
  test("holding a comment translates only on request, preserves original timestamps and uses the same translation", async ({
    page,
  }) => {
    await fixture(page, "Off");
    let actions = 0;
    await page.route("**/relay", (r) => {
      if (
        !r
          .request()
          .postDataJSON()
          .url.includes("/comment/perform_comment_action")
      )
        return r.fallback();
      actions++;
      expect(r.request().postDataJSON().headers.authorization).toBe(
        "Bearer test",
      );
      return r.fulfill({
        json: {
          frameworkUpdates: {
            entityBatchUpdate: {
              mutations: [
                {
                  payload: {
                    commentEntityPayload: {
                      translatedContent: {
                        content: "Translated introduction 0:34",
                      },
                    },
                  },
                },
              ],
            },
          },
        },
      });
    });
    await page.locator(".commentCard .preview").click();
    const comment = page.locator(".discussion .comment").first();
    const rect = (await comment.locator(".commentText").first().boundingBox())!;
    await page.mouse.move(rect.x + 9, rect.y + 9);
    await page.mouse.down();
    const translate = comment.getByText("Translate with YouTube");
    await expect(translate).toBeVisible();
    await page.mouse.up();
    expect(actions).toBe(0);
    await translate.click();
    await expect(comment).toContainText("Translated introduction");
    await comment.getByText("Show original", { exact: true }).click();
    await expect(comment).toContainText("Intro 0:34");
    await comment.getByText("Show translation", { exact: true }).click();
    expect(actions).toBe(1);
    await comment.getByRole("button", { name: "0:34" }).click();
    await expect(page.locator("video")).toHaveAttribute("data-time", "34");
  });
  test("Top and Newest retain separate loaded trees and scroll positions", async ({
    page,
  }) => {
    await fixture(page, "Off");
    await page.locator(".commentCard .preview").click();
    const panel = page.locator(".discussion"),
      list = panel.locator(".commentList");
    await panel.getByText("2 replies").click();
    await panel.getByText("More replies").click();
    await list.evaluate((n) => (n.scrollTop = 245));
    await expect(list).toHaveClass(/scrollingDown/);
    await panel.getByText("Newest").dispatchEvent("click");
    await expect(panel.getByText("New comment")).toBeVisible();
    await panel.getByText("Top", { exact: true }).click();
    await expect(panel.getByText("Second reply")).toBeVisible();
    await expect
      .poll(() => list.evaluate((n) => n.scrollTop))
      .toBeGreaterThan(200);
  });
  for (const width of [320, 390, 430])
    test(
      "mobile discussion fits the keyboard and recovers at " + width,
      async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.addInitScript(() =>
          Object.defineProperty(navigator, "standalone", { value: true }),
        );
        await fixture(page, "Off");
        await page.locator(".commentCard .preview").click();
        const sheet = page.locator(".discussion");
        await sheet.getByText("Pinned by creator").waitFor();
        await sheet.locator("textarea").focus();
        await page.evaluate(() => {
          Object.defineProperty(visualViewport!, "height", {
            value: 462,
            configurable: true,
          });
          visualViewport!.dispatchEvent(new Event("resize"));
        });
        await expect
          .poll(() =>
            sheet
              .locator("footer")
              .evaluate((el) => el.getBoundingClientRect().bottom),
          )
          .toBeLessThanOrEqual(463);
        await page.evaluate(() => {
          Reflect.deleteProperty(visualViewport!, "height");
          visualViewport!.dispatchEvent(new Event("resize"));
        });
        await expect
          .poll(() =>
            sheet
              .locator("footer")
              .evaluate((el) => el.getBoundingClientRect().bottom),
          )
          .toBeGreaterThan(800);
        await sheet.locator("textarea").blur();
        await sheet.locator(".commentMenu").first().click();
        expect(
          await sheet.evaluate((n) => n.scrollWidth - n.clientWidth),
        ).toBeLessThanOrEqual(1);
        const png = await page.screenshot({ animations: "disabled" });
        if (process.env.ITUBE_INSPECT)
          (await import("node:fs")).writeFileSync(
            test.info().outputPath("discussion.png"),
            png,
          );
        await test.info().attach("comments-" + width, {
          body: png,
          contentType: "image/png",
        });
      },
    );
  test("a deliberate reversal cancels a Short swipe", async ({ page }) => {
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/reel_watch_sequence")
        ? r.fulfill({
            json: {
              entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
                command: { reelWatchEndpoint: { videoId } },
              })),
            },
          })
        : r.fallback(),
    );
    await page.getByLabel("Watch Shorts").click();
    const v = page.locator(".reel video");
    await expect(v).toHaveAttribute("data-stream", /googlevideo/);
    const old = await v.elementHandle();
    await page.mouse.move(160, 520);
    await page.mouse.down();
    await page.mouse.move(160, 160, { steps: 2 });
    await page.mouse.move(160, 395);
    await page.mouse.up();
    await expect(page.locator(".pagingShort")).toHaveCount(0);
    expect(await old!.evaluate((el) => el.isConnected)).toBe(true);
  });
  test("ranked Home moves locally completed videos below unseen choices", async ({
    page,
  }) => {
    await page.addInitScript((p) => {
      localStorage.setItem(p + "localRank", "true");
      localStorage.setItem(
        p + "pos:abcdefghijk",
        JSON.stringify({ time: 198, length: 200 }),
      );
    }, prefix);
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/browse")
        ? r.fulfill({
            json: {
              contents: ["abcdefghijk", "12345678901"].map((videoId, i) => ({
                videoRenderer: {
                  title: { simpleText: i ? "Lake" : "Ocean sunset" },
                  videoId,
                },
              })),
            },
          })
        : r.fallback(),
    );
    await page.getByLabel("Refresh", { exact: true }).click();
    await expect(page.getByText("Lake", { exact: true })).toBeAttached();
    await expect(page.locator("article")).toHaveCount(2);
    await page.getByRole("button", { name: "For you", exact: true }).click();
    await expect(page.locator("article").first()).toContainText("Lake");
    await expect(page.locator("article").last()).toContainText(
      "Already finished",
    );
  });
});

test("release 135 · standalone back preserves the visible card when earlier rows grow", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await fixture(page, "Off", false, "", false);
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/browse")
      ? r.fulfill({
          json: {
            contents: Array.from({ length: 15 }, (_, i) => ({
              videoRenderer: {
                videoId: String(i).padStart(11, "0"),
                title: { simpleText: "Card " + i },
              },
            })),
          },
        })
      : r.fallback(),
  );
  await page.getByLabel("Refresh", { exact: true }).click();
  const card = page.locator('main [data-prepare="00000000005"] .thumb');
  await card.waitFor();
  await page.addStyleTag({ content: ".installedFeed{overflow-anchor:none}" });
  await card.evaluate((n) => n.scrollIntoView({ block: "center" }));
  const y = (await card.boundingBox())!.y;
  await page.getByLabel("Search", { exact: true }).dispatchEvent("click");
  await page.getByLabel("Search YouTube").waitFor();
  await page.addStyleTag({
    content: "main article:first-child {margin-bottom:160px!important}",
  });
  await page.evaluate(() => history.back());
  await expect(card).toBeInViewport();
  await expect
    .poll(async () => Math.abs((await card.boundingBox())!.y - y))
    .toBeLessThan(3);
});

for (const width of [320, 390, 430])
  test(
    "release 135 · installed mobile screen audit " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 320 ? 650 : 844 });
      await page.addInitScript(() =>
        Object.defineProperty(navigator, "standalone", { value: true }),
      );
      await fixture(page, "Off", false, "", false);
      const nav = page.locator("nav");
      async function capture(label: string) {
        const overflow = await page.evaluate(() =>
          Math.max(
            ...Array.from(
              document.querySelectorAll("main, .watch,dialog[open],nav"),
            ).map((el) => el.scrollWidth - el.clientWidth),
          ),
        );
        expect(overflow, label).toBeLessThanOrEqual(2);
        const png = await page.screenshot({ animations: "disabled" });
        await test
          .info()
          .attach(label, { body: png, contentType: "image/png" });
        if (process.env.ITUBE_INSPECT)
          (await import("node:fs")).writeFileSync(
            test.info().outputPath(label + ".png"),
            png,
          );
      }
      await page.getByText("Ocean sunset").waitFor();
      await capture("Home");
      for (const tab of ["Subscriptions", "History", "You", "Home"]) {
        const button = nav.getByRole("button", { name: tab, exact: true });
        await button.click();
        await expect(button).toHaveAttribute("aria-current", "page");
        if (tab !== "You") await page.locator("article").first().waitFor();
        await capture(tab);
      }
      await page.getByLabel("Search", { exact: true }).click();
      await page.getByLabel("Search YouTube").waitFor();
      await capture("Search");
      await page.evaluate(() => history.back());
      await page.getByText("Ocean sunset").click();
      await page.locator(".watch video").waitFor();
      await capture("Player");
      await page.getByLabel("Playback settings").click();
      await capture("Playback");
      await page.getByLabel("Close", { exact: true }).click();
      await page.getByLabel("Minimize").click();
      await page.locator(".mini").waitFor();
      await capture("Mini");
      await page.getByLabel("Close player").click();
      await page.route("**/relay", (r) =>
        r.request().postDataJSON().url.includes("/reel_watch_sequence")
          ? r.fulfill({
              json: {
                entries: ["abcdefghijk", "12345678901"].map((videoId) => ({
                  command: { reelWatchEndpoint: { videoId } },
                })),
              },
            })
          : r.fallback(),
      );
      await page.getByLabel("Watch Shorts").click();
      await page.locator(".reel video").waitFor();
      await capture("Shorts");
      for (const control of await page
        .locator(".reel .playerTop button,.reel .shortActions button")
        .all()) {
        const r = await control.boundingBox();
        if (!r) continue;
        expect(r.width).toBeGreaterThanOrEqual(44);
        expect(r.height).toBeGreaterThanOrEqual(44);
      }
      await page.getByLabel("Back to feed").click();
      await expect(
        page.locator(".watch,.pagingShort,.slidingBack"),
      ).toHaveCount(0);
    },
  );
test.describe("release 136", () => {
  const profile = "itube:profile:00000000-0000-4000-8000-000000000001:";
  const btn = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true });
  const video = (videoId: string, title: string, by = "Blue") => ({
    videoRenderer: {
      title: { simpleText: title },
      ownerText: { simpleText: by },
      videoId,
    },
  });
  const search = async (page: Page, q: string) => {
    await btn(page, "Search").click();
    await page.getByLabel("Search YouTube").fill(q);
    await page.getByLabel("Search YouTube").press("Enter");
  };
  test("topic, discovery and posts stay distinct", async ({ page }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      (p) =>
        localStorage.setItem(
          p + "history",
          JSON.stringify([
            { id: "11111111111", title: "Old", by: "Blue", channel: "" },
          ]),
        ),
      profile,
    );
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/browse")
        ? r.fulfill({
            json: {
              contents: [
                video("abcdefghijk", "Ocean sunset"),
                video("zyxwvutsrqp", "Ocean sunrise", "Red"),
                video("22222222222", "Clouds", "Blue"),
                {
                  backstagePostRenderer: {
                    postId: "postId1234",
                    contentText: { simpleText: "River post" },
                  },
                },
              ],
            },
          })
        : r.fallback(),
    );
    await btn(page, "Refresh").click();
    await btn(page, "#ocean").click();
    await expect(page.locator("article")).toHaveCount(2);
    await btn(page, "Discover").click();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.locator("article")).toContainText("Ocean sunrise");
    await btn(page, "Community").click();
    await expect(page.locator(".homePost")).toContainText("River post");
    await expect(page.locator("article")).toHaveCount(0);
  });
  test("podcast follow, speed, audio queue and local progress", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (url.includes("/search"))
        return r.fulfill({
          json: {
            contents: [
              {
                playlistRenderer: {
                  playlistId: "PL000000000000",
                  title: { simpleText: "River show" },
                },
              },
            ],
          },
        });
      if (
        url.includes("/browse") &&
        JSON.parse(body).browseId === "VLPL000000000000"
      )
        return r.fulfill({
          json: {
            contents: [
              video("abcdefghijk", "River first"),
              video("12345678901", "River second"),
            ],
          },
        });
      return r.fallback();
    });
    await search(page, "River");
    await page.getByRole("button", { name: /River show/ }).click();
    await btn(page, "Follow as podcast").click();
    await page
      .locator("nav")
      .getByRole("button", { name: "You", exact: true })
      .click();
    await page.locator(".podcasts > summary").click();
    await page.locator(".podcasts details summary").click();
    await page.getByLabel("Show speed").selectOption("1.5");
    await page.locator(".listenNow").click();
    const audio = page.locator(".watch audio");
    await expect(audio).toHaveAttribute("data-stream", /audio.m4a/);
    await expect(audio).toHaveJSProperty("playbackRate", 1.5);
    await audio.evaluate((el: HTMLAudioElement) => {
      el.dispatchEvent(new Event("playing"));
      el.currentTime = 41;
      el.dispatchEvent(new Event("timeupdate"));
      el.dispatchEvent(new Event("pause"));
    });
    await expect
      .poll(() =>
        page.evaluate(
          (p) =>
            JSON.parse(localStorage.getItem(p + "listen:abcdefghijk") || "null")
              ?.time,
          profile,
        ),
      )
      .toBe(41);
    expect(
      await page.evaluate(
        (p) => localStorage.getItem(p + "pos:abcdefghijk"),
        profile,
      ),
    ).toBeNull();
  });
  test("channel series, community endpoint and podcasts", async ({ page }) => {
    const id = "UC" + "a".repeat(22);
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (url.includes("/search"))
        return r.fulfill({
          json: {
            contents: [
              {
                channelRenderer: {
                  channelId: id,
                  title: { simpleText: "Blue Channel" },
                },
              },
            ],
          },
        });
      if (!url.includes("/browse")) return r.fallback();
      const { params } = JSON.parse(body);
      const contents =
        params === "posts"
          ? [
              {
                backstagePostRenderer: {
                  postId: "postId1234",
                  contentText: { simpleText: "Channel update" },
                },
              },
            ]
          : params === "podcasts"
            ? [
                {
                  playlistRenderer: {
                    playlistId: "PL000000000000",
                    title: { simpleText: "Test podcast" },
                  },
                },
              ]
            : [
                video("abcdefghijk", "Trip Episode 2"),
                video("12345678901", "Trip Episode 1"),
              ];
      return r.fulfill({
        json: {
          contents: {
            tabs: ["posts", "podcasts"].map((key) => ({
              tabRenderer: {
                tabIdentifier: key,
                endpoint: { browseEndpoint: { browseId: id, params: key } },
              },
            })),
            contents,
          },
        },
      });
    });
    await search(page, "Blue");
    await page.getByRole("button", { name: /Blue Channel/ }).click();
    await page.getByText(/Episode series ·/).click();
    await expect(btn(page, "Play in order")).toBeVisible();
    await btn(page, "Community").click();
    await expect(page.locator(".homePost")).toContainText("Channel update");
    await btn(page, "Podcasts").click();
    await expect(btn(page, "Test podcast Playlist")).toBeVisible();
  });
  test("estimated language and local results, new saved query hits on rerun", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    let extra = false;
    await page.route("**/relay", (r) =>
      r.request().postDataJSON().url.includes("/search")
        ? r.fulfill({
            json: {
              contents: [
                video("zyxwvutsrqp", "The river"),
                video("22222222222", "Der Fluss"),
                ...(extra ? [video("00000000000", "A new river")] : []),
              ],
            },
          })
        : r.fallback(),
    );
    await search(page, "river");
    await page.getByLabel("Estimated language").selectOption("de");
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.locator("article")).toContainText("Der Fluss");
    await btn(page, "Save search").click();
    extra = true;
    await page
      .locator("nav")
      .getByRole("button", { name: "Home", exact: true })
      .click();
    await search(page, "river");
    await expect(page.locator("article")).toHaveCount(3);
    await page.locator(".localHits summary").click();
    await expect(page.locator(".localHits .episodeRow")).toContainText(
      "A new river",
    );
  });
  test("following Shorts never mix in unrelated recommendations", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.route("**/relay", (r) => {
      const { url } = r.request().postDataJSON();
      if (url.includes("/browse"))
        return r.fulfill({
          json: {
            contents: [
              {
                reelItemRenderer: {
                  videoId: "abcdefghijk",
                  headline: { simpleText: "From a follow" },
                },
              },
            ],
          },
        });
      if (url.includes("reel_watch_sequence"))
        return r.fulfill({
          json: {
            entries: [
              { command: { reelWatchEndpoint: { videoId: "00000000000" } } },
            ],
          },
        });
      return r.fallback();
    });
    await page
      .locator(".chips")
      .getByRole("button", { name: "Shorts", exact: true })
      .first()
      .click();
    await btn(page, "Following").click();
    await page.locator(".shortFeeds .clipOpen").click();
    await expect(page.locator(".reel .stage")).toHaveAttribute(
      "data-clip",
      "abcdefghijk",
    );
    await page.mouse.move(160, 450);
    await page.mouse.down();
    await page.mouse.move(160, 180, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByText("End of followed Shorts")).toBeVisible();
    await expect(page.locator(".reel .stage")).toHaveAttribute(
      "data-clip",
      "abcdefghijk",
    );
  });
  test("multiple network transitions keep the buffered player and its position", async ({
    page,
  }) => {
    await page.clock.install();
    const ids = lookups(page);
    const { tick } = await fixture(page, "Off");
    for (let i = 0; i < 4; i++) {
      await tick(31 + i);
      await page.evaluate(() => {
        window.dispatchEvent(new Event("offline"));
        window.dispatchEvent(new Event("online"));
      });
      await tick(32 + i);
      await page.clock.fastForward(4200);
    }
    expect(ids).toHaveLength(1);
    await expect(page.locator(".watch video")).toHaveJSProperty(
      "currentTime",
      35,
    );
  });
  for (const [width, height, theme] of [
    [320, 680, "dark"],
    [390, 844, "light"],
    [844, 390, "dark"],
    [932, 430, "light"],
  ] as const) {
    test("installed library " + width + " " + theme, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "standalone", { value: true });
        localStorage.setItem("itube:language", "de");
      });
      await fixture(page, "Off", false, "", false);
      await page.locator("nav button").last().click();
      await page.locator(".podcasts summary").click();
      await expect(page.locator(".podcasts p")).toContainText("Playlist");
      expect(
        await page
          .locator(".podcasts")
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      const png = await page.screenshot({ animations: "disabled" });
      await test
        .info()
        .attach("library", { body: png, contentType: "image/png" });
      if (process.env.ITUBE_INSPECT)
        (await import("node:fs")).writeFileSync(
          test.info().outputPath("library.png"),
          png,
        );
    });
  }
});
test("release 136 · in-memory comment hits in global search", async ({
  page,
}) => {
  await fixture(page, "Off");
  await page.locator(".commentCard .preview").click();
  await page.getByText("Message 7", { exact: true }).waitFor();
  await page
    .locator(".discussionHead")
    .getByRole("button", { name: "Close", exact: true })
    .click();
  await page.getByLabel("Minimize").click();
  await page.getByLabel("Close player").click();
  await page.route("**/relay", (r) =>
    r.request().postDataJSON().url.includes("/search")
      ? r.fulfill({ json: { contents: [] } })
      : r.fallback(),
  );
  await page.getByLabel("Search", { exact: true }).click();
  const box = page.getByLabel("Search YouTube");
  await box.fill("Message 7");
  await box.press("Enter");
  await page.locator(".localHits summary").click();
  await expect(page.locator(".localHits .episodeRow")).toContainText(
    "@viewer · Message 7",
  );
});
test("release 136 · swipe left from the Short opens its creator without another clip", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  const id = "UC" + "a".repeat(22);
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("reel_watch_sequence"))
      return r.fulfill({
        json: {
          entries: [
            { command: { reelWatchEndpoint: { videoId: "abcdefghijk" } } },
          ],
        },
      });
    if (url.includes("/next"))
      return r.fulfill({
        json: {
          videoMetadataRenderer: {
            owner: {
              videoOwnerRenderer: {
                title: { simpleText: "River Films" },
                navigationEndpoint: { browseEndpoint: { browseId: id } },
              },
            },
          },
        },
      });
    if (url.includes("/browse") && JSON.parse(body).browseId === id)
      return r.fulfill({
        json: {
          contents: [],
          metadata: { channelMetadataRenderer: { title: "River Films" } },
        },
      });
    return r.fallback();
  });
  await page.getByLabel("Watch Shorts").click();
  await expect(page.locator(".shortInfo")).toContainText("River Films");
  await page.mouse.move(260, 380);
  await page.mouse.down();
  await page.mouse.move(60, 382, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".channelHero")).toContainText("River Films");
  await expect(page.locator(".reel")).toHaveCount(0);
});
test("release 136 · reconnect retries a stranded first frame once", async ({
  page,
}) => {
  await page.clock.install();
  const ids = lookups(page);
  await fixture(page, "Off", false, "", false);
  await page.evaluate(() => {
    HTMLMediaElement.prototype.play = () => new Promise<void>(() => {});
  });
  await page.getByText("Ocean sunset").click();
  await expect(page.locator(".watch video")).toHaveAttribute(
    "data-stream",
    /googlevideo/,
  );
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await page.clock.fastForward(5900);
  expect(ids).toHaveLength(1);
  await page.clock.fastForward(300);
  await expect.poll(() => ids.length).toBe(2);
});

test.describe("release 138 · chapter drawer", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  async function setup(page: Page) {
    const { tick } = await fixture(page, "Off");
    const open = () => page.getByLabel("Chapters", { exact: true }).tap();
    await tick(25);
    await open();
    return {
      tick,
      open,
      video: page.locator("video"),
      sheet: page.getByRole("dialog"),
    };
  }
  test("swipe down across the search control dismisses the drawer", async ({
    page,
  }) => {
    const { sheet, video } = await setup(page);
    await sheet.getByRole("button", { name: "Find chapter" }).evaluate((el) => {
      for (const [type, y] of [
        ["touchstart", 80],
        ["touchmove", 220],
        ["touchend", 0],
      ] as const) {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, "touches", {
          value: y ? [{ clientY: y, clientX: 140 }] : [],
        });
        el.dispatchEvent(event);
      }
    });
    await expect(sheet).toHaveCount(0);
    await expect(video).toHaveJSProperty("currentTime", 25);
  });
  test("progress, title filtering and exact timestamp seek", async ({
    page,
  }) => {
    const { tick, sheet, video } = await setup(page);
    const active = sheet.locator('[aria-current="time"]');
    await expect(active).toContainText("0:50 left");
    await sheet.screenshot({
      path: test.info().outputPath("chapter-drawer.png"),
    });
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await tick(75);
    await expect(active).toContainText("Waves");
    await expect(active).toContainText("2:05 left");
    await sheet.getByRole("button", { name: "Find chapter" }).tap();
    const input = sheet.getByLabel("Find chapter");
    await input.fill("stAr");
    await expect(sheet.locator(".chapterEntry")).toHaveCount(1);
    await expect(sheet.locator(".chapterEntry")).toContainText("Start");
    await input.fill("4:00");
    await expect(sheet.getByText("Time outside video")).toBeVisible();
    await input.fill("1:32");
    await expect(sheet.locator(".chapterEntry")).toContainText("Waves");
    await sheet.getByText("Jump to 1:32").tap();
    await expect(video).toHaveJSProperty("currentTime", 92);
  });
  test("navigate boundaries and leave a chapter loop", async ({ page }) => {
    const { tick, open, video, sheet } = await setup(page);
    await expect(sheet.getByLabel("Previous chapter")).toBeDisabled();
    await sheet.getByLabel("Next chapter").tap();
    await expect(video).toHaveJSProperty("currentTime", 75);
    await open();
    await expect(sheet.getByLabel("Next chapter")).toBeDisabled();
    await sheet.getByLabel("Chapter options · Start").tap();
    await sheet.getByText("Repeat chapter").tap();
    await expect(video).toHaveJSProperty("currentTime", 0);
    await expect.poll(() => tick(76)).toBe(0);
    await open();
    await sheet.getByLabel("Next chapter").tap();
    expect(await tick(99)).toBe(99);
    await open();
    await sheet.getByLabel("Previous chapter").tap();
    await expect(video).toHaveJSProperty("currentTime", 0);
  });
  test("save and share a different chapter without seeking", async ({
    page,
  }) => {
    const { open, video, sheet } = await setup(page);
    await sheet.getByLabel("Chapter options · Waves").tap();
    await sheet.getByText("Save moment").tap();
    await expect(sheet.getByLabel("Moment note")).toHaveValue("Waves");
    await sheet.getByRole("button", { name: "Save moment" }).tap();
    await expect(sheet).toHaveCount(0);
    await page.evaluate(() =>
      Object.defineProperty(navigator, "share", {
        value: async ({ url }: ShareData) =>
          (document.body.dataset.shared = url),
      }),
    );
    await open();
    await sheet.getByLabel("Chapter options · Waves").tap();
    await sheet.getByText("Share", { exact: true }).tap();
    await page.getByText("Share at 1:15").tap();
    await expect(page.locator("body")).toHaveAttribute(
      "data-shared",
      "https://youtu.be/abcdefghijk?t=75",
    );
    await expect(video).toHaveJSProperty("currentTime", 25);
  });
});

test.describe("release 139 · saved moments", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  const key = "itube:profile:00000000-0000-4000-8000-000000000001:moments";
  async function setup(page: Page) {
    await fixture(page, "Off", false, "", false);
    await page.evaluate((key) => {
      const video = {
        id: "abcdefghijk",
        title: "Ocean sunset",
        channel: "",
        by: "Blue",
        duration: "3:20",
        progress: 0,
        stats: "",
        short: false,
      };
      localStorage.setItem(
        key,
        JSON.stringify([
          { video, time: 75, note: "Late private", collection: "Study" },
          {
            video: { ...video, id: "12345678901", title: "Lake" },
            time: 25,
            note: "Other",
          },
          { video, time: 12, note: "Early private", collection: "Study" },
        ]),
      );
    }, key);
    const sheet = page.getByRole("dialog");
    const tap = (name: string) =>
      sheet.getByRole("button", { name, exact: true }).tap();
    await page.getByRole("button", { name: "You", exact: true }).tap();
    await page.getByRole("button", { name: "Moments", exact: true }).tap();
    await expect(sheet.locator(".moment")).toHaveCount(3);
    return { sheet, tap };
  }
  test("find and retime without overwriting another moment", async ({
    page,
  }) => {
    const { sheet, tap } = await setup(page);
    await sheet.getByLabel("Find moments").fill("BLUE 1:15 private");
    await expect(sheet.locator(".moment")).toHaveCount(1);
    await tap("Moment options · 1:15");
    await tap("Edit moment");
    await sheet.getByLabel("Timestamp").fill("0:12");
    await expect(sheet.getByRole("alert")).toContainText("already saved");
    await sheet.getByLabel("Timestamp").fill("3:20");
    await expect(
      sheet.getByRole("button", { name: "Save changes" }),
    ).toBeDisabled();
    await sheet.getByLabel("Timestamp").fill("1:16");
    await sheet.getByLabel("Moment note").fill("New note");
    await tap("Save changes");
    await expect(sheet.locator(".moment").first()).toContainText("1:16");
    await sheet.getByText(/New note/).tap();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 76);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:moments"),
      ),
    ).toBeNull();
  });
  test("chronological groups, filtered moves, delete and undo", async ({
    page,
  }) => {
    const { sheet, tap } = await setup(page);
    await tap("By video");
    await expect(sheet.locator(".moment time")).toHaveText([
      "0:12",
      "1:15",
      "0:25",
    ]);
    await sheet.getByLabel("Moment collection").selectOption("Study");
    await tap("Select");
    await tap("Select matches");
    await sheet.getByLabel("Destination collection").fill("Work");
    await expect
      .poll(() => sheet.evaluate((el) => el.scrollWidth <= el.clientWidth))
      .toBe(true);
    await sheet.screenshot({ path: test.info().outputPath("moments.png") });
    await tap("Move selected");
    await expect(
      sheet.locator(".moment").filter({ hasText: "Work" }),
    ).toHaveCount(2);
    await tap("Undo last change");
    await expect(
      sheet.locator(".moment").filter({ hasText: "Study" }),
    ).toHaveCount(2);
    await tap("Select");
    await tap("Select matches");
    await tap("Remove selected");
    await expect(sheet.locator(".moment")).toHaveCount(0);
    await tap("Undo last change");
    await expect(sheet.locator(".moment")).toHaveCount(3);
  });
  test("queue keeps the first visible selected time per video", async ({
    page,
  }) => {
    const { tap } = await setup(page);
    await tap("By video");
    await tap("Select");
    await tap("Select matches");
    await tap("Add to queue · 2");
    await page.getByRole("button", { name: "Home", exact: true }).tap();
    await page.getByLabel("Queue", { exact: true }).tap();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "Ocean sunset",
      "Lake",
    ]);
    await tap("Play next");
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 12);
  });
  test("zero timestamp overrides an existing resume position", async ({
    page,
  }) => {
    const { tap, sheet } = await setup(page);
    await tap("Moment options · 0:12");
    await tap("Edit moment");
    await sheet.getByLabel("Timestamp").fill("0:00");
    await tap("Save changes");
    await page.evaluate(
      (k) =>
        localStorage.setItem(
          k.replace("moments", "pos:abcdefghijk"),
          JSON.stringify({ time: 111, length: 200 }),
        ),
      key,
    );
    await tap("Select");
    await sheet.getByRole("button", { name: /Early private/ }).tap();
    await tap("Add to queue · 1");
    await page.getByRole("button", { name: "Home", exact: true }).tap();
    await page.getByLabel("Queue", { exact: true }).tap();
    await tap("Play next");
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 0);
  });
  test("share a timestamp without the note or collection", async ({ page }) => {
    const { tap } = await setup(page);
    await page.evaluate(() =>
      Object.defineProperty(navigator, "share", {
        value: async (data: ShareData) =>
          (document.body.dataset.shared = JSON.stringify(data)),
      }),
    );
    await tap("Moment options · 1:15");
    await tap("Share");
    await tap("Share at 1:15");
    await expect(page.locator("body")).toHaveAttribute(
      "data-shared",
      JSON.stringify({
        title: "Ocean sunset",
        url: "https://youtu.be/abcdefghijk?t=75",
      }),
    );
  });
  test("failed storage and concurrent edits never report a successful deletion", async ({
    page,
  }) => {
    const { sheet, tap } = await setup(page);
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.endsWith(":moments")) throw new Error("quota");
        original.call(this, k, v);
      };
    });
    await tap("Moment options · 1:15");
    await tap("Delete");
    await expect(sheet.getByRole("alert")).toContainText("Not enough storage");
    await expect(sheet.locator(".moment")).toHaveCount(3);
    await page.evaluate((k) => localStorage.removeItem(k), key);
    await tap("Delete");
    await expect(sheet.getByRole("alert")).toContainText("Moments changed");
    await expect(sheet.locator(".moment")).toHaveCount(0);
  });
});

test.describe("release 140 · sleep controls", () => {
  test.use({
    viewport: { width: 320, height: 680 },
    hasTouch: true,
    timezoneId: "Europe/Berlin",
  });
  async function controls(page: Page) {
    await page.clock.install({ time: new Date("2026-12-26T22:55:00Z") });
    const { tick } = await fixture(page, "Off");
    await tick(34);
    const video = page.locator(".watch video");
    await video.evaluate((v) => {
      v.pause = () => {
        v.dataset.stopped = "yes";
      };
    });
    await page.getByLabel("Playback settings").tap();
    const sheet = page.getByRole("dialog");
    await sheet.getByText("More timer options").tap();
    const button = (name: string) =>
      sheet.getByRole("button", { name, exact: true });
    return {
      tick,
      video,
      sheet,
      button,
      timer: sheet.getByLabel("Sleep timer", { exact: true }),
    };
  }
  for (const mode of [
    "budget",
    "speed",
    "fit",
    "search",
    "adjust",
    "pageshow",
    "seeked",
    "visibilitychange",
  ]) {
    test("release 180 · stop planner " + mode, async ({ page }) => {
      const { sheet, video, button, timer } = await controls(page);
      const status = sheet.locator(".sleepActive");
      if (mode === "search") {
        await button("Chapter").tap();
        await sheet.getByLabel("Find a chapter").fill("wAv");
        const options = sheet.getByLabel("Stop after chapter").locator("option");
        await expect(options).toHaveCount(2);
        await expect(options.last()).toContainText("Waves");
        await expect(options.last()).toContainText("2:46");
        return;
      }
      await button("Time budget").tap();
      const input = sheet.getByLabel("Available minutes (1–720)");
      if (mode === "budget") {
        for (const invalid of ["", "721", "1.5", "0"]) {
          await input.fill(invalid);
          await expect(sheet.getByText("Enter 1–720 minutes")).toBeVisible();
        }
        await input.fill("720");
        await button("Set video stop · 3:20").tap();
        await expect(timer).toHaveValue("-1");
        return;
      }
      await input.fill("1");
      if (mode === "fit") {
        await button("Last chapter that fits · Start · 1:15").tap();
        await expect(status).toContainText("0:41");
        expect(
          await sheet.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        return;
      }
      if (mode === "speed") {
        await video.evaluate((v) => {
          v.playbackRate = 2;
          v.dispatchEvent(new Event("ratechange"));
        });
        await button("Set video stop · 2:34").tap();
        await expect(status).toContainText("1:00 · 2×");
        await video.evaluate((v) => {
          v.playbackRate = 1;
          v.dispatchEvent(new Event("ratechange"));
        });
        await expect(status).toContainText("2:00 · 1×");
        await expect(status).toContainText("2:34");
        return;
      }
      await button("Set video stop · 1:34").tap();
      if (mode === "adjust") {
        await button("−10 s").tap();
        await expect(status).toContainText("1:24");
        await button("+10 s").tap();
        await expect(status).toContainText("1:34");
        await button("Earlier chapter end · 1:15").tap();
        await button("Later chapter end · 3:20").tap();
        await expect(timer).toHaveValue("-1");
        await expect(button("+10 s")).toBeDisabled();
        return;
      }
      await video.evaluate((v, mode) => {
        v.currentTime = 95;
        const target =
          mode === "pageshow" ? window : mode === "seeked" ? v : document;
        target.dispatchEvent(new Event(mode));
      }, mode);
      await expect(video).toHaveAttribute("data-stopped", "yes");
      await expect(timer).toHaveValue("0");
    });
  }
  test("custom duration, adjustment, cancellation and private quick reuse", async ({
    page,
  }) => {
    const { sheet, button, timer } = await controls(page);
    const minutes = sheet.getByLabel("Minutes (1–720)");
    await minutes.fill("721");
    await expect(button("Start timer")).toBeDisabled();
    await minutes.fill("22");
    await button("Start timer").tap();
    await expect(timer).toHaveValue("active");
    await button("+5 min").tap();
    await expect(timer.locator("option:checked")).toContainText("27 min left");
    await button("−5 min").tap();
    await expect(timer.locator("option:checked")).toContainText("22 min left");
    await button("Cancel timer").tap();
    await expect(timer).toHaveValue("0");
    await sheet.getByLabel("Close", { exact: true }).tap();
    await page.getByLabel("Playback settings").tap();
    await sheet.getByText("More timer options").tap();
    await button("Use last duration · 22 min").tap();
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:lastSleepMinutes"),
      ),
    ).toBeNull();
    await expect(timer.locator("option:checked")).toContainText("22 min left");
    await sheet.locator(".sleepActive").scrollIntoViewIfNeeded();
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await sheet.screenshot({ path: test.info().outputPath("sleep.png") });
  });
  test("local stop time crosses midnight and pageshow catches a suspended deadline", async ({
    page,
  }) => {
    const { sheet, button, timer, video } = await controls(page);
    await button("Local time").tap();
    await sheet.getByLabel("Stop time").fill("00:05");
    await sheet
      .locator(".sleepTools")
      .getByRole("button", { name: /^Pause at/ })
      .tap();
    await expect(timer.locator("option:checked")).toContainText("10 min left");
    await page.clock.setSystemTime(new Date("2026-12-26T23:06:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expect(video).toHaveAttribute("data-stopped", "yes");
    await expect(timer).toHaveValue("0");
  });
  test("video position and later chapter boundaries follow playback, not wall time", async ({
    page,
  }) => {
    const { sheet, button, timer, video, tick } = await controls(page);
    await button("Chapter").tap();
    await sheet.getByLabel("Stop after chapter").selectOption("-1");
    await expect(timer).toHaveValue("-1");
    await sheet.getByLabel("Stop after chapter").selectOption("75");
    await expect(timer).toHaveValue("-2");
    await button("Timestamp").tap();
    const field = sheet.getByLabel("Video time", { exact: true });
    for (const value of ["0:15", "0:70", "3:20"]) {
      await field.fill(value);
      await expect(button("Pause at timestamp")).toBeDisabled();
    }
    await field.fill("1:40");
    await button("Pause at timestamp").tap();
    await tick(99);
    await expect(video).not.toHaveAttribute("data-stopped", "yes");
    await tick(101);
    await expect(video).toHaveAttribute("data-stopped", "yes");
    await expect(timer).toHaveValue("0");
  });
  test("late ended events cannot consume the next video after expiry", async ({
    page,
  }) => {
    const { sheet, video, timer } = await controls(page);
    await timer.selectOption("5");
    await sheet.getByLabel("Close", { exact: true }).tap();
    await page.getByLabel("Minimize").tap();
    await page
      .locator("article")
      .filter({ hasText: "Lake" })
      .getByLabel("Video options")
      .tap();
    await page.getByText("Add to queue").tap();
    await page.getByLabel("Expand player").press("Enter");
    await page.clock.setSystemTime(new Date("2026-12-26T23:01:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expect(video).toHaveAttribute("data-stopped", "yes");
    await page.getByLabel("Playback settings").tap();
    await expect(timer).toHaveValue("0");
    await sheet.getByLabel("Close", { exact: true }).tap();
    await video.dispatchEvent("ended");
    await expect(page.locator(".nextQueued")).toContainText("Lake");
  });
  test("a stream lookup completing after expiry cannot restart playback", async ({
    page,
  }) => {
    const { timer, sheet, video } = await controls(page);
    await timer.selectOption("5");
    await sheet.getByLabel("Close", { exact: true }).tap();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let pending = false;
    await page.route("**/relay", async (r) => {
      if (r.request().postDataJSON().url.includes("/player")) {
        pending = true;
        await gate;
      }
      return r.fallback();
    });
    await video.evaluate((v) => {
      v.play = async () => {
        v.dataset.restarted = "yes";
      };
      Object.defineProperty(v, "error", {
        configurable: true,
        value: { code: 4, message: "" },
      });
      v.dispatchEvent(new Event("error"));
      Object.defineProperty(v, "error", { value: null });
    });
    try {
      await expect.poll(() => pending).toBe(true);
      await video.evaluate((v) => {
        delete v.dataset.stopped;
        delete v.dataset.stream;
      });
      await page.clock.setSystemTime(new Date("2026-12-26T23:01:00Z"));
      await page.evaluate(() =>
        document.dispatchEvent(new Event("visibilitychange")),
      );
      await expect(video).toHaveAttribute("data-stopped", "yes");
    } finally {
      release();
    }
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await expect(video).not.toHaveAttribute("data-restarted", "yes");
  });
});

test.describe("release 141 · playback speed", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  async function setup(page: Page) {
    const { tick } = await fixture(page, "Off");
    await tick(20);
    await page.getByLabel("Playback settings").tap();
    const controls = page.locator(".speedControls");
    const button = (name: string) =>
      controls.getByRole("button", { name, exact: true });
    const video = page.locator(".watch video");
    return { tick, controls, button, video };
  }
  test("fine steps, active rate, pitch and automatic reset", async ({
    page,
  }) => {
    const { controls, button, video } = await setup(page);
    await button("Increase speed").tap();
    await expect(video).toHaveJSProperty("playbackRate", 1.05);
    await button("Decrease speed").tap();
    await expect(video).toHaveJSProperty("playbackRate", 1);
    await button("2×").tap();
    await expect(button("Increase speed")).toBeDisabled();
    await video.evaluate((v) => {
      v.playbackRate = 1.5;
      v.dispatchEvent(new Event("ratechange"));
    });
    await expect(controls).toContainText("Current playback rate · 1.5×");
    await button("Automatic · 1×").tap();
    await expect(video).toHaveJSProperty("playbackRate", 1);
    await expect(controls).toContainText("Video preset");
    const pitch = controls.getByRole("switch", { name: "Preserve pitch" });
    if (await video.evaluate((v) => "preservesPitch" in v)) {
      await pitch.uncheck();
      await expect(video).toHaveJSProperty("preservesPitch", false);
    } else await expect(pitch).toHaveCount(0);
  });
  test("fit the remaining video and reject impossible budgets", async ({
    page,
  }) => {
    const { controls, video, button, tick } = await setup(page);
    await controls.getByText("Favorites and timing").tap();
    await expect(controls).toContainText("3:00 left");
    const minutes = controls.getByLabel("Minutes available");
    await minutes.fill("1");
    await expect(controls).toContainText("Even 2× needs more time");
    await minutes.fill("2");
    await button("Fit at 1.5×").tap();
    await expect(video).toHaveJSProperty("playbackRate", 1.5);
    await expect(controls).toContainText("2:00 left");
    await expect(controls).toContainText("1:00 faster than 1×");
    await tick(51);
    await expect(button("Fit at 1.25×")).toBeVisible();
    expect(
      await page
        .getByRole("dialog")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await page
      .getByRole("dialog")
      .screenshot({ path: test.info().outputPath("speed.png") });
  });
  test("an unsupported rate leaves the last working selection available", async ({
    page,
  }) => {
    const { controls, button, video } = await setup(page);
    await video.evaluate((el) => {
      let value = 1;
      Object.defineProperty(el, "playbackRate", {
        get: () => value,
        set: (rate: number) => {
          if (rate > 1.5)
            throw new DOMException("Unsupported", "NotSupportedError");
          value = rate;
        },
      });
    });
    await button("2×").tap();
    await expect(controls.getByRole("alert")).toBeVisible();
    await expect(video).toHaveJSProperty("playbackRate", 1);
    await button("1.5×").tap();
    await expect(controls.getByRole("alert")).toHaveCount(0);
    await expect(video).toHaveJSProperty("playbackRate", 1.5);
  });
  test("speed favorites survive reopening and stay profile scoped", async ({
    page,
  }) => {
    const { controls, button, video } = await setup(page);
    await button("Increase speed").tap();
    await controls.getByText("Favorites and timing").tap();
    await button("Save favorite · 1.05×").tap();
    await button("1×").tap();
    await page.getByLabel("Close", { exact: true }).tap();
    await page.getByLabel("Playback settings").tap();
    await button("Use favorite 1.05×").tap();
    await expect(video).toHaveJSProperty("playbackRate", 1.05);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:speedFavorites"),
      ),
    ).toBeNull();
    await controls.getByText("Favorites and timing").tap();
    await button("Remove favorite · 1.05×").tap();
    await expect(button("Use favorite 1.05×")).toHaveCount(0);
  });
  test("live streams ignore recorded channel speeds and keep them intact", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    const key =
      "itube:profile:00000000-0000-4000-8000-000000000001:channelSpeeds";
    await page.evaluate(
      (k) =>
        localStorage.setItem(
          k,
          JSON.stringify({ UCabcdefghijklmnopqrstuv: 1.75 }),
        ),
      key,
    );
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (
        url.includes("/browse") &&
        JSON.parse(body).browseId === "FEsubscriptions"
      )
        return r.fulfill({
          json: {
            contents: [
              {
                videoRenderer: {
                  title: { simpleText: "Studio live" },
                  videoId: "abcdefghijk",
                  shortBylineText: {
                    runs: [
                      {
                        text: "Blue",
                        navigationEndpoint: {
                          browseEndpoint: {
                            browseId: "UCabcdefghijklmnopqrstuv",
                          },
                        },
                      },
                    ],
                  },
                  thumbnailBadgeViewModel: {
                    text: "LIVE",
                    badgeStyle: "THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE",
                  },
                },
              },
            ],
          },
        });
      return r.fallback();
    });
    await page
      .getByRole("button", { name: "Subscriptions", exact: true })
      .tap();
    await page.getByText("Studio live").tap();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await page.getByLabel("Playback settings").tap();
    await expect(page.locator(".speedControls")).toContainText("Live default");
    await expect(video).toHaveJSProperty("playbackRate", 1);
    await expect(page.getByLabel("Remember for this channel")).toHaveCount(0);
    expect(await page.evaluate((k) => localStorage.getItem(k), key)).toContain(
      "1.75",
    );
  });
});
test.describe("release 143 · captions", () => {
  async function openPair(page: Page) {
    await fixture(page, "Off");
    const v = page.locator(".watch video");
    await v.evaluate((e: HTMLVideoElement) => {
      e.addTextTrack("subtitles", "English", "en-US");
      const second = e.addTextTrack("captions", "Deutsch", "de-AT");
      Object.defineProperty(second, "activeCues", {
        get: () => [new VTTCue(0, 20, "Guten Morgen")],
      });
      e.dispatchEvent(new Event("loadedmetadata"));
    });
    await page.getByLabel("Playback settings").click();
    await page.getByText("Caption preferences").click();
    await page.getByLabel("Preferred language").selectOption("en");
    await page.getByLabel("Second caption language").selectOption("de");
    return v;
  }
  test("resolve regional variants and swap without showing two native tracks", async ({
    page,
  }) => {
    const v = await openPair(page);
    const status = page.locator(".captionStatus");
    await expect(status).toContainText("EN-US");
    await expect(status).toContainText("DE-AT");
    await expect(page.locator(".secondSubtitle")).toHaveText("Guten Morgen");
    await page.getByRole("button", { name: "Swap caption languages" }).click();
    await expect(page.getByLabel("Preferred language")).toHaveValue("de-AT");
    await expect(page.getByLabel("Second caption language")).toHaveValue(
      "en-US",
    );
    await expect
      .poll(() =>
        v.evaluate((e: HTMLVideoElement) =>
          Array.from(e.textTracks).map((t) => t.mode),
        ),
      )
      .toEqual(["hidden", "showing"]);
    await expect(page.locator(".secondSubtitle")).toHaveCount(0);
  });
  test("preview, adjust and reset styles without losing languages", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const v = await openPair(page);
    await page.getByLabel("Caption position").selectOption("top");
    const overlay = page.locator(".secondSubtitle");
    await expect.poll(() => overlay.evaluate((e) => e.style.bottom)).toBe("18%");
    await page.getByLabel("Second line position").selectOption("upper");
    await expect.poll(() => overlay.evaluate((e) => e.style.top)).toBe("24%");
    await page.getByRole("button", { name: "Large print" }).click();
    await expect(overlay).toHaveCSS("font-size", "24px");
    await page.getByRole("button", { name: "Clear view" }).click();
    await expect(v).toHaveAttribute("data-cc-edge", "");
    await page.getByLabel("Caption color").selectOption("cyan");
    await page.getByLabel("Text edge").selectOption("shadow");
    await expect(page.locator(".captionSample span")).toHaveCSS(
      "color",
      "rgb(0, 255, 255)",
    );
    await expect(overlay).toHaveCSS("color", "rgb(0, 255, 255)");
    await page.getByRole("button", { name: "Reset style" }).click();
    await expect(v).not.toHaveAttribute("data-cc-ink", "");
    await expect(v).not.toHaveAttribute("data-cc-edge", "");
    await expect(page.getByLabel("Second caption language")).toHaveValue("de");
    await expect(page.getByLabel("Preferred language")).toHaveValue("en");
    await expect(page.getByLabel("Show captions")).toBeChecked();
  });
  test("missing track is reported and disabling the second line respects captions off", async ({
    page,
  }) => {
    await openPair(page);
    await page.getByLabel("Second caption language").selectOption("fr");
    await expect(page.locator(".captionStatus")).toContainText(
      "Second track unavailable",
    );
    await expect(page.locator(".secondSubtitle")).toHaveCount(0);
    await page.getByLabel("Show captions").uncheck();
    await page.getByLabel("Second caption language").selectOption("");
    await expect(page.getByLabel("Show captions")).not.toBeChecked();
  });
  test("keep an unavailable saved regional preference until a matching track arrives", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:captions",
        JSON.stringify({
          language: "de",
          second: "pt-BR",
          visible: true,
          background: "",
          size: "",
        }),
      ),
    );
    await fixture(page, "Off");
    await page.getByLabel("Playback settings").click();
    await page.getByText("Caption preferences").click();
    await expect(page.getByLabel("Second caption language")).toHaveValue(
      "pt-BR",
    );
    await expect(page.locator(".captionStatus")).toContainText(
      "No caption tracks",
    );
    await page.locator(".watch video").evaluate((e: HTMLVideoElement) => {
      e.addTextTrack("subtitles", "Deutsch", "de");
      e.addTextTrack("captions", "Português", "pt-PT");
    });
    await expect(page.locator(".captionStatus")).toContainText("PT-PT");
    await expect(page.getByLabel("Second caption language")).toHaveValue(
      "pt-BR",
    );
  });
});
test.describe("release 144 · continue watching", () => {
  async function show(page: Page) {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(() => {
      const k = "itube:profile:00000000-0000-4000-8000-000000000001:";
      localStorage.setItem(
        k + "speedPresets",
        JSON.stringify({ regular: 2, long: 1, short: 1 }),
      );
      localStorage.setItem(
        k + "pos:abcdefghijk",
        JSON.stringify({ time: 80, length: 200 }),
      );
      localStorage.setItem(
        "itube:profile:guest:pos:abcdefghijk",
        JSON.stringify({ time: 112, length: 200 }),
      );
    });
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (!url.includes("/browse") || JSON.parse(body).browseId !== "FEhistory")
        return r.fallback();
      return r.fulfill({
        json: {
          contents: Array.from({ length: 16 }, (_, i) => ({
            videoRenderer: {
              videoId: i === 0 ? "abcdefghijk" : String(i).padStart(11, "0"),
              title: { simpleText: "Film " + i },
              ownerText: { simpleText: i < 2 ? "Ocean" : "Town" },
              lengthText: { simpleText: i === 1 ? "20:00" : "3:20" },
              percentDurationWatched:
                i === 2 ? 2 : i === 3 ? 96 : i === 4 ? 80 : 30,
            },
          })),
        },
      });
    });
    await page.getByRole("button", { name: "History", exact: true }).click();
    const shelf = page.getByRole("region", { name: "Continue watching" });
    await expect(shelf.locator(".historyStrip button")).toHaveCount(12);
    await expect(shelf.locator(".historyStrip b").first()).toHaveText(
      "1:00 left",
    );
    await shelf.getByLabel("Browse unfinished videos").click();
    return page.getByRole("dialog", { name: "Continue watching" });
  }
  for (const queue of [true, false])
    test(
      "release 155 · compare and " +
        (queue ? "queue" : "play") +
        " the history estimate",
      async ({ page }) => {
        const d = await show(page);
        const item = d.locator(".resumeItem").first();
        await item.getByText("Resume options").click();
        await expect(item.locator(".resumePoints")).toContainText(
          "This device · 1:20",
        );
        await item.getByLabel("Rewind before starting").selectOption("10");
        await expect(item.locator(".resumePoints")).toContainText(
          "History estimate · 1:00",
        );
        if (queue) {
          await item.getByLabel("Queue at 0:50").click();
          await page.getByRole("button", { name: "Home", exact: true }).click();
          await page.getByLabel("Queue", { exact: true }).click();
          await expect(page.locator(".queueItem")).toContainText(
            "Fixed start · 0:50",
          );
        } else {
          await item.getByText("History estimate · 1:00").click();
          const v = page.locator(".watch video");
          await expect(v).toHaveAttribute("data-stream", /googlevideo/);
          await v.dispatchEvent("loadedmetadata");
          await expect(v).toHaveJSProperty("currentTime", 50);
        }
      },
    );
  test("find loaded entries beyond the shelf and exclude both restart boundaries", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const d = await show(page);
    await expect(d.locator(".resumeItem")).toHaveCount(14);
    await expect(d.getByText("Film 2", { exact: true })).toHaveCount(0);
    await expect(d.getByText("Film 3", { exact: true })).toHaveCount(0);
    await d.getByLabel("Search unfinished videos").fill("film 15");
    await expect(d.locator(".resumeItem strong")).toHaveText(["Film 15"]);
    await d.getByLabel("Search unfinished videos").fill("ocean");
    await d.getByLabel("Time per video").selectOption("5");
    await expect(d.locator(".resumeItem strong")).toHaveText(["Film 0"]);
    await expect(d.locator(".resumeItem")).toContainText("This device · 1:20");
    expect(await d.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  });
  for (const [label, time] of [
    ["Back 30s", 50],
    ["Start over", 0],
  ] as const)
    test(
      label +
        " uses an explicit start without changing the saved point beforehand",
      async ({ page }) => {
        const d = await show(page);
        await d
          .locator(".resumeItem")
          .first()
          .getByRole("button", { name: label })
          .click();
        const v = page.locator(".watch video");
        await expect(v).toHaveAttribute("data-stream", /googlevideo/);
        await v.dispatchEvent("loadedmetadata");
        await expect(v).toHaveJSProperty("currentTime", time);
      },
    );
  test("sort, filter and append matches without replaying or duplicating entries", async ({
    page,
  }) => {
    const d = await show(page);
    await d.getByLabel("Order unfinished videos").selectOption("short");
    await expect(d.locator(".resumeItem strong").first()).toHaveText("Film 4");
    await d.getByLabel("Order unfinished videos").selectOption("progress");
    await expect(d.locator(".resumeItem strong").first()).toHaveText("Film 4");
    await d.getByLabel("Search unfinished videos").fill("Ocean");
    await d.getByLabel("Time per video").selectOption("5");
    await d.getByText("Queue matches · 1").click();
    await page.getByLabel("Browse unfinished videos").click();
    await d.getByLabel("Search unfinished videos").fill("Ocean");
    await d.getByText("Queue matches · 2").click();
    await expect(page.locator(".watch video")).toHaveCount(0);
    await page.getByRole("button", { name: "Home", exact: true }).click();
    await page.getByLabel("Queue", { exact: true }).click();
    await expect(page.locator(".queueItem strong")).toHaveText([
      "Film 0",
      "Film 1",
    ]);
  });
});
test.describe("release 146 · mini controls", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  async function panel(page: Page) {
    await page.getByLabel("Mini-player controls", { exact: true }).tap();
    const sheet = page.getByRole("dialog", { name: "Mini-player controls" });
    await expect(sheet).toBeVisible();
    return sheet;
  }
  test("release 176 · placement, sizing and accessible restore", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    await fixture(page, "Off", true);
    const original = await page.locator("video").elementHandle();
    await page.getByLabel("Minimize").tap();
    const dock = page.locator(".mini .dock");
    const place = async (name: string) => {
      const sheet = await panel(page);
      await sheet.getByText("Position and size").tap();
      expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
        true,
      );
      await sheet.getByRole("button", { name, exact: true }).tap();
      await expect(sheet).toHaveCount(0);
    };
    await place("Top left");
    const box = async () => (await dock.boundingBox())!;
    expect((await box()).x).toBeLessThan(20);
    expect((await box()).y).toBeLessThan(50);
    const width = (await box()).width;
    await place("Medium");
    expect((await box()).width).toBeGreaterThan(width + 10);
    await place("Tuck right");
    await page
      .getByLabel("Show player", { exact: true })
      .evaluate((el: HTMLElement) => el.click());
    await expect(dock).toHaveCSS("transform", "none");
    await expect(page.getByLabel("Close player")).toBeVisible();
    await place("Reset layout");
    expect((await box()).y).toBeGreaterThan(400);
    expect((await box()).width).toBeCloseTo(width);
    expect(
      await original!.evaluate(
        (v) => v === document.querySelector(".mini video"),
      ),
    ).toBe(true);
  });
  test("release 176 · chapter actions and undo", async ({ page }) => {
    const { tick } = await fixture(page, "Off", true);
    await tick(50);
    await page.getByLabel("Minimize").tap();
    const sheet = await panel(page);
    await expect(sheet).toContainText("0:25 left in chapter");
    await sheet.getByText("Next chapter", { exact: true }).tap();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 75);
    await sheet.getByText("Undo seek · 0:50").tap();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 50);
    await sheet.getByText("Restart chapter").tap();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 0);
  });
  test("release 176 · interrupted drag and missing final move", async ({
    page,
  }) => {
    await fixture(page, "Off");
    await page.getByLabel("Minimize").tap();
    const dock = page.locator(".mini .dock");
    await expect(dock).toHaveCSS("transform", "none");
    await dock.evaluate((el) => {
      const target = el.querySelector(".expand")!;
      Object.defineProperty(el, "setPointerCapture", { value: () => {} });
      function send(type: string, pointerId: number, clientY: number) {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId,
            button: 0,
            clientX: 280,
            clientY,
          }),
        );
      }
      send("pointerdown", 1, 720);
      window.dispatchEvent(new Event("resize"));
      send("pointerdown", 2, 720);
      send("pointerup", 2, 150);
    });
    await expect.poll(async () => (await dock.boundingBox())!.y).toBeLessThan(50);
  });
  test("minimizing paints progress immediately, seeks by step and chapter, and retains the player", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const { tick } = await fixture(page, "Off", true);
    await tick(50);
    const original = await page.locator("video").elementHandle();
    await page.getByLabel("Minimize").tap();
    const bar = page.locator(".miniBar");
    await expect.poll(() => bar.evaluate((e) => e.style.width)).toBe("25%");
    const sheet = await panel(page);
    await expect(sheet.locator(".miniTimes")).toContainText("0:50 / 3:20");
    await sheet.getByLabel("Seek backward").tap();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 40);
    await sheet.getByLabel("Seek forward").tap();
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 50);
    await sheet.getByLabel("Jump to chapter").selectOption("75");
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 75);
    await sheet.getByRole("slider").fill("101");
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 101);
    expect(await sheet.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(
      true,
    );
    await sheet.getByLabel("Close", { exact: true }).tap();
    expect(
      await original!.evaluate(
        (v) => v === document.querySelector(".mini video"),
      ),
    ).toBe(true);
  });
  test("mini retry restores the checkpoint after a reset clock", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off");
    const v = page.locator("video");
    await tick(61);
    await tick(63);
    await page.getByLabel("Minimize").tap();
    await tick(0);
    await v.dispatchEvent("error");
    await page
      .locator(".mini")
      .getByRole("button", { name: "Retry", exact: true })
      .tap();
    await expect
      .poll(async () => {
        await v.dispatchEvent("loadedmetadata");
        return v.getAttribute("data-time");
      })
      .toBe("63");
    await expect(page.locator(".mini video")).toHaveCount(1);
  });
  test("audio-only progress ignores video clock events", async ({ page }) => {
    await fixture(page, "Off");
    await page.getByLabel("Playback settings").tap();
    await page.getByText("Listen in background").tap();
    await expect(page.locator(".watch")).toHaveAttribute("data-audio", "true");
    await page.getByLabel("Minimize").tap();
    for (const [name, time] of [
      ["audio", 100],
      ["video", 10],
    ] as const)
      await page.locator(name).evaluate((v: HTMLMediaElement, t) => {
        v.currentTime = t;
        v.dispatchEvent(new Event("timeupdate"));
      }, time);
    await expect
      .poll(() => page.locator(".miniBar").evaluate((e) => e.style.width))
      .toBe("50%");
    const d = await panel(page);
    await d.getByLabel("Seek forward").tap();
    await expect(page.locator("audio")).toHaveJSProperty("currentTime", 110);
    await expect(page.locator("video")).toHaveJSProperty("currentTime", 10);
  });
  test("the PiP action uses the existing video and survives refusal", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.assign(HTMLVideoElement.prototype, {
        webkitSupportsPresentationMode: () => true,
        webkitSetPresentationMode(this: HTMLVideoElement, mode: string) {
          this.dataset.requested = mode;
          throw new DOMException("Unavailable", "NotAllowedError");
        },
      });
    });
    const { tick } = await fixture(page, "Off");
    await tick(32);
    await page.getByLabel("Minimize").tap();
    const sheet = await panel(page);
    await sheet.getByText("Start Picture in Picture").tap();
    await expect(page.locator(".mini video")).toHaveAttribute(
      "data-requested",
      "picture-in-picture",
    );
    await expect(page.locator(".mini video")).toHaveJSProperty(
      "currentTime",
      32,
    );
    await expect(
      page.getByText(/Picture in Picture unavailable/),
    ).toBeVisible();
  });
  test("queued next and previous stay minimized", async ({ page }) => {
    await fixture(page, "Off");
    await page.getByLabel("Minimize").tap();
    await page
      .locator("article")
      .filter({ hasText: "Lake" })
      .getByLabel("Video options")
      .tap();
    await page.getByText("Add to queue").tap();
    const sheet = await panel(page);
    await expect(sheet.locator(".miniNext")).toContainText("Lake");
    await sheet.getByLabel("Next video", { exact: true }).tap();
    await expect(sheet).toHaveCount(0);
    await panel(page);
    await expect(sheet.locator(".miniControls > strong")).toHaveText("Lake");
    await page.locator(".mini video").evaluate((el: HTMLVideoElement) => {
      el.currentTime = 80;
      el.dispatchEvent(new Event("timeupdate"));
    });
    await expect
      .poll(() => page.locator(".miniBar").evaluate((e) => e.style.width))
      .toBe("40%");
    await sheet.getByLabel("Previous video", { exact: true }).tap();
    await panel(page);
    await expect(sheet.locator(".miniControls > strong")).toHaveText(
      "Ocean sunset",
    );
    await sheet.getByRole("button", { name: "Queue", exact: true }).tap();
    await expect(page.getByRole("dialog", { name: "Queue" })).toBeVisible();
  });
});
test.describe("release 147 · Shorts library", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  async function openLibrary(page: Page) {
    await page.addInitScript((p) => {
      const clips = ["abcdefghijk", "12345678901", "00000000000"].map(
        (id, i) => ({
          id,
          title: ["Ocean sun", "Earth", "Ocean moon"][i],
          short: true,
          by: ["Blue", "Green", "Amber"][i],
          duration: "0:20",
          progress: 0,
          stats: "",
          channel: "",
        }),
      );
      localStorage.setItem(p + "clipHistory", JSON.stringify(clips));
      localStorage.setItem(p + "clipFavorites", JSON.stringify([clips[2]]));
      localStorage.setItem(p + "recentShorts", JSON.stringify([clips[1].id]));
      localStorage.setItem(
        "itube:profile:guest:clipHistory",
        JSON.stringify([{ ...clips[1], title: "Private guest clip" }]),
      );
    }, prefix);
    await fixture(page, "Off", false, "", false);
    await page.getByRole("button", { name: "You", exact: true }).tap();
    await page
      .getByRole("button", { name: "Shorts library", exact: true })
      .tap();
    const lib = page.locator(".clipLibrary");
    await expect(lib.locator(".miniRow")).toHaveCount(3);
    return lib;
  }
  for (const mode of [
    "play",
    "start",
    "end",
    "remove",
    "move",
    "copy",
    "quota",
    "conflict",
  ]) {
    test("release 179 · organize clips " + mode, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 680 });
      const lib = await openLibrary(page);
      const b = (name: string) => lib.getByRole("button", { name, exact: true });
      const lists = lib.locator(".clipLists");
      await b("Select").tap();
      await lib.locator(".clipGrid").getByText("Ocean sun").tap();
      await lists.locator("summary").tap();
      await lists.getByLabel("List name").fill("Target");
      await b("Create list · 1").tap();
      await b("Select").tap();
      await b("Select all").tap();
      await lists.getByLabel("List name").fill("Source");
      await b("Create list · 3").tap();
      const rows = lists.locator(".clipListRows>div");
      const original = await rows.allTextContents();
      await b("Organize clips").tap();
      await b("Select matches · 3").tap();
      await expect(b("Remove selected")).toBeDisabled();
      await lists.getByLabel("Find clips").fill("oCeAn");
      await expect(b("Clear selection · 0")).toBeDisabled();
      await rows.last().locator("button").tap();
      await rows.first().locator("button").tap();
      const oceans = await rows.allTextContents();
      const expected = original.filter((x) => x.includes("Ocean"));
      expect(oceans.map((x) => x.replace("✓", ""))).toEqual(expected);
      if (mode === "play") {
        await lists.locator(".clipEditor").getByText("Play selection").tap();
        await expect(page.locator(".reel .stage")).toHaveAttribute(
          "data-clip",
          expected[0].includes("sun")
            ? "abcdefghijk"
            : "00000000000",
        );
        return;
      }
      if (mode === "start" || mode === "end" || mode === "remove") {
        await b(mode === "remove" ? "Remove selected" : "Move to " + mode).tap();
        const rest = original.filter((x) => !x.includes("Ocean"));
        expect(await rows.allTextContents()).toEqual(
          mode === "remove"
            ? rest
            : mode === "start"
              ? [...expected, ...rest]
              : [...rest, ...expected],
        );
      } else {
        await lists
          .getByLabel("Destination list")
          .selectOption({ label: "Target" });
        await expect(lists.getByText("Already in destination · 1")).toBeVisible();
        expect(
          await lib.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        if (mode === "quota")
          await page.evaluate(() => {
            const write = Storage.prototype.setItem;
            Storage.prototype.setItem = function (k, v) {
              if (k.endsWith(":clipLists")) throw new Error("quota");
              write.call(this, k, v);
            };
          });
        if (mode === "conflict")
          await page.evaluate(
            (p) => localStorage.removeItem(p + "clipLists"),
            prefix,
          );
        await b(mode === "copy" ? "Copy missing · 1" : "Move selected · 2").tap();
        if (mode === "quota" || mode === "conflict") {
          await expect(lists.getByRole("status")).toContainText(
            mode === "quota" ? "Could not save" : "Library changed",
          );
          await expect(b("Clear selection · 2")).toBeEnabled();
          return;
        }
        await expect(rows).toHaveCount(mode === "copy" ? 3 : 1);
        await lists
          .getByLabel("Shorts list", { exact: true })
          .selectOption({ label: "Target · 2" });
        await expect(rows.last()).toContainText("Ocean moon");
      }
      await b("Undo list change").tap();
      expect(await rows.allTextContents()).toEqual(original);
      await expect(
        lists.locator("option").filter({ hasText: "Target · 1" }),
      ).toHaveCount(1);
    });
  }
  for (const mode of ["play", "manage", "quota", "conflict", "selection"]) {
    test("release 177 · Shorts lists " + mode, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 680 });
      const lib = await openLibrary(page);
      const button = (name: string) =>
        lib.getByRole("button", { name, exact: true });
      const lists = lib.locator(".clipLists");
      const grid = lib.locator(".clipGrid");
      await button("Select").tap();
      await grid.getByText("Earth").tap();
      await grid.getByText("Ocean sun").tap();
      if (mode === "selection") {
        await button("Play selection").tap();
        await expect(page.locator(".reel .stage")).toHaveAttribute(
          "data-clip",
          "12345678901",
        );
        return;
      }
      await lists.locator("summary").tap();
      await lists.getByLabel("List name").fill("Weekend");
      if (mode === "quota")
        await page.evaluate(() => {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) {
            if (k.endsWith(":clipLists")) throw new Error("quota");
            original.call(this, k, v);
          };
        });
      await button("Create list · 2").tap();
      if (mode === "quota") {
        await expect(lists.getByRole("status")).toContainText("Could not save");
        await expect(grid.locator("[aria-pressed=true]")).toHaveCount(2);
        return;
      }
      const rows = lists.locator(".clipListRows>div");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("Earth");
      expect(
        await lib.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
      if (mode === "conflict") {
        await page.evaluate(
          (p) => localStorage.removeItem(p + "clipLists"),
          prefix,
        );
        await button("Delete list").tap();
        await expect(lists.getByRole("status")).toContainText("Library changed");
        return;
      }
      if (mode === "play") {
        await button("Play from here · Ocean sun").tap();
        await expect(page.locator(".reel .stage")).toHaveAttribute(
          "data-clip",
          "abcdefghijk",
        );
        await page.mouse.move(160, 450);
        await page.mouse.down();
        await page.mouse.move(160, 180, { steps: 8 });
        await page.mouse.up();
        await expect(page.getByText("End of selected Shorts")).toBeVisible();
        return;
      }
      await button("Select").tap();
      await button("Select all").tap();
      await button("Append missing · 1").tap();
      await expect(rows).toHaveCount(3);
      await button("Move up · Ocean moon").tap();
      await expect(rows.nth(1)).toContainText("Ocean moon");
      await button("Remove · Earth").tap();
      await expect(rows).toHaveCount(2);
      await button("Undo list change").tap();
      await expect(rows).toHaveCount(3);
      await lists.getByLabel("List name").fill("Trip");
      await button("Rename list").tap();
      await lists.getByRole("searchbox").fill("Amber");
      await lists.getByRole("combobox").selectOption({ label: "Trip · 3" });
      await button("Delete list").tap();
      await expect(rows).toHaveCount(0);
      await button("Undo list change").tap();
      await expect(rows).toHaveCount(3);
      await button("Clear local Shorts history").tap();
      await expect(rows).toHaveCount(3);
      expect(
        await page.evaluate(() =>
          localStorage.getItem("itube:profile:guest:clipLists"),
        ),
      ).toBeNull();
    });
  }
  test("gallery searches, orders and changes only visible clips with undo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const lib = await openLibrary(page);
    const btn = (name: string) =>
      lib.getByRole("button", { name, exact: true });
    const titles = lib.locator("strong");
    const poster = lib.locator(".clipPoster").first();
    await expect(poster).toBeVisible();
    expect(await poster.evaluate((el) => {
      const img = el.querySelector("img");
      return !img || (img.clientWidth === el.clientWidth && img.clientHeight === el.clientHeight);
    })).toBe(true);
    expect(
      await lib.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await lib.getByLabel("Sort Shorts").selectOption("Channel");
    await expect(titles).toHaveText(["Ocean moon", "Ocean sun", "Earth"]);
    await lib.getByRole("searchbox").fill("BLUE");
    await expect(titles).toHaveText(["Ocean sun"]);
    await lib.getByRole("searchbox").fill("ocean");
    await btn("Select").tap();
    await btn("Select all").tap();
    await btn("Add to favorites").tap();
    await btn("Favorites").tap();
    await expect(titles).toHaveCount(2);
    await btn("Undo").tap();
    await expect(titles).toHaveText(["Ocean moon"]);
    await btn("Shorts history").tap();
    await lib.getByLabel("Filter Shorts").selectOption("Not in favorites");
    await btn("Select").tap();
    await btn("Select all").tap();
    await btn("Remove from local history").tap();
    await expect(titles).toHaveCount(0);
    await btn("Undo").tap();
    await expect(titles).toHaveCount(2);
    await lib.getByLabel("Filter Shorts").selectOption("All");
    await btn("Clear local Shorts history").tap();
    await expect(titles).toHaveCount(0);
    await btn("Undo").tap();
    await expect(titles).toHaveCount(3);
    await btn("Favorites").tap();
    await btn("Select").tap();
    await titles.first().tap();
    await btn("Remove from favorites").tap();
    await expect(titles).toHaveCount(0);
    await btn("Undo").tap();
    await expect(titles).toHaveCount(1);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:clipHistory"),
      ),
    ).toContain("Private guest clip");
  });
  test("local order survives recent ranking and stops at the last Short", async ({
    page,
  }) => {
    const lib = await openLibrary(page);
    let calls = 0;
    page.on("request", (r) => {
      if (r.postData()?.includes("reel_watch_sequence")) calls++;
    });
    await lib.getByLabel("Sort Shorts").selectOption("Oldest");
    await lib.getByText("Play all", { exact: false }).tap();
    await expect(lib).toHaveCount(0);
    const stage = page.locator(".reel .stage");
    for (const id of ["00000000000", "12345678901", "abcdefghijk"]) {
      await expect(stage).toHaveAttribute("data-clip", id);
      await expect(page.locator(".reel video")).toHaveAttribute(
        "data-stream",
        /googlevideo/,
      );
      await page.mouse.move(160, 450);
      await page.mouse.down();
      await page.mouse.move(160, 180, { steps: 8 });
      await page.mouse.up();
    }
    await expect(page.getByText("End of selected Shorts")).toBeVisible();
    expect(calls).toBe(0);
  });
  test("shuffle respects the search and storage failures never report success", async ({
    page,
  }) => {
    const lib = await openLibrary(page);
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.endsWith(":clipHistory")) throw new Error("quota");
        save.call(this, k, v);
      };
    });
    await lib.getByText("Clear local Shorts history").tap();
    await expect(lib.getByRole("alert")).toContainText("Could not save");
    await expect(lib.locator(".miniRow")).toHaveCount(3);
    await lib.getByRole("searchbox").fill("Ocean");
    await lib.getByText("Shuffle").tap();
    await expect(page.locator(".reel .stage")).toHaveAttribute(
      "data-clip",
      /^(abcdefghijk|00000000000)$/,
    );
  });
});
test.describe("release 148 · transcript library", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  async function library(page: Page) {
    await page.addInitScript((p) => {
      const video = {
        id: "abcdefghijk",
        title: "Ocean waves",
        by: "Blue",
        duration: "4:00",
        progress: 0,
        stats: "",
        channel: "",
      };
      const lines = Array.from({ length: 28 }, (_, i) => ({
        start: i * 5,
        end: i * 5 + 5,
        text: ["Opening", "Café at", "the beach", "Closing"][i] || "Study " + i,
      }));
      localStorage.setItem(
        p + "transcriptIndex",
        JSON.stringify([
          { video, lines },
          {
            video: { ...video, id: "12345678901", title: "Another film", by: "Red" },
            lines: [lines[0], { ...lines[0], start: 5, end: 10 }],
          },
        ]),
      );
      localStorage.setItem(
        "itube:profile:guest:transcriptIndex",
        JSON.stringify([{ video: { ...video, title: "Private clip" }, lines }]),
      );
    }, prefix);
    await fixture(page, "Off", false, "", false);
    await page.getByRole("button", { name: "You", exact: true }).tap();
    await page.getByRole("button", { name: "Transcripts", exact: true }).tap();
    const lib = page.locator(".transcriptShelf");
    await expect(lib.locator(".indexCard")).toHaveCount(2);
    return lib;
  }
  test("release 174 · filter, rank and reset indexed captions", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const lib = await library(page);
    const search = lib.getByRole("searchbox");
    await lib.locator("summary").tap();
    await search.fill("open");
    await lib.getByText("Whole words").tap();
    await expect(lib.getByText("No matching lines")).toBeVisible();
    await search.fill("opening");
    await lib.getByText("Most matches").tap();
    await expect(lib.locator(".indexTitle").first()).toContainText(
      "Another film",
    );
    await lib.getByLabel("Channel", { exact: true }).selectOption("Blue");
    await expect(lib.locator(".indexCard")).toHaveCount(1);
    await search.fill("study");
    await lib.getByLabel("From time").fill("0:25");
    await lib.getByLabel("Before time").fill("0:20");
    await expect(lib.getByRole("alert")).toBeVisible();
    await lib.getByLabel("Before time").fill("0:30");
    await expect(lib.locator(".indexLine")).toHaveCount(1);
    await expect(lib.locator(".indexLine")).toContainText("Study 5");
    expect(
      await lib.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await lib.getByText("Reset options").tap();
    await expect(lib.locator(".indexLine")).toHaveCount(20);
  });
  for (const action of ["play", "queue"])
    test("release 174 · context and lead-in " + action, async ({ page }) => {
      const lib = await library(page);
      await lib.locator("summary").tap();
      await lib.getByLabel("Context lines per side").selectOption("2");
      await lib
        .getByLabel("Start before passage")
        .selectOption(action === "play" ? "10" : "3");
      await lib.getByRole("searchbox").fill("cafe at the");
      await lib.getByLabel(/Passage options/).tap();
      await expect(lib.locator(".indexActions")).toContainText("Study 4");
      if (action === "queue") {
        await lib.getByText("Queue passage · 0:02").tap();
        await page
          .getByRole("dialog")
          .getByRole("button", { name: "Close", exact: true })
          .click();
        await page.getByRole("button", { name: "Queue", exact: true }).click();
        await expect(
          page.locator(".queueItem").filter({ hasText: "Ocean waves" }),
        ).toContainText("Fixed start · 0:02");
      } else {
        await lib.getByText("Café at the beach").tap();
        const media = page.locator(".watch video");
        await expect(media).toHaveAttribute("data-stream", /googlevideo/);
        await media.dispatchEvent("loadedmetadata");
        await expect(media).toHaveJSProperty("currentTime", 0);
      }
    });
  test("cross-caption search shows context and seeks from the start of the phrase", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const lib = await library(page);
    await lib.getByRole("searchbox").fill("CAFE   at the");
    await expect(lib.locator(".indexCard")).toHaveCount(1);
    await lib.getByLabel(/Passage options/).tap();
    await expect(lib.locator(".indexActions")).toContainText("Opening");
    await expect(lib.locator(".indexActions")).toContainText("Closing");
    expect(
      await lib.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    await lib.getByText("Café at the beach").tap();
    await expect(lib).toHaveCount(0);
    const media = page.locator(".watch video");
    await expect(media).toHaveAttribute("data-stream", /googlevideo/);
    await media.dispatchEvent("loadedmetadata");
    await expect(media).toHaveJSProperty("currentTime", 5);
  });
  test("browse, scope, page beyond twenty results and undo removal", async ({
    page,
  }) => {
    const lib = await library(page);
    await lib.getByRole("button", { name: /Ocean waves/ }).tap();
    await expect(lib.locator(".indexLine")).toHaveCount(20);
    await lib.getByRole("searchbox").fill("study");
    await lib.getByText(/More lines/).tap();
    await expect(lib.getByText("Study 27")).toBeVisible();
    await lib.getByLabel("Search within video").selectOption("12345678901");
    await expect(lib.getByText("No matching lines")).toBeVisible();
    await lib.getByRole("searchbox").fill("");
    await lib.getByText("Forget transcript").tap();
    await expect(lib.locator(".indexCard")).toHaveCount(1);
    await lib.getByText("Undo").tap();
    await expect(lib.locator(".indexCard")).toHaveCount(2);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:transcriptIndex"),
      ),
    ).toContain("Private clip");
  });
  test("save once, copy a clean link and recover when clipboard and storage are blocked", async ({
    page,
  }) => {
    const lib = await library(page);
    await lib.getByRole("searchbox").fill("at the");
    await lib.getByLabel(/Passage options/).tap();
    await lib.getByText("Save moment", { exact: true }).tap();
    await lib.getByText("Save moment", { exact: true }).tap();
    await expect(lib.getByText("Moment already saved here")).toBeVisible();
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "moments")!),
        prefix,
      ),
    ).toEqual([
      expect.objectContaining({ time: 5, note: "Café at the beach" }),
    ]);
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (s: string) => {
            document.body.dataset.link = s;
          },
        },
      });
    });
    await lib.getByText("Copy timed link").tap();
    await expect(page.locator("body")).toHaveAttribute(
      "data-link",
      "https://youtu.be/abcdefghijk?t=5",
    );
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: undefined });
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k.endsWith(":transcriptIndex")) throw new Error("quota");
        save.call(this, k, v);
      };
    });
    await lib.getByText("Copy timed link").tap();
    await expect(lib.getByLabel("Timed link", { exact: true })).toHaveValue(
      "https://youtu.be/abcdefghijk?t=5",
    );
    await lib.getByText("Forget transcript").tap();
    await expect(lib.getByRole("alert")).toBeVisible();
    await expect(lib.locator(".indexCard")).toHaveCount(1);
  });
});
test.describe("release 149 · queue starts", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  async function editor(page: Page) {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.addInitScript((p) => {
      const video = { id: "11111111111", title: "Two" };
      localStorage.setItem(
        p + "pos:" + video.id,
        JSON.stringify({ time: 82, length: 480 }),
      );
      localStorage.setItem(
        p + "moments",
        JSON.stringify([{ video, time: 121, note: "Wave" }]),
      );
      localStorage.setItem(
        "itube:profile:guest:moments",
        JSON.stringify([{ video, time: 92, note: "Other profile" }]),
      );
    }, prefix);
    await openPlaylistQueue(page, ["One", "Two", "Three"]);
    await page.getByText("Queue start times", { exact: true }).tap();
    const form = page.locator(".startForm");
    await expect(form).toBeVisible();
    return form;
  }
  test("validate times, nudge, plan remaining time and play at the chosen cue", async ({
    page,
  }) => {
    const form = await editor(page);
    const input = form.getByLabel("Start time in queue");
    await expect(input).toHaveValue("1:22");
    expect(
      await form.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    const set = form.getByText("Set start time");
    for (const bad of ["8:00", "0:60", "-10"]) {
      await input.fill(bad);
      await expect(set).toBeDisabled();
    }
    await input.fill("2:20");
    await form.getByLabel("Start 10 seconds earlier").tap();
    await expect(input).toHaveValue("2:10");
    await form.getByLabel("Start 10 seconds later").tap();
    await set.tap();
    await expect(page.locator(".queueItem small")).toHaveText(
      "Fixed start · 2:20",
    );
    await expect(page.locator(".queueTime")).toContainText("11:40");
    await page.getByText("Play next", { exact: true }).tap();
    const media = page.locator(".watch video");
    await expect(media).toHaveAttribute("data-stream", /googlevideo/);
    await media.dispatchEvent("loadedmetadata");
    await expect(media).toHaveJSProperty("currentTime", 140);
  });
  test("moments respect profiles, reset and undo leave saved progress alone", async ({
    page,
  }) => {
    const form = await editor(page);
    await expect(form.locator("option")).not.toContainText(["Other profile"]);
    await form.getByLabel("Start from a moment").selectOption("2:01");
    await form.getByText("Set start time").tap();
    await form.getByLabel("Queued video").selectOption("22222222222");
    await form.getByText("Beginning", { exact: true }).tap();
    await form.getByText("Set start time").tap();
    await expect(page.locator(".queueItem small")).toHaveCount(2);
    await form.getByText("Reset all video starts").tap();
    await expect(page.locator(".queueItem small")).toHaveCount(0);
    await page.getByText("Undo start change").tap();
    await expect(page.locator(".queueItem small")).toHaveText([
      "Fixed start · 2:01",
      "Fixed start · 0:00",
    ]);
    await form.getByLabel("Queued video").selectOption("11111111111");
    await form.getByText("Use automatic resume").tap();
    await expect(form.getByLabel("Start time in queue")).toHaveValue("1:22");
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "pos:11111111111")!).time,
        prefix,
      ),
    ).toBe(82);
  });
  test("transfer preserves an explicit zero and automatic resume independently", async ({
    page,
  }) => {
    const form = await editor(page);
    await form.getByText("Beginning", { exact: true }).tap();
    await form.getByText("Set start time").tap();
    await page.getByText("Transfer between devices").tap();
    await page.getByText("Send entire queue").tap();
    const link = page.getByRole("dialog").locator("input[readonly]");
    await expect(link).toHaveValue(/,v11111111111:0,v22222222222$/);
    await page
      .getByPlaceholder("Paste transfer link")
      .fill(locationFor(await link.inputValue()));
    function locationFor(value: string) {
      return value.replace(/#queue=[^,]+,/, "#queue=");
    }
    await page.getByText("Review transfer").tap();
    await page.getByText("Play and replace queue").tap();
    const media = page.locator(".watch video");
    await expect(media).toHaveAttribute("data-stream", /googlevideo/);
    await media.dispatchEvent("loadedmetadata");
    await expect(media).toHaveJSProperty("currentTime", 0);
    await page.getByLabel("Minimize", { exact: true }).tap();
    await page.getByRole("button", { name: "Queue", exact: true }).tap();
    await expect(page.locator(".queueItem strong")).toHaveText(["Three"]);
    await expect(page.locator(".queueItem small")).toHaveCount(0);
  });
});
test.describe("release 150 · transfer review", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  async function panel(page: Page) {
    await page.setViewportSize({ width: 320, height: 680 });
    await openPlaylistQueue(page, ["One", "Two", "Three"]);
    await page.getByText("Transfer between devices").tap();
  }
  async function review(page: Page, items: string) {
    await page
      .getByPlaceholder("Paste transfer link")
      .fill(new URL("/#queue=" + items, page.url()).href);
    await page.getByText("Review transfer", { exact: true }).tap();
    const sheet = page.locator(".transferReview");
    await expect(sheet).toBeVisible();
    return sheet;
  }
  test("share waiting entries without positions and fall back to manual copy", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", {
        value: async (data: ShareData) => {
          document.body.dataset.shared = data.url;
        },
      });
      Object.defineProperty(navigator, "clipboard", { value: undefined });
    });
    await panel(page);
    await page.getByText("Send entire queue").tap();
    const link = page.getByLabel("Transfer link", { exact: true });
    await expect(link).toHaveValue(
      /#queue=v00000000000:\d+,v11111111111,v22222222222$/,
    );
    await page.getByLabel("Omit start times").check();
    await expect(link).toHaveCount(0);
    await page.getByText("Send entire queue").tap();
    await expect(link).toHaveValue(
      /#queue=v00000000000,v11111111111,v22222222222$/,
    );
    await page.getByText("Send waiting videos only").tap();
    await expect(link).toHaveValue(/#queue=v11111111111,v22222222222$/);
    await page.getByText("Share transfer link").tap();
    await expect(page.locator("body")).toHaveAttribute(
      "data-shared",
      await link.inputValue(),
    );
    await page.getByText("Copy transfer link").tap();
    await expect(
      page.getByText("Select and copy the link below."),
    ).toBeVisible();
  });
  for (const action of ["Insert next", "Append to queue"])
    test(
      action + " honors per-video checkpoints, exclusions and duplicate IDs",
      async ({ page }) => {
        await panel(page);
        await page.evaluate(() => {
          localStorage.setItem(
            "itube:profile:00000000-0000-4000-8000-000000000001:pos:44444444444",
            JSON.stringify({ time: 72, length: 140 }),
          );
          localStorage.setItem(
            "itube:profile:guest:pos:44444444444",
            JSON.stringify({ time: 101, length: 140 }),
          );
        });
        const sheet = await review(
          page,
          "v00000000000,v11111111111,v33333333333:7,v44444444444:3,v33333333333:61,v55555555555",
        );
        await expect(sheet.locator(".transferEntry")).toHaveCount(5);
        await expect(sheet).toContainText("Duplicates skipped");
        await expect(sheet).toContainText("Already queued");
        await expect(sheet).toContainText("Now playing");
        expect(
          await sheet.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        await sheet.getByLabel(/Use this device’s position/).check();
        await sheet.getByRole("searchbox").fill("55555");
        await sheet.getByText("Exclude matches").tap();
        await sheet.getByRole("searchbox").fill("44444");
        await sheet.getByText("Move to front").tap();
        await sheet.getByText(action, { exact: true }).tap();
        const old = ["Two", "Three"],
          added = ["44444444444", "33333333333"];
        await expect(page.locator(".queueItem strong")).toHaveText(
          action === "Insert next" ? [...added, ...old] : [...old, ...added],
        );
        await expect(page.locator(".queueItem small")).toHaveText([
          "Fixed start · 1:12",
          "Fixed start · 0:07",
        ]);
        await expect(page.locator(".mini video")).toHaveCount(1);
      },
    );
  test("long lists select across pages and replacement starts the first included ID", async ({
    page,
  }) => {
    await panel(page);
    const ids = Array.from(
      { length: 18 },
      (_, i) => "v" + String(i + 300).padStart(11, "0") + ":" + i,
    );
    const sheet = await review(page, ids.join(","));
    await expect(sheet.locator(".transferEntry")).toHaveCount(15);
    await sheet.getByText(/Load more/).tap();
    await expect(sheet.locator(".transferEntry")).toHaveCount(18);
    await sheet.getByText("Exclude matches").tap();
    await expect(sheet.getByText("Play and replace queue")).toBeDisabled();
    await sheet.getByRole("searchbox").fill("317");
    await sheet.getByText("Select matches").tap();
    await sheet.getByText("Play and replace queue").tap();
    const media = page.locator(".watch video");
    await expect(media).toHaveAttribute("data-stream", /googlevideo/);
    await media.dispatchEvent("loadedmetadata");
    await expect(media).toHaveJSProperty("currentTime", 17);
  });
});
test.describe("release 151 · live agenda", () => {
  test.use({
    hasTouch: true,
    isMobile: true,
    serviceWorkers: "block",
    timezoneId: "Europe/Berlin",
  });
  async function guide(page: Page) {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: () => true,
      });
      Object.defineProperty(navigator, "share", {
        value: async (data: ShareData) => {
          document.body.dataset.calendar = await data.files![0].text();
        },
      });
    });
    await fixture(page, "Off", false, "", false);
    const base = Math.floor(Date.now() / 1000);
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (
        url.includes("/browse") &&
        JSON.parse(body).browseId === "FEsubscriptions"
      )
        return r.fulfill({
          json: {
            contents: [
              ["Later", 180000],
              ["Opening", 300],
              ["Q&A, live; " + "🎤".repeat(25), 2100],
            ].map(([title, offset], i) => ({
              videoRenderer: {
                title: { simpleText: title },
                shortBylineText: { simpleText: "Studio" },
                videoId: String(i + 3).repeat(11),
                upcomingEventData: { startTime: String(base + Number(offset)) },
              },
            })),
          },
        });
      return r.fallback();
    });
    await page.getByRole("button", { name: "Live", exact: true }).first().tap();
    const agenda = page.locator(".liveAgenda");
    await expect(agenda.locator(".eventRow")).toHaveCount(3);
    return agenda;
  }
  async function download(page: Page) {
    const result = page.waitForEvent("download");
    await page.getByText("Download calendar", { exact: true }).tap();
    const file = await result;
    return (await import("node:fs/promises")).readFile(
      await file.path(),
      "utf8",
    );
  }
  test("local schedule filters, overlap warnings and a folded multi-event calendar", async ({
    page,
  }) => {
    const agenda = await guide(page);
    await expect(agenda).toContainText("Europe/Berlin");
    await expect(agenda.locator(".eventRow").first()).toContainText("Opening");
    await agenda.getByLabel("Filter schedule").selectOption("Next 24 hours");
    await agenda.getByText("Select matches").tap();
    await expect(
      agenda.getByText("Selected time slots overlap."),
    ).toBeVisible();
    await expect(
      agenda.getByText("An alert time has already passed."),
    ).toBeVisible();
    await agenda.getByLabel("Reserve time").selectOption("30");
    await expect(agenda.getByText("Selected time slots overlap.")).toHaveCount(
      0,
    );
    await agenda.getByLabel("Calendar alert").selectOption("15");
    expect(
      await agenda.evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1);
    const data = await download(page);
    expect(data.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(data.match(/TRIGGER:-PT15M/g)).toHaveLength(2);
    expect(data).not.toContain("SUMMARY:Later");
    for (const line of data.split("\r\n"))
      expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(data.replaceAll("\r\n ", "")).toContain(
      "SUMMARY:Q&A\\, live\\; " + "🎤".repeat(25),
    );
    expect(data).toContain("URL:" + new URL(page.url()).origin + "/#share=");
  });
  test("selection survives search and share uses a file with optional alarms", async ({
    page,
  }) => {
    const agenda = await guide(page);
    await agenda.getByRole("searchbox").fill("opening");
    await agenda.getByText("Select matches").tap();
    await agenda.getByRole("searchbox").fill("");
    await agenda.getByLabel("Filter schedule").selectOption("Selected");
    await expect(agenda.locator(".eventRow")).toHaveCount(1);
    await agenda.getByLabel("Calendar alert").selectOption("-1");
    await agenda.getByText("Share calendar file").tap();
    await expect(page.locator("body")).toHaveAttribute(
      "data-calendar",
      /SUMMARY:Opening/,
    );
    expect(
      await page.locator("body").getAttribute("data-calendar"),
    ).not.toContain("VALARM");
    await page.evaluate(
      () =>
        Object.defineProperty(navigator, "canShare", { value: () => false }) &&
        true,
    );
    await agenda.getByText("Share calendar file").tap();
    await expect(agenda.getByRole("status")).toContainText(
      "File sharing unavailable",
    );
    await agenda.getByLabel("Calendar alert").selectOption("0");
    expect(await download(page)).toContain("TRIGGER:PT0S");
  });
  test("returning to the app removes expired selections before export", async ({
    page,
  }) => {
    const agenda = await guide(page);
    await agenda.getByText("Select matches").tap();
    await page.evaluate(() => {
      const now = Date.now();
      Date.now = () => now + 3600000;
      window.dispatchEvent(new Event("pageshow"));
    });
    await expect(agenda.locator(".eventRow")).toHaveCount(1);
    const data = await download(page);
    expect(data).toContain("SUMMARY:Later");
    expect(data).not.toContain("SUMMARY:Opening");
  });
});
test.describe("release 151 · native resume", () => {
  for (const mode of ["frozen", "progress", "pause", "buffered"])
    test("last frame on foreground play · " + mode, async ({ page }) => {
      await page.clock.install();
      const { tick } = await fixture(page, "Off");
      const media = page.locator("video");
      await tick(87);
      const calls = lookups(page);
      await media.evaluate((v: HTMLVideoElement) => {
        Object.defineProperties(v, {
          readyState: { get: () => Number(v.dataset.ready || 2) },
          networkState: { get: () => 2 },
          paused: { get: () => v.dataset.stopped === "yes" },
        });
        v.dataset.stopped = "yes";
        v.dispatchEvent(new Event("pause"));
        window.dispatchEvent(new Event("pagehide"));
        window.dispatchEvent(new Event("pageshow"));
        delete v.dataset.stopped;
        v.dispatchEvent(new Event("play"));
        v.dispatchEvent(new Event("stalled"));
      });
      await page.clock.fastForward(1400);
      expect(calls).toHaveLength(0);
      if (mode === "progress") await tick(88);
      if (mode === "pause")
        await media.evaluate((v) => {
          v.dataset.stopped = "yes";
          v.dispatchEvent(new Event("pause"));
        });
      if (mode === "buffered")
        await media.evaluate((v) => {
          v.dataset.ready = "4";
        });
      await page.clock.fastForward(600);
      if (mode === "frozen") {
        await expect.poll(() => calls.length).toBe(1);
        await media.dispatchEvent("loadedmetadata");
        await expect(media).toHaveJSProperty("currentTime", 87);
      } else {
        if (mode === "buffered") await tick(88);
        await page.clock.fastForward(2500);
        expect(calls).toHaveLength(0);
      }
    });
});
test.describe("release 1511 · Shorts avatars", () => {
  test.use({ hasTouch: true, isMobile: true, serviceWorkers: "block" });
  for (const mode of ["early", "pending", "cached"])
    test(
      "titled feed Short loads its hidden portrait · " + mode,
      async ({ page }) => {
        const image = "https://yt3.ggpht.com/short-portrait";
        if (mode === "cached")
          await page.addInitScript(
            (url) =>
              localStorage.setItem(
                "itube:logo:short100000",
                JSON.stringify({ url, expires: Date.now() + 60000 }),
              ),
            image,
          );
        await fixture(page, "Off", false, "", false);
        let release!: () => void;
        const gate = new Promise<void>((resolve) => (release = resolve));
        let lookups = 0,
          images = 0;
        await page.route(image, (r) => {
          images++;
          return r.fulfill({
            contentType: "image/svg+xml",
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><circle cx="44" cy="44" r="44" fill="blue"/></svg>',
          });
        });
        await page.route("**/relay", async (r) => {
          const { url, body } = r.request().postDataJSON();
          if (url.includes("/browse"))
            return r.fulfill({
              json: {
                contents: ["short100000", "short200000"].map((videoId, i) => ({
                  reelItemRenderer: {
                    videoId,
                    headline: { simpleText: "Titled clip " + i },
                  },
                })),
              },
            });
          if (
            url.includes("/next") &&
            JSON.parse(body).videoId === "short100000"
          ) {
            if (
              !new URL(url).searchParams.get("fields")?.includes("avatarStack")
            )
              return r.fulfill({ json: {} });
            lookups++;
            if (mode === "pending") await gate;
            const owner = {
              thumbnail: { thumbnails: [{ url: image, width: 88 }] },
            };
            const results = {
              contents: [
                {
                  itemSectionRenderer: {
                    contents: [
                      {
                        videoMetadataRenderer: {
                          owner: { videoOwnerRenderer: owner },
                        },
                      },
                    ],
                  },
                },
              ],
            };
            return r.fulfill({
              json: {
                contents: {
                  singleColumnWatchNextResults: { results: { results } },
                },
              },
            });
          }
          return r.fallback();
        });
        await page.locator(".feed-refresh").dispatchEvent("click");
        const tile = page.locator('[data-short-id="short100000"]');
        await expect(tile).toBeVisible();
        await expect(tile.locator(".avatar")).toHaveCount(0);
        if (mode === "pending") await expect.poll(() => lookups).toBe(1);
        else await expect.poll(() => images).toBe(1);
        expect(lookups).toBe(mode === "cached" ? 0 : 1);
        await tile.tap();
        await expect(page.locator(".reel video")).toHaveCount(1);
        release();
        await expect(page.locator(".reel .avatar img").first()).toHaveAttribute(
          "src",
          image,
        );
      },
    );
});
test("release 1511 · a nearly identical Home page still seeks four new videos", async ({
  page,
}) => {
  await fixture(page, "Off", false, "", false);
  let round = 0;
  const calls: string[] = [];
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (!url.includes("/browse")) return r.fallback();
    const token = JSON.parse(body).continuation || "root";
    calls.push(token);
    const names =
      token === "second"
        ? "AII"
        : token === "third"
          ? "JKLM"
          : ++round === 1
            ? "ABCDEFG"
            : "AHBCDEF";
    return r.fulfill({
      json: {
        contents: [...names].map((n) => ({
          videoRenderer: {
            title: { simpleText: n },
            videoId: n.padEnd(11, "0"),
          },
        })),
        continuations: [
          {
            nextContinuationData: {
              continuation:
                token === "root"
                  ? "second"
                  : token === "second"
                    ? "third"
                    : "fourth",
            },
          },
        ],
      },
    });
  });
  const refresh = () => page.locator(".feed-refresh").dispatchEvent("click");
  await refresh();
  const titles = page.locator("article .caption");
  await expect(titles).toHaveText([..."ABCDEFG"]);
  await refresh();
  await expect(titles).toHaveText([..."HIJKLMABCDEF"]);
  expect(calls).toEqual(["root", "root", "second", "third"]);
});

test.describe("release 152 · recover Home recommendations", () => {
  test("release 163 · German filters fit a narrow viewport and exclude watched videos", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await page.addInitScript(() =>
      localStorage.setItem("itube:language", "de"),
    );
    const { refresh, titles } = await home(page, ["ABCDEFG", "AHIJKL"]);
    await refresh();
    await expect(titles.first()).toHaveText("H");
    await page.evaluate(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:pos:B0000000000",
        JSON.stringify({ time: 10, length: 120 }),
      ),
    );
    await page
      .getByRole("button", { name: "Letzte Feeds", exact: true })
      .click();
    const d = page.getByRole("dialog");
    await expect(d.locator(".reviewVideo")).toHaveCount(6);
    await d.getByText("Nur ungesehene Videos").click();
    await expect(d.locator(".reviewVideo")).toHaveCount(5);
    expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  });
  test("release 163 · returning videos are excluded, clear restores All", async ({
    page,
  }) => {
    const { refresh, calls, titles } = await home(page, [
      "ABCDEFG",
      "AHIJKL",
      "BAHMNOP",
    ]);
    await refresh();
    await expect(titles.first()).toHaveText("H");
    await refresh();
    await expect(titles.first()).toHaveText("M");
    await page
      .getByRole("button", { name: "New to feed", exact: true })
      .click();
    await expect(titles).toHaveText([..."MNOP"]);
    await page
      .getByRole("button", { name: "Recent feeds", exact: true })
      .click();
    const d = page.getByRole("dialog");
    await d.getByText("All earlier feeds").click();
    await expect(d.getByText("Restore feed")).toHaveCount(0);
    await d.getByText("Repeated · 3").click();
    await d.getByText("Most appearances").click();
    await expect(d.locator(".reviewVideo").first()).toContainText("Channel A");
    await expect(d.locator(".reviewVideo").first()).toContainText("3 / 4");
    await d.getByRole("button", { name: "Clear recent feeds" }).click();
    await expect(titles).toHaveCount(7);
    await expect(
      page.getByRole("button", { name: "New to feed", exact: true }),
    ).toHaveCount(0);
    expect(calls).toHaveLength(3);
  });
  test("release 163 · aggregate deduplicates lost videos and queues visible matches", async ({
    page,
  }) => {
    const { refresh, titles } = await home(page, [
      "ABCDEFG",
      "AHIJKL",
      "MNOPQ",
    ]);
    await refresh();
    await expect(titles.first()).toHaveText("H");
    await refresh();
    await expect(titles.first()).toHaveText("M");
    await page
      .getByRole("button", { name: "Recent feeds", exact: true })
      .click();
    const d = page.getByRole("dialog");
    await d.getByText("All earlier feeds").click();
    await expect(d.getByText("Earlier only · 14")).toBeVisible();
    await d.getByRole("searchbox").fill("B chánnel");
    await expect(d.locator(".reviewVideo")).toHaveCount(1);
    await d.getByText("Select displayed").click();
    await d.getByText("Unwatched only").click();
    await expect(d.getByText("Deselect all")).toHaveCount(0);
    await d.getByText("Select displayed").click();
    await d.getByText("Add to queue · 1").click();
    await page.getByLabel("Queue", { exact: true }).click();
    await expect(page.locator(".queueItem strong")).toHaveText(["B"]);
  });
  test("release 163 · pull from fresh view still checks continuations", async ({
    page,
  }) => {
    const { refresh, calls, titles } = await home(
      page,
      ["ABCDEFG", "HIJKLM", "HIJKLMN/page"],
      { page: "OPQ" },
    );
    await refresh();
    await expect(titles.first()).toHaveText("H");
    await page
      .getByRole("button", { name: "New to feed", exact: true })
      .click();
    await refresh();
    await expect(titles).toHaveText([..."NOPQ"]);
    expect(calls).toEqual(["root", "root", "root", "page"]);
  });
  async function home(
    page: import("@playwright/test").Page,
    pages: string[],
    tokens: Record<string, string> = {},
  ) {
    await fixture(page, "Off", false, "", false);
    const calls: string[] = [];
    await page.route("**/relay", (r) => {
      const { url, body } = r.request().postDataJSON();
      if (!url.includes("/browse")) return r.fallback();
      const { browseId } = JSON.parse(body);
      if (browseId && browseId !== "FEwhat_to_watch") return r.fallback();
      const token = JSON.parse(body).continuation || "root";
      if (token !== "root" && !(token in tokens)) return r.fallback();
      calls.push(token);
      const [names, next] = (
        token === "root" ? pages.shift() : tokens[token]
      )!.split("/");
      return r.fulfill({
        json: {
          contents: [...names].map((n) => ({
            videoRenderer: {
              title: { simpleText: n },
              videoId: n.padEnd(11, "0"),
              shortBylineText: { runs: [{ text: "Channel " + n }] },
            },
          })),
          continuations: next
            ? [{ nextContinuationData: { continuation: next } }]
            : [],
        },
      });
    });
    const refresh = async () => {
      await page.locator(".feed-refresh").dispatchEvent("click");
    };
    const titles = page.locator("article .caption");
    await refresh();
    await expect(titles).toHaveText([..."ABCDEFG"]);
    return { calls, refresh, titles };
  }
  test("hidden words cannot satisfy the refresh target", async ({ page }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:localFilters",
        JSON.stringify({ words: ["h"], muted: [] }),
      ),
    );
    const { refresh, calls, titles } = await home(
      page,
      ["ABCDEFG", "HIJK/next"],
      { next: "LMNO" },
    );
    await refresh();
    await expect(titles).toHaveText([..."IJKLMNO"]);
    expect(calls).toEqual(["root", "root", "next"]);
    await page
      .getByRole("button", { name: "Recent feeds", exact: true })
      .click();
    await expect(page.getByText("Added · 7")).toBeVisible();
  });
  test("keeps three earlier feeds and drops snapshots on leaving Home", async ({
    page,
  }) => {
    const { refresh, titles } = await home(page, [
      "ABCDEFG",
      "HIJKLM",
      "NOPQRS",
      "TUVWXY",
      "123456",
      "123456",
    ]);
    for (const name of "HNT1") {
      await refresh();
      await expect(titles.first()).toHaveText(name);
    }
    const button = page.getByRole("button", {
      name: "Recent feeds",
      exact: true,
    });
    await button.click();
    await expect(page.getByText(/Earlier feed/)).toHaveCount(3);
    await page.getByRole("dialog").getByLabel("Close", { exact: true }).click();
    await page.getByRole("button", { name: "History", exact: true }).click();
    await page.getByRole("button", { name: "Home", exact: true }).click();
    await expect(titles.first()).toHaveText("1");
    await expect(button).toHaveCount(0);
  });
  test("a staged partial repeat is checked on demand without another root request", async ({
    page,
  }) => {
    await page.clock.install();
    const { calls, refresh, titles } = await home(
      page,
      ["ABCDEFG", "ABCDEFGH/next"],
      { next: "IJKL" },
    );
    await page.evaluate(() => scrollTo(0, 200));
    await page.clock.fastForward(16 * 60000);
    await expect(page.locator("[data-staged-home]")).toHaveCount(1);
    expect(calls).toHaveLength(2);
    await expect(titles.first()).toHaveText("A");
    await page.evaluate(() => scrollTo(0, 0));
    await refresh();
    await expect(titles.first()).toHaveText("H");
    expect(calls).toEqual(["root", "root", "next"]);
  });
  test("small fresh page fills up from the next page", async ({ page }) => {
    const { calls, refresh, titles } = await home(
      page,
      ["ABCDEFG", "HI/next"],
      { next: "JKLM" },
    );
    await refresh();
    await expect(titles).toHaveText([..."HIJKLM"]);
    expect(calls).toEqual(["root", "root", "next"]);
  });
  test("continues after two completely repeated pages", async ({ page }) => {
    const { refresh, calls, titles } = await home(
      page,
      ["ABCDEFG", "ABCDEFG/a", "ABCDEFG/a"],
      { a: "ABCDEFG/b", b: "ABCDEFG/c", c: "HIJK" },
    );
    await refresh();
    await expect(
      page.getByText("No new recommendations right now."),
    ).toBeVisible();
    await refresh();
    await expect(titles.first()).toHaveText("H");
    expect(calls).toEqual(["root", "root", "a", "b", "root", "c"]);
  });
  test("compares both directions, searches by channel and restores without a fetch", async ({
    page,
  }) => {
    const { refresh, calls, titles } = await home(page, ["ABCDEFG", "ABHIJK"]);
    await refresh();
    await expect(titles.first()).toHaveText("H");
    const review = page.getByRole("button", {
      name: "Recent feeds",
      exact: true,
    });
    await review.click();
    const d = page.getByRole("dialog");
    await expect(d.locator(".reviewVideo")).toHaveCount(5);
    await d.getByRole("button", { name: "Added · 4" }).click();
    await expect(d.locator(".reviewVideo")).toHaveCount(4);
    await d.getByRole("button", { name: "In both · 2" }).click();
    await d.getByRole("searchbox").fill("Channel B");
    await expect(d.locator(".reviewVideo")).toHaveCount(1);
    expect(await d.evaluate((x) => x.scrollWidth <= x.clientWidth)).toBe(true);
    await d.getByText("Restore feed").click();
    await expect(titles).toHaveText([..."ABCDEFG"]);
    await review.click();
    await d.getByText("Restore feed").click();
    await expect(titles.first()).toHaveText("H");
    expect(calls).toEqual(["root", "root"]);
    await review.click();
    await d.getByRole("button", { name: "Clear recent feeds" }).click();
    await expect(review).toHaveCount(0);
  });
  for (const action of ["Save", "Add to queue"])
    test(action + " selected missing recommendations", async ({ page }) => {
      const { refresh, titles } = await home(page, ["ABCDEFG", "ABHIJK"]);
      await refresh();
      await expect(titles.first()).toHaveText("H");
      await page
        .getByRole("button", { name: "Recent feeds", exact: true })
        .click();
      const d = page.getByRole("dialog");
      await d.getByLabel("Select C", { exact: true }).check();
      await d.getByLabel("Select D", { exact: true }).check();
      await d.getByText(action + " · 2").click();
      await expect(d).toHaveCount(0);
      if (action === "Add to queue") {
        await page.getByLabel("Queue", { exact: true }).click();
        await expect(page.locator(".queueItem strong")).toHaveText(["C", "D"]);
      } else
        await expect
          .poll(() =>
            page.evaluate(() =>
              Object.entries(localStorage)
                .filter(([k]) => k.endsWith(":saved"))
                .map(([, v]) =>
                  JSON.parse(v).map((i: { title: string }) => i.title),
                )
                .flat(),
            ),
          )
          .toEqual(["C", "D"]);
    });
});

test.describe("release 153 · chapter sequence", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  async function setup(page: Page) {
    const { tick } = await fixture(page, "Off");
    await tick(25);
    const video = page.locator("video");
    const open = () => page.getByLabel("Chapters", { exact: true }).tap();
    const sheet = page.getByRole("dialog");
    const plan = sheet.locator(".chapterPlan");
    await open();
    await plan.locator("summary").tap();
    const start = () =>
      plan.getByRole("button", { name: /Play sequence/ }).tap();
    const add = () => plan.getByRole("button", { name: /Add matches/ }).tap();
    const finish = () =>
      video.evaluate((el: HTMLVideoElement) => {
        el.currentTime = 200;
        el.dispatchEvent(new Event("ended"));
      });
    return { video, tick, plan, sheet, open, start, add, finish };
  }
  test("search, merge matches, reorder and remove without seeking", async ({
    page,
  }) => {
    const { plan, video, sheet } = await setup(page);
    const search = plan.getByLabel("Filter chapters");
    await search.fill("wav");
    await plan.getByText("Add matches · 1").tap();
    await search.fill("");
    await plan.getByText("Add matches · 2").tap();
    await expect(plan.locator("li span")).toHaveText(["1. Waves", "2. Start"]);
    await plan.getByLabel("Move up · Start").tap();
    await expect(plan.locator("li span")).toHaveText(["1. Start", "2. Waves"]);
    await plan.getByLabel("Remove · Waves").tap();
    await expect(plan.getByText("Play sequence · ≈ 1:15")).toBeVisible();
    expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await plan.getByText("Clear selection").tap();
    await expect(plan.locator("li")).toHaveCount(0);
    await expect(video).toHaveJSProperty("currentTime", 25);
  });
  test("speed and pass count update duration, contiguous chapters play through", async ({
    page,
  }) => {
    const { video, plan, add, start, tick, open } = await setup(page);
    await video.evaluate((v: HTMLVideoElement) => {
      v.playbackRate = 2;
      v.currentTime = 26;
      v.dispatchEvent(new Event("timeupdate"));
    });
    await add();
    await plan.getByLabel("Passes").selectOption("3");
    await expect(plan.getByText("Play sequence · ≈ 5:00")).toBeVisible();
    await start();
    await expect(video).toHaveJSProperty("currentTime", 0);
    await expect.poll(() => tick(75.4)).toBe(75.4);
    await open();
    await expect(plan.locator("strong")).toContainText("2/2");
    await expect(plan.locator("small")).toContainText("Pass 1/3");
  });
  test("reverse order advances on ended and pauses at the last selection", async ({
    page,
  }) => {
    const { video, plan, add, start, finish, tick } = await setup(page);
    await add();
    await plan.getByLabel("Move down · Start").tap();
    await start();
    await expect(video).toHaveJSProperty("currentTime", 75);
    await finish();
    await expect(video).toHaveJSProperty("currentTime", 0);
    await video.evaluate(
      (v: HTMLVideoElement) =>
        (v.pause = () => {
          v.dataset.stopped = "yes";
        }),
    );
    await tick(75.1);
    await expect(video).toHaveAttribute("data-stopped", "yes");
    expect(await tick(90)).toBe(90);
  });
  test("repeat selection twice and release into ordinary playback", async ({
    page,
  }) => {
    const { plan, start, tick, open } = await setup(page);
    await plan.getByRole("checkbox", { name: "Start 1:15" }).check();
    await plan.getByLabel("Passes").selectOption("2");
    await plan.getByLabel("Pause after sequence").uncheck();
    await start();
    await expect.poll(() => tick(76)).toBe(0);
    await open();
    await expect(plan.locator("small")).toContainText("Pass 2/2");
    expect(await tick(78)).toBe(78);
    await expect(plan.locator("summary")).toBeVisible();
  });
  test("step within the selection, restart and cancel without jumping", async ({
    page,
  }) => {
    const { plan, video, open, start, add, tick } = await setup(page);
    await add();
    await start();
    await open();
    await plan.getByText("Next in sequence").tap();
    await expect(video).toHaveJSProperty("currentTime", 75);
    await tick(98);
    await plan.getByText("Restart chapter").tap();
    await expect(video).toHaveJSProperty("currentTime", 75);
    await plan.getByText("Previous in sequence").tap();
    await expect(video).toHaveJSProperty("currentTime", 0);
    await tick(31);
    await plan.getByText("Stop sequence").tap();
    await expect(video).toHaveJSProperty("currentTime", 31);
    expect(await tick(84)).toBe(84);
  });
  test("paused media cannot advance until play resumes", async ({ page }) => {
    const { plan, video, start, tick } = await setup(page);
    await plan.getByRole("checkbox", { name: "Start 1:15" }).check();
    await plan.getByLabel("Passes").selectOption("2");
    await start();
    await video.evaluate((v) => {
      Object.defineProperty(v, "paused", { value: true, configurable: true });
    });
    expect(await tick(76)).toBe(76);
    await video.evaluate((v) => {
      Object.defineProperty(v, "paused", { value: false });
      v.dispatchEvent(new Event("playing"));
    });
    await expect(video).toHaveJSProperty("currentTime", 0);
  });
  test("sleep at video end takes precedence over a reverse sequence", async ({
    page,
  }) => {
    const { video, plan, add, start, finish, open, sheet } = await setup(page);
    await add();
    await plan.getByLabel("Move down · Start").tap();
    await start();
    await page.getByLabel("Playback settings").tap();
    await sheet.getByLabel("Sleep timer", { exact: true }).selectOption("-1");
    await sheet.getByLabel("Close", { exact: true }).tap();
    await finish();
    await expect(video).toHaveJSProperty("currentTime", 200);
    await open();
    await expect(plan.locator("summary")).toBeVisible();
  });
  test("if play is declined the chapter remains ready for a manual retry", async ({
    page,
  }) => {
    const { video, plan, start, open } = await setup(page);
    await plan.getByRole("checkbox", { name: "Waves 2:05" }).check();
    await video.evaluate((v: HTMLVideoElement) => {
      Object.defineProperty(v, "paused", { value: true });
      v.play = async () => {
        throw new DOMException("Denied", "NotAllowedError");
      };
    });
    await start();
    await expect(
      page.getByText("Tap play to resume.", { exact: true }),
    ).toBeVisible();
    await expect(video).toHaveJSProperty("currentTime", 75);
    await open();
    await expect(plan.locator("strong")).toContainText("1/1");
  });
  test("final chapter consumes ended before autoplay", async ({ page }) => {
    const { video, plan, start, finish, open } = await setup(page);
    await plan.getByRole("checkbox", { name: "Waves 2:05" }).check();
    await start();
    await video.evaluate(
      (v: HTMLVideoElement) =>
        (v.pause = () => {
          v.dataset.stopped = "yes";
        }),
    );
    await finish();
    await expect(video).toHaveAttribute("data-stopped", "yes");
    await open();
    await expect(plan.locator("summary")).toBeVisible();
  });
});

test.describe("release 154 · saved sequences", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  const key =
    "itube:profile:00000000-0000-4000-8000-000000000001:chapterSequences";
  const saved = {
    name: "Practice",
    video: { id: "abcdefghijk", title: "Ocean sunset", by: "Blue" },
    parts: [
      { time: 75, end: 200, title: "Waves" },
      { time: 0, end: 75, title: "Start" },
    ],
    rounds: 3,
    pause: false,
    round: 2,
    index: 1,
    position: 23,
  };
  async function setup(page: Page, record?: typeof saved) {
    const { tick } = await fixture(page, "Off");
    if (record)
      await page.evaluate(
        ([k, s]) => localStorage.setItem(k, s),
        [key, JSON.stringify([record])],
      );
    await tick(25);
    const open = () => page.getByLabel("Chapters", { exact: true }).tap();
    const sheet = page.getByRole("dialog"),
      plan = sheet.locator(".chapterPlan"),
      video = page.locator("video");
    const editor = async () => {
      await open();
      await plan.locator("summary").tap();
    };
    await editor();
    return { tick, open, editor, sheet, plan, video };
  }
  test("save, reopen, edit and explicitly replace a sequence", async ({
    page,
  }) => {
    const { plan, editor, sheet, video } = await setup(page);
    await plan.getByText("Add matches · 2").tap();
    await plan.getByLabel("Move up · Waves").tap();
    await plan.getByLabel("Passes").selectOption("3");
    await plan.getByLabel("Sequence name").fill("Practice");
    await plan.getByText("Save sequence", { exact: true }).tap();
    await expect(plan.getByRole("status")).toHaveText("Sequence saved");
    await sheet.getByLabel("Close", { exact: true }).tap();
    await editor();
    await plan.getByText("Edit sequence").tap();
    await expect(plan.locator("li span")).toHaveText(["1. Waves", "2. Start"]);
    await expect(plan.getByLabel("Passes")).toHaveValue("3");
    await plan.getByLabel("Remove · Start").tap();
    await plan.getByText("Replace saved sequence").tap();
    await expect(video).toHaveJSProperty("currentTime", 25);
    const data = await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)!),
      key,
    );
    expect(data).toHaveLength(1);
    expect(data[0].parts).toEqual(saved.parts.slice(0, 1));
  });
  test("resume checkpoint on correct pass, save another checkpoint without seeking", async ({
    page,
  }) => {
    const { plan, video, open, tick } = await setup(page, saved);
    await plan.getByText("Resume sequence").tap();
    await expect(video).toHaveJSProperty("currentTime", 23);
    await tick(44);
    await open();
    await expect(plan.locator("strong")).toContainText("2/2");
    await expect(plan.locator("small").first()).toContainText("Pass 2/3");
    await plan.getByLabel("Sequence name").fill("Later");
    await plan.getByText("Save checkpoint").tap();
    await expect(plan.getByRole("status")).toHaveText("Checkpoint saved");
    expect(
      await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!)[0], key),
    ).toMatchObject({ position: 44, index: 1, round: 2, pause: false });
    await expect(video).toHaveJSProperty("currentTime", 44);
  });
  test("changed markers require review and unmatched chapters stay out", async ({
    page,
  }) => {
    const { plan, video } = await setup(page, {
      ...saved,
      parts: [
        { time: 84, end: 200, title: "Waves" },
        { time: 0, end: 84, title: "Gone" },
      ],
    });
    await expect(plan.getByRole("alert")).toContainText("Unmatched · 1");
    await expect(plan.getByText("Resume sequence")).toHaveCount(0);
    await plan.getByRole("button", { name: "Review matches" }).tap();
    await expect(plan.locator("li span")).toHaveText(["1. Waves"]);
    await expect(video).toHaveJSProperty("currentTime", 25);
  });
  test("failure to write leaves existing sequences intact", async ({
    page,
  }) => {
    const { plan } = await setup(page, saved);
    await plan.getByText("Edit sequence").tap();
    await plan.getByLabel("Sequence name").fill("New");
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("Full", "QuotaExceededError");
      };
    });
    await plan.getByText("Save sequence", { exact: true }).tap();
    await expect(plan.getByRole("status")).toContainText(
      "Check device storage",
    );
    expect(
      await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key),
    ).toEqual([saved]);
  });
  test("profile library supports search, rename, delete, undo and opening a timestamp", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      ([k, s]) => {
        localStorage.setItem(k, s);
        localStorage.setItem(
          "itube:profile:guest:chapterSequences",
          s.replace("Practice", "Guest only"),
        );
      },
      [key, JSON.stringify([saved])],
    );
    await page.getByRole("button", { name: "You", exact: true }).tap();
    await page
      .getByRole("button", { name: "Saved sequences", exact: true })
      .tap();
    const shelf = page.locator(".sequenceShelf");
    await expect(shelf.locator("summary")).toHaveCount(1);
    await shelf.getByLabel("Find a sequence").fill("not here");
    await expect(shelf.getByText("No matches")).toBeVisible();
    await shelf.getByLabel("Find a sequence").fill("wav");
    await shelf.locator("summary").tap();
    await shelf.getByLabel("Sequence name").fill("Study");
    await shelf.getByText("Rename").tap();
    await shelf.locator("summary").tap();
    await shelf.getByText("Remove", { exact: true }).tap();
    await shelf.getByText("Undo removal · Study").tap();
    await shelf.locator("summary").tap();
    expect(await shelf.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await shelf.getByText("Open video · 0:23").tap();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute("data-stream", /googlevideo/);
    await video.dispatchEvent("loadedmetadata");
    await expect(video).toHaveJSProperty("currentTime", 23);
  });
  test("opening an older sequence preselects it in Chapters", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      ([k, s]) => localStorage.setItem(k, s),
      [key, JSON.stringify([{ ...saved, name: "Newest" }, saved])],
    );
    await page.getByRole("button", { name: "You", exact: true }).tap();
    await page
      .getByRole("button", { name: "Saved sequences", exact: true })
      .tap();
    const row = page
      .locator(".sequenceShelf details")
      .filter({ hasText: "Practice" });
    await row.locator("summary").tap();
    await row.getByText("Open video · 0:23").tap();
    await page.getByLabel("Chapters", { exact: true }).tap();
    await page.locator(".chapterPlan summary").tap();
    await expect(page.locator(".savedSequence select")).toHaveValue(
      "abcdefghijk:practice",
    );
  });
  test("backup preserves sequence but rejects invalid checkpoint before restore", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false);
    await page.evaluate(
      ([k, s]) => localStorage.setItem(k, s),
      [key, JSON.stringify([saved])],
    );
    await page.getByRole("button", { name: "Settings", exact: true }).tap();
    await page.getByText("Privacy and storage", { exact: true }).tap();
    const download = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Export backup", exact: true })
      .tap();
    let raw = "";
    for await (const chunk of await (await download).createReadStream())
      raw += chunk;
    const backup = JSON.parse(raw);
    expect(backup.data.chapterSequences).toEqual([saved]);
    const valid = JSON.stringify(backup);
    backup.data.chapterSequences[0].position = 9999;
    await page.getByLabel("Restore backup").setInputFiles({
      name: "invalid.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await expect(page.getByRole("alert")).toContainText("No changes");
    await page.evaluate((k) => localStorage.removeItem(k), key);
    await page.getByLabel("Restore backup").setInputFiles({
      name: "valid.json",
      mimeType: "application/json",
      buffer: Buffer.from(valid),
    });
    await expect(page.getByText("Saved sequences · 1")).toBeVisible();
    await Promise.all([
      page.waitForEvent("load"),
      page.getByText("Replace and reload").tap(),
    ]);
    expect(
      await page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key),
    ).toEqual([saved]);
  });
});

test.describe("release 155 · playback recovery", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  const key =
    "itube:profile:00000000-0000-4000-8000-000000000001:pos:abcdefghijk";
  async function setup(page: Page) {
    const { tick } = await fixture(page, "Off");
    const video = page.locator(".watch video");
    await video.evaluate((v: HTMLVideoElement) => {
      Object.defineProperties(v, {
        readyState: { get: () => 4 },
        seeking: { get: () => v.dataset.seeking === "true" },
        paused: { get: () => true },
      });
      v.dispatchEvent(new Event("playing"));
    });
    await tick(45);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    const saved = () =>
      page.evaluate((k) => JSON.parse(localStorage.getItem(k)!), key);
    const seek = (time: number, done = true) =>
      video.evaluate(
        (v: HTMLVideoElement, { time, done }) => {
          v.dataset.seeking = "true";
          v.currentTime = time;
          v.dispatchEvent(new Event("seeking"));
          v.dispatchEvent(new Event("timeupdate"));
          if (done) {
            v.dataset.seeking = "false";
            v.dispatchEvent(new Event("seeked"));
          }
        },
        { time, done },
      );
    const options = async () => {
      await page.getByLabel("Playback settings").tap();
      const section = page.getByRole("dialog").locator(".resumePoints");
      await section.locator("summary").tap();
      return section;
    };
    return { video, saved, seek, options };
  }
  test("paused seek saves immediately and recovers with a lead-in", async ({
    page,
  }) => {
    const { seek, saved, options, video } = await setup(page);
    await seek(132);
    expect(await saved()).toMatchObject({ time: 132, earlier: [{ time: 45 }] });
    const d = await options();
    await expect(d).toContainText("Waves");
    await d.getByLabel("Rewind before starting").selectOption("10");
    await d.getByText("Earlier position · 0:45").tap();
    await expect(video).toHaveJSProperty("currentTime", 35);
    await expect(video).toHaveJSProperty("paused", true);
  });
  test("an unfinished seek cannot overwrite a good position on forced save", async ({
    page,
  }) => {
    const { seek, saved } = await setup(page);
    expect((await saved()).time).toBe(45);
    await seek(177, false);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    expect((await saved()).time).toBe(45);
  });
  test("Retry ignores the unconfirmed target of an interrupted seek", async ({
    page,
  }) => {
    const { seek, video } = await setup(page);
    await seek(177, false);
    await video.dispatchEvent("error");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(page.locator(".failure")).toHaveCount(0);
    await expect
      .poll(async () => {
        await video.dispatchEvent("loadedmetadata");
        return video.getAttribute("data-time");
      })
      .toBe("45");
  });
  test("mismatched durations do not mix earlier points between edits", async ({
    page,
  }) => {
    const { seek, saved } = await setup(page);
    await page.evaluate(
      (k) =>
        localStorage.setItem(
          k,
          JSON.stringify({
            time: 100,
            length: 890,
            earlier: [{ time: 19, when: 5 }],
          }),
        ),
      key,
    );
    await seek(140);
    expect(
      (await saved()).earlier.map((p: { time: number }) => p.time),
    ).toEqual([45]);
  });
  test("small moves do not fill the trail and repeated jumps stay bounded", async ({
    page,
  }) => {
    const { seek, saved } = await setup(page);
    await seek(55);
    expect((await saved()).earlier).toBeUndefined();
    for (const n of [95, 155, 25, 120, 178, 55, 95]) await seek(n);
    expect(
      (await saved()).earlier.map((p: { time: number }) => p.time),
    ).toEqual([55, 178, 120, 25, 155]);
  });
  test("clearing and undo preserve the latest time and profile isolation", async ({
    page,
  }) => {
    const { seek, saved, options } = await setup(page);
    await seek(120);
    const before = await saved();
    await page.evaluate(
      (k) => localStorage.setItem(k, "untouched"),
      "itube:profile:guest:pos:abcdefghijk",
    );
    const d = await options();
    await d.getByText("Clear earlier positions").tap();
    expect(await saved()).toEqual({
      time: 120,
      length: 200,
      updated: before.updated,
    });
    await d.getByText("Undo clear").tap();
    expect(await saved()).toEqual(before);
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:pos:abcdefghijk"),
      ),
    ).toBe("untouched");
  });
});

test.describe("release 156 watch suggestions", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const p = "itube:profile:00000000-0000-4000-8000-000000000001:";
      localStorage.setItem(
        p + "pos:00000000001",
        JSON.stringify({ time: 600, length: 900 }),
      );
      localStorage.setItem(
        p + "saved",
        JSON.stringify([
          {
            id: "00000000002",
            title: "Night",
            by: "Green",
            duration: "20:00",
            stats: "",
            channel: "",
          },
        ]),
      );
    });
    await fixture(page, "Off", false, "", false);
    const uploads = ["Café lesson", "Second lesson", "Night", "Special"].map(
      (title, i) => ({
        videoRenderer: {
          title: { simpleText: title },
          videoId: "0000000000" + i,
          ownerText: { simpleText: i < 2 ? "Blue" : "Green" },
          lengthText:
            i === 3
              ? undefined
              : { simpleText: ["12:00", "15:00", "20:00"][i] },
          publishedTimeText: {
            simpleText: i === 0 ? "2 days ago" : "2 years ago",
          },
        },
      }),
    );
    await page.route("**/relay", (route) =>
      route.request().postDataJSON().url.includes("/next")
        ? route.fulfill({ json: { contents: uploads } })
        : route.fallback(),
    );
    await page.getByText("Ocean sunset").click();
    await expect(page.locator(".suggestionsGrid article")).toHaveCount(4);
    await page.getByLabel("Refine suggestions").click();
  });
  const cards = (page: Page) => page.locator(".suggestionsGrid article");
  test("word search ignores accents and order, reset restores the source", async ({
    page,
  }) => {
    const field = page.getByLabel("Filter more videos");
    await field.fill("Blue cafe");
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText("Café");
    await field.fill("missing");
    await expect(page.getByText("No matching videos")).toBeVisible();
    await page.locator(".watchFilters").getByText("Reset filters").click();
    await expect(cards(page)).toHaveCount(4);
  });
  test("time limits use remaining duration and omit unknowns", async ({
    page,
  }) => {
    await page.getByLabel("Remaining watch time").selectOption("Under 10 min");
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText("Second lesson");
    await page.getByLabel("Remaining watch time").selectOption("Under 20 min");
    await expect(cards(page)).toHaveCount(2);
  });
  test("progress combines with category and reset", async ({ page }) => {
    await page.getByLabel("Viewing progress").selectOption("In progress");
    await expect(cards(page)).toHaveCount(1);
    await page.getByLabel("Refine suggestions").click();
    await page.locator(".watchFilters").getByText("Recently uploaded").click();
    await expect(cards(page)).toHaveCount(0);
    await page.locator(".suggestionsGrid button").getByText("Reset").click();
    await expect(cards(page)).toContainText("Café");
  });
  test("saved only respects the active library", async ({ page }) => {
    await page.locator(".watchFilters").getByText("Saved only").click();
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page)).toContainText("Night");
  });
  test("sorts by time with unknowns last", async ({ page }) => {
    const select = page.getByLabel("Suggestion order");
    await select.selectOption("Quickest first");
    await expect(cards(page).first()).toContainText("Second lesson");
    await select.selectOption("Longest first");
    await expect(cards(page).first()).toContainText("Night");
    await expect(cards(page).last()).toContainText("Special");
  });
  test("channel rounds keep source order per creator", async ({ page }) => {
    await page.getByLabel("Suggestion order").selectOption("Mix channels");
    await expect(cards(page).nth(1)).toContainText("Night");
    await expect(cards(page).nth(2)).toContainText("Second lesson");
  });
  test("queue filtered matches once in displayed order without replacing playback", async ({
    page,
  }) => {
    const media = await page.locator("video").elementHandle();
    await page.getByLabel("Filter more videos").fill("lesson");
    await page.getByLabel("Suggestion order").selectOption("Quickest first");
    const add = page.locator(".watchFilters").getByText("Queue matches");
    await add.click();
    await add.click();
    await expect(page.getByText("Already in queue")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Next in queue Second lesson" }),
    ).toBeVisible();
    await page.locator(".nextQueued").click();
    await expect(page.locator(".queueItem")).toHaveCount(2);
    await expect(page.locator(".queueItem").last()).toContainText("Café");
    expect(await media!.evaluate((el) => el.isConnected)).toBe(true);
  });
  test("rotation keeps query and active tools", async ({ page }) => {
    await page.getByLabel("Filter more videos").fill("Café");
    await page.getByLabel("Filter more videos").blur();
    await page.setViewportSize({ width: 844, height: 390 });
    await page
      .getByRole("button", { name: "More videos", exact: true })
      .click();
    await expect(page.getByLabel("Filter more videos")).toHaveValue("Café");
    await expect(cards(page)).toHaveCount(1);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator(".videoDrawer")).toHaveCount(0);
    await expect(cards(page)).toHaveCount(1);
  });
});

test.describe("release 157 playback health", () => {
  for (const mode of [
    "bridge",
    "large",
    "short buffer",
    "pause",
    "progress",
    "background",
    "seek",
    "no edge",
  ]) {
    test("native HLS gap · " + mode, async ({ page }) => {
      await page.clock.install();
      const { tick } = await fixture(page, "Off");
      await tick(28);
      const calls = lookups(page);
      const el = page.locator("video");
      await el.evaluate((v, mode) => {
        const next = mode === "large" ? 29 : 28.2;
        Object.defineProperty(v, "buffered", {
          get: () => ({
            length: 2,
            start: (i: number) => (i ? next : 1),
            end: (i: number) =>
              i
                ? mode === "short buffer"
                  ? 28.4
                  : 43
                : mode === "no edge"
                  ? 25
                  : 28,
          }),
        });
        v.dispatchEvent(new Event("waiting"));
        if (mode === "pause") v.dispatchEvent(new Event("pause"));
        if (mode === "seek") v.dispatchEvent(new Event("seeking"));
        if (mode === "background") window.dispatchEvent(new Event("pagehide"));
      }, mode);
      if (mode === "progress") await tick(28.6);
      await page.clock.fastForward(1100);
      await expect(el).toHaveJSProperty(
        "currentTime",
        mode === "bridge" ? 28.22 : mode === "progress" ? 28.6 : 28,
      );
      expect(calls).toHaveLength(0);
    });
  }
  for (const mode of [
    "repeated stalls",
    "normal resume",
    "pause again",
    "healthy resume",
  ]) {
    test("frozen clock · " + mode, async ({ page }) => {
      await page.clock.install();
      const { tick } = await fixture(page, "Off");
      await tick(56);
      const calls = lookups(page);
      const el = page.locator("video");
      if (mode === "repeated stalls") await el.dispatchEvent("stalled");
      else
        await el.evaluate((v) => {
          Object.defineProperty(v, "paused", {
            get: () => !!v.dataset.stopped,
          });
          v.dataset.stopped = "yes";
          v.dispatchEvent(new Event("pause"));
          delete v.dataset.stopped;
          v.dispatchEvent(new Event("play"));
        });
      await page.clock.fastForward(2500);
      if (mode === "repeated stalls") await el.dispatchEvent("stalled");
      if (mode === "pause again") await el.dispatchEvent("pause");
      if (mode === "healthy resume") await tick(57);
      expect(calls).toHaveLength(0);
      await page.clock.fastForward(1700);
      await expect
        .poll(() => calls.length)
        .toBe(["pause again", "healthy resume"].includes(mode) ? 0 : 1);
    });
  }
  test("delayed progress clears waiting without another playing event", async ({
    page,
  }) => {
    const { tick } = await fixture(page, "Off");
    await tick(42);
    await page.locator("video").evaluate((v) => {
      Object.defineProperty(v, "readyState", { get: () => 4 });
      v.dispatchEvent(new Event("waiting"));
    });
    await expect(page.getByLabel("Loading video")).toBeVisible();
    await tick(47);
    await expect(page.getByLabel("Loading video")).toHaveCount(0);
  });
  for (const denied of [false, true])
    test(
      "bounded local report, clipboard denied " + denied,
      async ({ page }) => {
        await fixture(page, "Off");
        await page.evaluate((denied) => {
          Object.defineProperty(navigator, "clipboard", {
            value: {
              writeText: async (text: string) => {
                if (denied) throw new Error();
                Reflect.set(window, "report157", text);
              },
            },
          });
          const v = document.querySelector("video")!;
          for (let i = 0; i < 30; i++)
            v.dispatchEvent(new Event(i % 2 ? "playing" : "waiting"));
        }, denied);
        await page.getByLabel("Playback settings").dispatchEvent("click");
        await page.getByText("Playback timeline").click();
        await expect(page.locator(".healthLog li")).toHaveCount(24);
        await expect(page.locator(".healthBars i").first()).toBeVisible();
        await page.getByText("Copy playback report").click();
        const data = denied
          ? await page.locator(".healthLog textarea").inputValue()
          : await page.evaluate(() => Reflect.get(window, "report157"));
        expect(data).not.toMatch(/https|googlevideo|Ocean|token|profile/);
        const report = JSON.parse(data);
        expect(Object.keys(report)).toEqual(["version", "events", "samples"]);
        expect(report.events).toHaveLength(24);
        expect(Object.keys(report.events[0]).sort()).toEqual([
          "at",
          "buffer",
          "name",
          "ready",
        ]);
      },
    );
});

test.describe("release 158 comment timestamps", () => {
  async function open(page: Page, extra: string[] = []) {
    await page.setViewportSize({ width: 320, height: 680 });
    const { tick } = await fixture(page, "Off");
    await tick(64);
    await page.route("**/relay", (route) => {
      const { url, body } = route.request().postDataJSON();
      if (!url.includes("/next") || !JSON.parse(body).continuation)
        return route.fallback();
      const contents = [
        "Cold start 0:03",
        "First 0:34 and 00:34",
        "Again 1:15",
        "Wave 1:15",
        "Third 1:15",
        "Spoiler 0:34 then 2:30",
        "Bad 3:20 3:21 https://example.com/0:40 0:99:15",
        "Near 1:00",
        ...extra,
      ].map((text, i) => ({
        commentRenderer: {
          commentId: "m" + i,
          authorText: { simpleText: "@viewer" + i },
          contentText: { simpleText: text },
        },
      }));
      return route.fulfill({
        json: {
          continuationContents: { itemSectionContinuation: { contents } },
        },
      });
    });
    await page.locator(".excerpt").click();
    await expect(
      page.getByText("Cold start", { exact: false }).first(),
    ).toBeVisible();
    await page.getByLabel("Find comments").click();
    await page.getByRole("button", { name: "Timestamps", exact: true }).click();
    return {
      cards: page.locator(".stampResult"),
      media: page.locator(".watch video"),
      tick,
    };
  }
  test("groups unique mentions and excludes invalid, URL and past-end times", async ({
    page,
  }) => {
    const { cards } = await open(page);
    await expect(cards.locator("strong")).toHaveText([
      "0:03",
      "0:34",
      "1:00",
      "1:15",
      "2:30",
    ]);
    const group = page.locator(".commentTimes details").first();
    await expect(group.locator("summary")).toContainText("· 2");
    await group.locator("summary").click();
    await expect(group.locator("p")).toHaveCount(2);
    expect(
      await page
        .locator(".commentTimes")
        .evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThan(2);
  });
  test("most mentioned recalculates for a text query", async ({ page }) => {
    const { cards } = await open(page);
    await page.getByLabel("Order timestamps").selectOption("Most mentioned");
    await expect(cards.first()).toContainText("1:15");
    await page.getByLabel("Search loaded comments").fill("viewer1");
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText("0:34");
  });
  test("chapter boundary belongs to the new chapter", async ({ page }) => {
    const { cards } = await open(page);
    await page.getByLabel("Filter by chapter").selectOption("75");
    await expect(cards.locator("strong")).toHaveText(["1:15", "2:30"]);
    await expect(cards.first()).toContainText("Waves");
  });
  test("nearest order is stable until manually updated", async ({ page }) => {
    const { cards, tick } = await open(page);
    await page.getByLabel("Order timestamps").selectOption("Nearest first");
    await expect(cards.first()).toContainText("1:00");
    await tick(145);
    await expect(cards.first()).toContainText("1:00");
    await page.getByRole("button", { name: /Update position/ }).click();
    await expect(cards.first()).toContainText("2:30");
  });
  test("hide later references excludes mixed comments too", async ({
    page,
  }) => {
    const { cards } = await open(page);
    await page.getByText("Hide later timestamps").click();
    await expect(cards.locator("strong")).toHaveText(["0:03", "0:34", "1:00"]);
    await expect(page.locator(".commentTimes")).not.toContainText("Spoiler");
    await expect(page.locator(".commentTimes details")).toHaveCount(0);
  });
  test("lead-in clamps to zero, return restores the first position without playing", async ({
    page,
  }) => {
    const { cards, media } = await open(page);
    await media.evaluate((v) => {
      Object.defineProperty(v, "paused", { get: () => true });
      (v as HTMLVideoElement).play = async () => {
        v.dataset.called = "yes";
      };
    });
    await page.getByLabel("Start before timestamp").selectOption("10");
    await cards.first().click();
    await expect(media).toHaveJSProperty("currentTime", 0);
    await cards.nth(3).click();
    await expect(media).toHaveJSProperty("currentTime", 65);
    await page.getByRole("button", { name: /Return to position/ }).click();
    await expect(media).toHaveJSProperty("currentTime", 64);
    await expect(media).not.toHaveAttribute("data-called", "yes");
    await expect(page.locator(".returnTime")).toHaveCount(0);
  });
  test("large discussions expand progressively", async ({ page }) => {
    const { cards } = await open(
      page,
      Array.from(
        { length: 35 },
        (_, i) => "Later 2:" + String(i).padStart(2, "0"),
      ),
    );
    await expect(cards).toHaveCount(30);
    await page.getByText("More timestamps").click();
    await expect(cards).toHaveCount(39);
  });
});

test.describe("release 159 preview preferences", () => {
  test.use({ hasTouch: true });
  async function setup(page: Page, opts: Record<string, unknown>) {
    await page.addInitScript(
      (o) =>
        localStorage.setItem(
          "itube:profile:00000000-0000-4000-8000-000000000001:previewOptions",
          JSON.stringify(o),
        ),
      opts,
    );
    return fixture(page, "Off", false, "", false);
  }
  const clip = (page: Page) => page.locator(".feedPlayback.ready video");
  test("scope can move previews from Home to Subscriptions", async ({
    page,
  }) => {
    await setup(page, { home: false, subscriptions: true });
    await page.waitForTimeout(900);
    await expect(clip(page)).toHaveCount(0);
    await page.getByRole("button", { name: "Subscriptions" }).click();
    await expect(clip(page)).toBeVisible();
  });
  test("long delay waits for scroll to settle", async ({ page }) => {
    await page.clock.install();
    await setup(page, { delay: 2000 });
    await page.clock.fastForward(1100);
    await expect(page.locator(".feedPlayback")).toHaveCount(0);
    await page.clock.fastForward(2200);
    await expect(clip(page)).toBeVisible();
  });
  test("preview cap excludes a seek and allows explicit continuation", async ({
    page,
  }) => {
    const { tick, stats } = await setup(page, { limit: 5 });
    await expect(clip(page)).toBeVisible();
    await clip(page).evaluate((v: HTMLVideoElement) => {
      Object.defineProperty(v, "paused", { get: () => !!v.dataset.paused });
      v.pause = () => {
        v.dataset.paused = "yes";
        v.dispatchEvent(new Event("pause"));
      };
      v.play = async () => {
        delete v.dataset.paused;
        v.dispatchEvent(new Event("playing"));
      };
    });
    await tick(1);
    await tick(60);
    for (let i = 61; i <= 63; i++) await tick(i);
    await expect(clip(page)).toHaveJSProperty("paused", false);
    await tick(64);
    await expect(clip(page)).toHaveJSProperty("paused", true);
    await page.getByLabel("Resume preview").click();
    for (let i = 65; i < 73; i++) await tick(i);
    await expect(clip(page)).toHaveJSProperty("paused", false);
    expect(stats.writes).toBe(0);
  });
  test("preferred caption track and initial off state", async ({ page }) => {
    await setup(page, { language: "de", captions: false });
    await expect(clip(page)).toBeVisible();
    await clip(page).evaluate((v: HTMLVideoElement) => {
      v.addTextTrack("captions", "English", "en");
      v.addTextTrack("subtitles", "Deutsch", "de-AT");
      v.dispatchEvent(new Event("loadedmetadata"));
    });
    const cc = page.getByLabel("Preview captions");
    await expect(cc).toHaveAttribute("aria-pressed", "false");
    await cc.click();
    await expect
      .poll(() =>
        clip(page).evaluate((v: HTMLVideoElement) =>
          Array.from(v.textTracks, (t) => t.mode),
        ),
      )
      .toEqual(["disabled", "showing"]);
  });
  test("gesture restarts blocked autoplay silently", async ({ page }) => {
    await page.clock.install();
    await setup(page, {});
    await page.evaluate(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = async function () {
        HTMLMediaElement.prototype.play = play;
        throw new DOMException("blocked", "NotAllowedError");
      };
    });
    await page.clock.fastForward(1200);
    await page.getByRole("button", { name: "Play preview" }).tap();
    await expect(clip(page)).toBeVisible();
    await expect(clip(page)).toHaveJSProperty("muted", true);
  });
  test("stalled events cannot keep a failed preview alive", async ({
    page,
  }) => {
    await page.clock.install();
    await setup(page, {});
    await page.clock.fastForward(1200);
    await expect(clip(page)).toBeVisible();
    await clip(page).dispatchEvent("waiting");
    await page.clock.fastForward(6000);
    await clip(page).dispatchEvent("waiting");
    await page.clock.fastForward(4200);
    await expect(clip(page)).toHaveCount(0);
    await expect(page.getByText("Ocean sunset")).toBeVisible();
  });
  test("progress clears a stale wait even without playing", async ({
    page,
  }) => {
    await page.clock.install();
    const { tick } = await setup(page, {});
    await page.clock.fastForward(1200);
    await expect(clip(page)).toBeVisible();
    await clip(page).dispatchEvent("waiting");
    await tick(2);
    await page.clock.fastForward(10500);
    await expect(clip(page)).toBeVisible();
  });
  test("settings persist independently of preview history", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    await fixture(page, "Off", false, "", false);
    const open = async () => {
      await page.getByLabel("Settings", { exact: true }).click();
      await page.getByText("Feed and previews", { exact: true }).click();
      await page.getByText("Customize previews").click();
    };
    await open();
    await page.getByLabel("Start delay").selectOption("1000");
    await page.getByLabel("Pause preview after").selectOption("20");
    await page.getByLabel("Preview caption language").selectOption("de");
    await page.getByLabel("Start with captions").uncheck();
    await page.getByLabel("Search previews").uncheck();
    await page.reload();
    await open();
    await expect(page.getByLabel("Start delay")).toHaveValue("1000");
    await expect(page.getByLabel("Pause preview after")).toHaveValue("20");
    await expect(page.getByLabel("Preview caption language")).toHaveValue("de");
    await expect(page.getByLabel("Start with captions")).not.toBeChecked();
    await expect(page.getByLabel("Search previews")).not.toBeChecked();
    await expect(
      page.getByRole("switch", { name: "Preview watch history" }),
    ).not.toBeChecked();
  });
});

test.describe("release 160 settings navigation", () => {
  test.use({ hasTouch: true });
  async function open(page: Page) {
    await fixture(page, "Off", false, "", false);
    await page.getByLabel("Settings", { exact: true }).click();
    const input = page.getByLabel("Search settings");
    await input.tap();
    return input;
  }
  const match = (page: Page, id: string) =>
    page.locator('[data-jump="match-' + id + '"]');
  const back = (page: Page) => page.getByLabel("Back to settings").click();
  test("every signed-in destination lands at a real control", async ({
    page,
  }) => {
    test.setTimeout(80000);
    await open(page);
    const ids = await page
      .locator('[data-jump^="match-"]')
      .evaluateAll((els) =>
        els.map((el) => (el as HTMLElement).dataset.jump!.slice(6)),
      );
    expect(ids).toHaveLength(34);
    for (const id of ids) {
      await match(page, id).click();
      const focused = page.locator('[data-setting="' + id + '"].settingFocus');
      await expect(focused, id).toBeVisible();
      await expect(focused, id).toBeInViewport();
      await back(page);
    }
  });
  test("local bilingual search and Enter leave lock playback unchanged", async ({
    page,
  }) => {
    const input = await open(page);
    await input.fill("SPERRBILDSCHIRM audio");
    await expect(match(page, "lock")).toBeVisible();
    await input.press("Enter");
    await expect(page.getByLabel("Keep playing when locked")).toBeChecked();
    await back(page);
    await expect(input).toHaveValue("SPERRBILDSCHIRM audio");
    await expect(match(page, "lock")).toBeFocused();
  });
  test("nested controls open safely and restore the results", async ({
    page,
  }) => {
    const input = await open(page);
    await input.fill("hide mixes");
    await match(page, "mixes").click();
    await expect(page.getByLabel("Hide mixes")).not.toBeChecked();
    await expect(page.locator("details.feedChoices")).toHaveJSProperty(
      "open",
      true,
    );
    await back(page);
    await expect(input).toHaveValue("hide mixes");
  });
  test("filter by section and reset an empty search on a narrow phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    const input = await open(page);
    expect(
      await page
        .locator(".settingScopes button")
        .evaluateAll((els) =>
          els.every((el) => el.scrollWidth <= el.clientWidth + 1),
        ),
    ).toBe(true);
    await page.locator(".settingScopes").getByText("Playback and data").click();
    await expect(match(page, "theme")).toHaveCount(0);
    await input.fill("theme");
    await page.getByText("Show all settings").click();
    await expect(match(page, "theme")).toBeVisible();
    expect(
      await page
        .locator("dialog")
        .evaluate((d) => d.scrollWidth - d.clientWidth),
    ).toBeLessThan(2);
  });
  test("reorder, undo and persist pinned destinations without saving queries", async ({
    page,
  }) => {
    const input = await open(page);
    for (const id of ["lock", "theme"]) {
      await match(page, id)
        .locator("..")
        .getByLabel(/^Pin ·/)
        .click();
    }
    await input.fill("privateTestWord");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    const pins = page.locator('[data-jump^="pin-"]');
    await page.getByLabel("Move to top · Theme").click();
    await expect(pins.first()).toHaveAttribute("data-jump", "pin-theme");
    await page.getByText("Undo shortcut change").click();
    await expect(pins.first()).toHaveAttribute("data-jump", "pin-lock");
    expect(
      await page.evaluate(() => JSON.stringify(localStorage)),
    ).not.toContain("privateTestWord");
    await page.reload();
    await page.getByLabel("Settings", { exact: true }).click();
    await expect(pins).toHaveCount(2);
    await pins.first().tap();
    await expect(page.locator('[data-setting="lock"]')).toBeFocused();
  });
  test("recent matches are temporary and can be cleared", async ({ page }) => {
    await open(page);
    await match(page, "power").click();
    await back(page);
    await expect(page.locator('[data-jump="recent-power"]')).toBeVisible();
    await page.locator(".settingsFinder h3 button").click();
    await expect(page.locator('[data-jump="recent-power"]')).toHaveCount(0);
  });
  test("guest search omits account tools and another profile's pins", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:settingsPins",
        '["theme"]',
      ),
    );
    await page.route("**/relay", (r) => {
      const { url } = r.request().postDataJSON();
      if (url.includes("sw.js_data"))
        return r.fulfill({
          body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
        });
      const responseContext = {
        mainAppWebResponseContext: { loggedOut: true },
      };
      return r.fulfill({ json: { responseContext } });
    });
    await page.goto("/");
    await page.getByLabel("Settings", { exact: true }).click();
    await expect(page.locator('[data-jump="pin-theme"]')).toHaveCount(0);
    await page.getByLabel("Search settings").click();
    for (const id of ["previewHistory", "account", "compare"])
      await expect(match(page, id)).toHaveCount(0);
    await match(page, "guest").click();
    await expect(page.locator('[data-setting="guest"]')).toBeFocused();
  });
  test("German settings accept English search terms and show translated targets", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 680 });
    await page.addInitScript(() =>
      localStorage.setItem("itube:language", "de"),
    );
    await fixture(page, "Off", false, "", false);
    await page.getByLabel("Einstellungen", { exact: true }).click();
    await page.getByLabel("Einstellungen suchen").fill("background audio");
    await expect(match(page, "lock")).toContainText(
      "Bei gesperrtem Bildschirm weiterspielen",
    );
    await match(page, "lock").click();
    await expect(page.locator('[data-setting="lock"]')).toBeFocused();
  });
});

test.describe("release 160 feed metadata", () => {
  for (const width of [320, 375, 390, 430]) {
    test(
      "German view icon and full upload age at " + width,
      async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await page.addInitScript(() =>
          localStorage.setItem("itube:language", "de"),
        );
        await fixture(page, "Off", false, "", false, [
          ["39K views", "13 hours ago"],
          ["115 Tsd. Aufrufe", "vor 9 Stunden"],
        ]);
        const stats = page.locator(".feedStats");
        await expect(stats.locator(".feedCount")).toHaveText([
          "39 Tsd.",
          "115 Tsd.",
        ]);
        await expect(stats.locator(".feedAge")).toHaveText([
          "vor 13 Std.",
          "vor 9 Std.",
        ]);
        await expect(stats.locator("svg")).toHaveCount(2);
        await expect(stats.first()).toHaveAttribute(
          "title",
          "39 Tsd. Aufrufe · vor 13 Std.",
        );
        expect(
          await stats
            .locator("span")
            .evaluateAll((els) =>
              els.every(
                (el) =>
                  el.clientWidth > 0 &&
                  el.scrollWidth <= el.clientWidth + 1 &&
                  el.getBoundingClientRect().right <= innerWidth,
              ),
            ),
        ).toBe(true);
        if (width >= 375)
          expect(
            await stats.evaluateAll((els) =>
              els.every((el) => el.getBoundingClientRect().height < 25),
            ),
          ).toBe(true);
      },
    );
  }
  test("English counts and non-view labels remain distinct", async ({
    page,
  }) => {
    await fixture(page, "Off", false, "", false, [
      ["1.2M views", "2 weeks ago"],
      ["800 watching", "Live"],
    ]);
    await expect(page.locator(".feedCount")).toHaveText("1.2M");
    await expect(page.locator(".feedAge")).toHaveText("2w ago");
    await expect(page.locator(".byline").last()).toContainText(
      "800 watching · Live",
    );
  });
});

test.describe("release 161 · plan a break", () => {
  async function openPlan(page: Page) {
    await fixture(page, "Off", false, "", false, [
      ["39K views", "13 hours ago"],
      ["14K views", "4 days ago"],
    ]);
    await expect(page.locator(".feedCount")).toHaveCount(2);
    await page.getByText("Plan a break", { exact: true }).click();
    return page.locator(".breakPlan");
  }
  test("budget, inclusion and invalid input", async ({ page }) => {
    const d = await openPlan(page);
    await expect(d.getByRole("status")).toContainText("14:30 / 30:00");
    await d.getByText("10 min", { exact: true }).click();
    await expect(d.locator(".breakEntry")).toHaveText(/Ocean sunset/);
    await d.getByLabel("Must include").selectOption("12345678901");
    await expect(d.locator(".breakEntry")).toHaveText(/Lake/);
    const field = d.getByLabel("Break length in minutes");
    await field.fill("181");
    await expect(d.getByRole("status")).toContainText("Enter 1");
    await expect(d.getByText("Play this plan")).toHaveCount(0);
    await field.fill("4");
    await expect(d.getByRole("status")).toContainText(
      "Change the required video",
    );
    await expect(d.getByText("Play this plan")).toHaveCount(0);
    await d.getByLabel("Must include").selectOption("");
    await expect(d.getByRole("status")).toContainText("Nothing fits");
  });
  test("search by creator and skip with undo", async ({ page }) => {
    const d = await openPlan(page);
    await d.getByLabel("Filter by video or creator").fill("BLUE sunset");
    await expect(d.locator(".breakEntry")).toHaveCount(1);
    await d.getByLabel("Skip and refill · Ocean sunset").click();
    await expect(d.locator(".breakEntry")).toHaveCount(0);
    await d.getByText(/Undo last skip/).click();
    await expect(d.locator(".breakEntry")).toHaveCount(1);
  });
  test("start in the requested order", async ({ page }) => {
    const d = await openPlan(page);
    await d.getByLabel("Move to top · Lake").click();
    await expect(d.locator(".breakEntry").first()).toContainText("Lake");
    await d.getByText("Play this plan").click();
    await expect(page.locator(".watch .title h1")).toHaveText("Lake");
    await expect(d).toHaveCount(0);
  });
  test("German compact sheet", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 690 });
    await page.addInitScript(() =>
      localStorage.setItem("itube:language", "de"),
    );
    await fixture(page, "Off", false, "", false, [
      ["39K views", "13 hours ago"],
      ["14K views", "4 days ago"],
    ]);
    await expect(page.locator(".feedCount")).toHaveCount(2);
    await page.getByText("Pause planen", { exact: true }).click();
    await expect(page.getByText("Auswahl abspielen")).toBeVisible();
    expect(
      await page
        .locator(".breakPlan")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
  });
});

import { candidates, fillTime } from "../src/breakPlan";
test("release 161 · optimal fit, creator limits and incomplete metadata", () => {
  const items = [
    "8:00",
    "6:00",
    "4:00",
    "1:00",
    "LIVE",
    "2:00",
    "3:00",
    "4:30",
    "0:00",
    "7:70",
  ].map((duration, i) => ({
    title: "Video",
    duration,
    id: String(i),
    channel: i === 2 ? "1" : String(i),
    by: "Artist",
    progress: i === 3 ? 10 : 0,
    stats: "",
    live: i === 5,
    short: i === 6,
    upcoming: i === 7 ? 9876543210 : undefined,
  }));
  const rows = candidates([...items, items[0]], (v) => v.progress);
  expect(rows.map((r) => r.v.id)).toEqual(["0", "1", "2", "3"]);
  expect(rows[3].watched).toBe(true);
  expect(fillTime(rows, 600, false).map((r) => r.v.id)).toEqual(["1", "2"]);
  expect(fillTime(rows, 600, true).map((r) => r.v.id)).toEqual(["0", "3"]);
  expect(fillTime(rows, 59, false)).toEqual([]);
});

test.describe("release 162 · playback resilience", () => {
  for (const mode of [
    "late",
    "paused",
    "seek",
    "hidden",
    "invalid",
    "throws",
    "too late",
    "moved",
  ]) {
    test("second HLS check · " + mode, async ({ page }) => {
      await page.clock.install();
      const { tick } = await fixture(page, "Off");
      await tick(28);
      const calls = lookups(page);
      const el = page.locator("video");
      await el.evaluate((v) => v.dispatchEvent(new Event("waiting")));
      await page.clock.fastForward(950);
      const ranges = async () =>
        el.evaluate((v, mode) => {
          Object.defineProperty(v, "buffered", {
            configurable: true,
            get: () => {
              if (mode === "throws") throw new DOMException("detached");
              return {
                length: 2,
                start: (i: number) => (i ? 28.2 : 1),
                end: (i: number) =>
                  i ? (mode === "invalid" ? Infinity : 42) : 28,
              };
            },
          });
          if (mode === "paused") v.dispatchEvent(new Event("pause"));
          if (mode === "seek") v.dispatchEvent(new Event("seeking"));
          if (mode === "hidden") window.dispatchEvent(new Event("pagehide"));
        }, mode);
      if (mode !== "too late") await ranges();
      if (mode === "moved") await tick(28.6);
      await page.clock.fastForward(1200);
      if (mode === "too late") {
        await ranges();
        await page.clock.fastForward(1100);
      }
      await expect(el).toHaveJSProperty(
        "currentTime",
        mode === "late" ? 28.22 : mode === "moved" ? 28.6 : 28,
      );
      expect(calls).toHaveLength(0);
    });
  }
  test("optional quality failure does not interrupt start or close", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.addInitScript(() =>
      Object.defineProperty(
        HTMLVideoElement.prototype,
        "getVideoPlaybackQuality",
        {
          configurable: true,
          value() {
            throw new Error("no frame metrics");
          },
        },
      ),
    );
    const { tick } = await fixture(page, "Off");
    await tick(43);
    await page.getByLabel("Playback settings").dispatchEvent("click");
    await page.getByText("Playback timeline").click();
    await expect(page.locator(".healthLog")).toContainText("No frame data");
    await page.keyboard.press("Escape");
    await page.getByLabel("Minimize").click();
    await page.getByLabel("Close player").click();
    expect(errors).toEqual([]);
  });
  test("coalesced counters, frozen copy, issue filter and live update", async ({
    page,
  }) => {
    await page.clock.install();
    await fixture(page, "Off");
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) =>
            Reflect.set(window, "data162", text),
        },
      });
      const v = document.querySelector("video")!;
      let frames = 0;
      Object.defineProperty(v, "getVideoPlaybackQuality", {
        value: () => ({
          totalVideoFrames: (frames += 100),
          droppedVideoFrames: frames / 50,
        }),
      });
      for (const name of ["waiting", "playing"])
        v.dispatchEvent(new Event(name));
    });
    await page.getByLabel("Playback settings").dispatchEvent("click");
    await page.getByText("Playback timeline").click();
    const d = page.locator(".healthLog");
    await expect(d).toContainText("(2.0%)");
    await expect(d.locator("i[data-drops=true]").first()).toBeVisible();
    await d.getByText("Freeze readings").click();
    await d.getByText("Issues only").click();
    await expect(d.locator("li").filter({ hasText: "Waiting" })).toHaveCount(1);
    await expect(d.locator("li").filter({ hasText: "Playing" })).toHaveCount(0);
    await page
      .locator("video")
      .evaluate((v) => v.dispatchEvent(new Event("stalled")));
    await d.getByText("Copy playback report").click();
    const report = JSON.parse(
      await page.evaluate(() => Reflect.get(window, "data162")),
    );
    expect(report.events.some((e: any) => e.name === "Playing")).toBe(true);
    expect(report.events.some((e: any) => e.name === "Stalled")).toBe(false);
    expect(report.samples.at(-1).quality.frames).toBeGreaterThanOrEqual(200);
    expect(JSON.stringify(report)).not.toMatch(
      /https|googlevideo|Ocean|token|profile/,
    );
    await d.getByText("Resume updates").click();
    await expect(d.locator("li").filter({ hasText: "Stalled" })).toHaveCount(1);
  });
});

test("release 162 · invalid playback counters and reset", async ({ page }) => {
  await fixture(page, "Off");
  await page.evaluate(() => {
    const v = document.querySelector("video")!;
    let q = { totalVideoFrames: 50, droppedVideoFrames: 100 };
    Object.defineProperty(v, "getVideoPlaybackQuality", { value: () => q });
    v.dispatchEvent(new Event("waiting"));
    q = { totalVideoFrames: 400, droppedVideoFrames: 4 };
    v.dispatchEvent(new Event("playing"));
    q = { totalVideoFrames: 100, droppedVideoFrames: 1 };
    v.dispatchEvent(new Event("waiting"));
  });
  await page.getByLabel("Playback settings").dispatchEvent("click");
  await page.getByText("Playback timeline").click();
  await expect(page.locator(".healthLog")).toContainText("5 / 500 (1.0%)");
});

test.describe("release 164 · search preferences", () => {
  test("individual deletion drops cached thumbnails and discoveries from suggestions", async ({
    page,
  }) => {
    const { field, controls } = await setup(page);
    await controls.locator("select").selectOption("local");
    await page.getByLabel("Remove search Café Oslo").click();
    await field.fill("bean");
    await expect(page.locator(".suggestions")).toHaveCount(0);
    await field.fill("oslo");
    await expect(page.locator(".suggestions strong")).toHaveText([
      "oslo cafe guide",
    ]);
    await expect(page.locator(".suggestions img")).toHaveCount(0);
    expect(
      await page.evaluate(
        (p) => localStorage.getItem(p + "searchPreviews"),
        prefix,
      ),
    ).toBe("[]");
  });
  const prefix = "itube:profile:00000000-0000-4000-8000-000000000001:";
  async function setup(page: Page) {
    await fixture(page, "Off", false, "", false);
    await page.evaluate((p) => {
      localStorage.setItem(
        p + "search",
        JSON.stringify(["Café Oslo", "oslo cafe guide", "Berlin"]),
      );
      localStorage.setItem(
        p + "searchPreviews",
        JSON.stringify([["Café Oslo", "abcdefghijk"]]),
      );
      localStorage.setItem(
        p + "foundVideos",
        JSON.stringify([
          { id: "abcdefghijk", title: "Bean roasting" },
          { id: "12345678901", title: "Berlin walks" },
        ]),
      );
      localStorage.setItem(
        p + "discoverySources",
        JSON.stringify({ abcdefghijk: "Café Oslo", "12345678901": "Berlin" }),
      );
    }, prefix);
    const calls: string[] = [];
    await page.route("**/relay", (r) => {
      const { url } = r.request().postDataJSON();
      if (url.includes("suggestqueries")) {
        calls.push(url);
        return r.fulfill({
          body: 'window.google.ac.h(["oslo",[["oslo holiday"]]])',
        });
      }
      if (url.includes("/search"))
        return r.fulfill({
          json: {
            contents: [
              {
                videoRenderer: {
                  title: { simpleText: "New result title" },
                  videoId: "xyzxyzxyzxy",
                },
              },
            ],
          },
        });
      return r.fallback();
    });
    await page.getByLabel("Search", { exact: true }).click();
    await page.locator(".searchControl > summary").click();
    return {
      calls,
      field: page.locator('input[name="q"]'),
      controls: page.locator(".searchControl"),
    };
  }
  test("local matching, keyboard cancel and suggestions off", async ({
    page,
  }) => {
    const { calls, field, controls } = await setup(page);
    await controls.locator("select").selectOption("local");
    await field.fill("oslo caf");
    await expect(page.locator(".suggestions strong")).toHaveText([
      "oslo cafe guide",
      "Café Oslo",
    ]);
    await field.press("ArrowDown");
    await field.press("Escape");
    await expect(field).toHaveValue("");
    await controls.locator("select").selectOption("off");
    await field.fill("oslo");
    await page.waitForTimeout(320);
    await expect(page.locator(".suggestions")).toHaveCount(0);
    expect(calls).toHaveLength(0);
  });
  test("paused searches submit without saving results or restoring the search", async ({
    page,
  }) => {
    const { field, controls } = await setup(page);
    await controls.getByRole("checkbox").check();
    await field.fill("temporary query");
    await field.press("Enter");
    await expect(
      page.getByText("New result title", { exact: true }).first(),
    ).toBeVisible();
    const saved = await page.evaluate(
      (p) =>
        ["search", "foundVideos", "searchPreviews", "discoverySources"]
          .map((k) => localStorage.getItem(p + k))
          .join(" "),
      prefix,
    );
    expect(saved).not.toMatch(/temporary query|xyzxyzxyzxy|New result title/);
    expect(saved).toContain("Berlin");
    await page.evaluate(() => sessionStorage.setItem("test-relaunch", "yes"));
    await expect
      .poll(() =>
        page.evaluate(() => !!localStorage.getItem("itube:snapshot:visits")),
      )
      .toBe(true);
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.locator('input[name="q"]')).toHaveValue("");
    await expect(page.getByText(/History paused/)).toBeVisible();
  });
  test("batch deletion removes related results and preserves others", async ({
    page,
  }) => {
    const { field, controls } = await setup(page);
    await controls.getByText("Manage recent searches").click();
    await controls.getByLabel("Café Oslo", { exact: true }).check();
    await controls.getByLabel("oslo cafe guide", { exact: true }).check();
    await controls.getByText("Delete selected searches · 2").click();
    expect(
      await page.evaluate(
        (p) => JSON.parse(localStorage.getItem(p + "search")!),
        prefix,
      ),
    ).toEqual(["Berlin"]);
    expect(
      await page.evaluate(
        (p) => localStorage.getItem(p + "foundVideos"),
        prefix,
      ),
    ).not.toContain("Bean roasting");
    await controls.locator("select").selectOption("local");
    await field.fill("ber");
    await expect(page.locator(".suggestions strong")).toHaveText([
      "Berlin",
      "Berlin walks",
    ]);
  });
  test("bare links never reach suggestion or history paths", async ({
    page,
  }) => {
    const { field, calls } = await setup(page);
    await field.fill("youtu.be/abcdefghijk?t=42");
    await expect(page.getByText("Open video in iTube")).toBeVisible();
    await field.fill("See this youtube.com/watch?v=abcdefghijk");
    await expect(page.getByText("Review links")).toBeVisible();
    await page.waitForTimeout(350);
    expect(calls).toHaveLength(0);
  });
  test("German compact controls and isolated preferences", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await page.addInitScript(() =>
      localStorage.setItem("itube:language", "de"),
    );
    await fixture(page, "Off", false, "", false);
    await page
      .locator("header button")
      .filter({ has: page.locator(".lucide-search") })
      .first()
      .click();
    await page.getByText("Suchoptionen", { exact: true }).click();
    const d = page.locator(".searchControl");
    await d.locator("select").selectOption("local");
    expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    expect(
      await page.evaluate(() =>
        localStorage.getItem("itube:profile:guest:searchPrefs"),
      ),
    ).toBeNull();
  });
});

test.describe("Mix playback", () => {
  // Mocked relay traffic must reach Playwright even on WebKit.
  test.use({ serviceWorkers: "block" });
  for (const mode of [
    "plan",
    "plan play",
    "compact",
    "save",
    "clipboard",
    "queue",
    "filters",
    "tv",
    "tv without metadata",
    "tv mismatch",
    "web",
    "mobile",
    "missing",
    "search",
    "guest",
    "signed out",
  ]) {
    test("release 166 Mix · " + mode, async ({ page }) => {
      const guest = mode === "guest";
      if (!guest) await fixture(page, "Off", false, "", false);
      else {
        await page.route("https://**/*", (r) => r.abort());
        await page.route("**/relay", (r) =>
          r.fulfill({
            body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
          }),
        );
      }
      const playlistId = "RDgenerated123456",
        videoId = "01234567890";
      const lookups: any[] = [];
      const reports: any[] = [];
      await page.route("**/diagnostics", (r) => {
        reports.push(r.request().postDataJSON());
        return r.fulfill({ status: 204 });
      });
      await page.route("**/relay", (r) => {
        const { url, body, headers } = r.request().postDataJSON();
        const watchEndpoint = { playlistId, videoId };
        if (url.includes("/browse"))
          return r.fulfill({
            json: {
              contents: [
                {
                  radioRenderer: {
                    playlistId,
                    title: { simpleText: "My station" },
                    navigationEndpoint: { watchEndpoint },
                  },
                },
              ],
            },
          });
        if (url.includes("/search"))
          return r.fulfill({
            json: {
              contents: [
                {
                  lockupViewModel: {
                    contentId: videoId,
                    contentType: "LOCKUP_CONTENT_TYPE_MUSIC",
                    metadata: {
                      lockupMetadataViewModel: {
                        title: { content: "Mix song" },
                      },
                    },
                    rendererContext: {
                      commandContext: {
                        onTap: { innertubeCommand: { watchEndpoint } },
                      },
                    },
                  },
                },
              ],
            },
          });
        if (
          !url.includes("/next") ||
          JSON.parse(body).playlistId !== playlistId
        )
          return r.fallback();
        const req = JSON.parse(body);
        const client = req.context.client.clientName;
        lookups.push([client, req.videoId, !!headers.authorization]);
        if (client === "TVHTML5") {
          const tile = (id: string, title: string, list = playlistId) => ({
            tileRenderer: {
              metadata: {
                tileMetadataRenderer: { title: { simpleText: title } },
              },
              onSelectCommand: {
                watchEndpoint: { videoId: id, playlistId: list },
              },
            },
          });
          const shelf = (items: unknown[]) => ({
            shelfRenderer: { content: { horizontalListRenderer: { items } } },
          });
          const items =
            mode.startsWith("tv") || mode === "signed out"
              ? [
                  tile(videoId, "First"),
                  tile("22222222222", "Second"),
                  tile("33333333333", "Wrong list", "RDelsewhere"),
                  tile(videoId, "Duplicate"),
                  tile("44444444444", "Third"),
                  tile("short", "Bad id"),
                  tile("55555555555", "Last"),
                ]
              : [];
          return r.fulfill({
            json: {
              responseContext: {
                mainAppWebResponseContext: { loggedOut: mode === "signed out" },
              },
              contents: {
                singleColumnWatchNextResults: {
                  playlist:
                    mode === "tv without metadata"
                      ? undefined
                      : {
                          playlist: {
                            playlistId:
                              mode === "tv mismatch" ? "RDwrong" : playlistId,
                          },
                        },
                  pivot: {
                    sectionListRenderer: {
                      contents: [
                        shelf([tile("77777777777", "Suggestion", "RDother")]),
                        shelf(items),
                      ],
                    },
                  },
                },
              },
            },
          });
        }
        const entry = (id: string, title: string) => ({
          playlistPanelVideoRenderer: {
            title: { simpleText: title },
            videoId: id,
            lengthText: mode.startsWith("plan") && title !== "Last"
              ? { simpleText: title === "Second" ? "8:00" : "5:00" }
              : undefined,
          },
        });
        const content = [
          entry(videoId, "First"),
          entry("22222222222", "Second"),
          entry(videoId, "Repeat"),
          {
            playlistPanelVideoRenderer: {
              videoId: "33333333333",
              title: { simpleText: "Unavailable" },
              isPlayable: false,
            },
          },
          {
            playlistPanelVideoWrapperRenderer: {
              primaryRenderer: entry("44444444444", "Third"),
            },
          },
          entry("55555555555", "Last"),
        ];
        const panel = {
          playlistId:
            mode === "mobile" && client === "WEB" ? "RDanother" : playlistId,
          contents: mode === "missing" ? [] : content,
        };
        return r.fulfill({
          json: {
            responseContext: {
              mainAppWebResponseContext: {
                loggedOut: guest || mode === "signed out",
              },
            },
            contents: {
              [client === "WEB"
                ? "twoColumnWatchNextResults"
                : "singleColumnWatchNextResults"]: {
                playlist: { playlist: panel },
                other: entry("66666666666", "Outside the Mix"),
              },
            },
          },
        });
      });
      if (guest) await page.goto("/");
      else if (mode === "search") {
        await page.getByLabel("Search", { exact: true }).click();
        await page.getByLabel("Search YouTube").fill("mix");
        await page.getByLabel("Search YouTube").press("Enter");
      } else await page.getByLabel("Refresh", { exact: true }).click();
      if (!guest)
        await page.evaluate(() =>
          localStorage.setItem("itube:reportErrors", "true"),
        );
      if (mode === "clipboard") {
        await page.evaluate(() => {
          Object.defineProperty(navigator, "clipboard", {
            value: {
              readText: async () =>
                "https://youtu.be/01234567890?list=RDgenerated123456&si=private-flag&t=30 https://youtube.com/playlist?list=RDgenerated123456",
              writeText: async () => {
                throw new Error("blocked");
              },
            },
          });
        });
        await page.getByLabel("Paste YouTube link", { exact: true }).click();
        const dialog = page.getByRole("dialog");
        await expect(dialog.getByText("Play now")).toBeVisible();
        expect(lookups).toHaveLength(0);
        await dialog.getByText(/Open Mix/).click();
      } else await page.locator(".homeCollection").first().click();
      if (mode === "missing" || mode === "signed out") {
        await expect(
          page.getByText("Couldn’t load this Mix. Try again."),
        ).toBeVisible();
        await expect
          .poll(() => reports.map((r) => r.code))
          .toContain("mix_load");
        expect(lookups.map((x) => x[0])).toEqual(["TVHTML5", "WEB", "MWEB"]);
        await expect(page.locator(".watch video")).toHaveCount(0);
        await page.getByRole("button", { name: "Play starting video" }).click();
        await expect(page.locator(".watch video")).toHaveCount(1);
        return;
      }
      await expect(page.locator(".grid .card .caption strong")).toHaveText([
        "First",
        "Second",
        "Third",
        "Last",
      ]);
      expect(lookups).toEqual(
        (guest
          ? ["WEB"]
          : mode === "tv" || mode === "tv without metadata"
            ? ["TVHTML5"]
            : mode === "mobile"
              ? ["TVHTML5", "WEB", "MWEB"]
              : ["TVHTML5", "WEB"]
        ).map((c) => [c, videoId, !guest]),
      );
      const tools = page.locator(".mixTools");
      if (mode.startsWith("plan")) {
        await page.setViewportSize({ width: 320, height: 740 });
        const plan = tools.locator(".mixPlan");
        await plan.locator("summary").click();
        await plan.getByLabel("Time budget").selectOption("10");
        await plan.getByText("Fill remaining time").click();
        const picked = plan.locator(".planList").first().locator("div > span");
        await expect(picked).toHaveCount(2);
        await expect(picked.first()).toContainText("First");
        await expect(picked.last()).toContainText("Third");
        await plan.getByLabel("Move up · Third").click();
        await expect(picked.first()).toContainText("Third");
        await tools.getByRole("searchbox").fill("Last");
        await plan.getByText("Add matches").click();
        await expect(picked).toHaveCount(3);
        await expect(plan.getByRole("status")).toContainText("Unknown duration");
        await plan.getByText("Undo edit").click();
        await expect(picked).toHaveCount(2);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
        if (mode === "plan") {
          await plan.getByText("Append").click();
        } else {
          await plan.getByText("Play selection").click();
          await page.getByLabel("Minimize").click();
        }
        await page.getByRole("button", { name: "Queue", exact: true }).click();
        await expect(page.locator(".queueItem strong")).toHaveText(
          mode === "plan" ? ["Third", "First"] : ["First"],
        );
      }
      if (mode === "clipboard") {
        await tools.getByRole("button", { name: "Copy Mix link" }).click();
        await expect(tools.getByRole("textbox")).toHaveValue(
          "https://www.youtube.com/watch?v=01234567890&list=RDgenerated123456",
        );
      }
      if (mode === "filters") {
        await page.evaluate(() =>
          localStorage.setItem(
            "itube:profile:00000000-0000-4000-8000-000000000001:pos:22222222222",
            JSON.stringify({ time: 40, length: 100 }),
          ),
        );
        await tools.getByText("Unwatched").click();
        await expect(page.locator(".grid .card .caption strong")).toHaveText([
          "First",
          "Third",
          "Last",
        ]);
        await tools.getByRole("searchbox").fill("missing");
        await expect(tools.getByLabel("Queue next")).toBeDisabled();
        await expect(page.locator(".playGroup")).toHaveCount(0);
        await tools.getByRole("searchbox").fill("THI");
        await expect(page.locator(".grid .card .caption strong")).toHaveText([
          "Third",
        ]);
      }
      if (mode === "save" || guest) {
        await tools.getByLabel("Save Mix").click();
        await expect(tools.getByLabel("Save Mix")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        const keys = await page.evaluate(() =>
          Object.keys(localStorage).filter((k) => k.endsWith(":savedMixes")),
        );
        expect(keys).toHaveLength(1);
        expect(keys[0].includes(":guest:")).toBe(guest);
        await page.getByRole("button", { name: "You", exact: true }).click();
        const shelf = page.locator(".mixSaved");
        await shelf.getByText("My station").click();
        await expect(tools.getByLabel("Save Mix")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await page.getByRole("button", { name: "You", exact: true }).click();
        await shelf.getByLabel(/Remove Mix/).click();
        await expect(shelf).toHaveCount(0);
      }
      if (mode === "compact") {
        await tools.getByLabel("Compact tracks").click();
        await page.setViewportSize({ width: 320, height: 760 });
        await expect(page.locator(".mixTracks strong")).toHaveText([
          "First",
          "Second",
          "Third",
          "Last",
        ]);
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(320);
        if (process.env.MIX_CAPTURE)
          await page.screenshot({ path: "/tmp/compact167.png" });
        await page.locator(".mixTracks strong").nth(1).click();
        await page.getByLabel("Minimize").click();
        await page.getByRole("button", { name: "Queue", exact: true }).click();
        await expect(page.locator(".queueItem strong")).toHaveText([
          "Third",
          "Last",
        ]);
      }
      if (mode === "queue") {
        await tools.getByLabel("Add to queue").click();
        await tools.getByRole("searchbox").fill("Third");
        await tools.getByLabel("Queue next").click();
        await page.getByRole("button", { name: "Queue", exact: true }).click();
        await expect(page.locator(".queueItem strong")).toHaveText([
          "Third",
          "First",
          "Second",
          "Last",
        ]);
      }
      if (mode === "mobile") {
        await expect
          .poll(() => reports.map((r) => r.code))
          .toContain("mix_fallback");
        expect(JSON.stringify(reports)).not.toContain(videoId);
      }
      if (mode === "web" || mode === "tv") {
        await page.locator(".grid .card").nth(1).click();
        await page.getByLabel("Minimize").click();
        await page.getByRole("button", { name: "Queue", exact: true }).click();
        await expect(page.locator(".queueItem strong")).toHaveText([
          "Third",
          "Last",
        ]);
      }
    });
  }
});

for (const mode of [
  "backward seek",
  "long seek",
  "late pause",
  "late playing",
  "paused reload",
  "delayed timer",
  "confirmation deadline",
  "single frame",
  "manual pause",
  "ignored pause",
  "stalled play",
  "blocked play",
  "healthy",
]) {
  test("resume controls · " + mode, async ({ page }) => {
    await page.clock.install();
    const codes: string[] = [];
    await page.route("**/diagnostics", (r) => {
      codes.push(r.request().postDataJSON().code);
      return r.fulfill({ status: 204 });
    });
    await page.addInitScript(() => {
      localStorage.setItem("itube:reportErrors", "true");
      Object.defineProperty(navigator, "mediaSession", {
        value: {
          setActionHandler(key: string, fn: Function) {
            Reflect.set(window, "remote" + key, fn);
          },
        },
      });
    });
    const ids = lookups(page);
    const { tick } = await fixture(page, "Off");
    await tick(42);
    const count = ids.length;
    const video = page.locator(".watch video");
    await video.evaluate((v: HTMLVideoElement, mode) => {
      Object.defineProperty(v, "paused", { get: () => v.dataset.stop === "1" });
      Object.defineProperty(v, "readyState", { get: () => 4 });
      v.pause = () => {
        if (mode === "ignored pause") return;
        v.dataset.stop = "1";
        v.dispatchEvent(new Event("pause"));
      };
      v.play = async () => {
        if (mode === "manual pause")
          return new Promise<void>((_, reject) =>
            Reflect.set(window, "rejectPlay", reject),
          );
        if (mode === "blocked play" && v.paused)
          throw new DOMException("", "NotAllowedError");
        v.dataset.stop = "0";
        v.dispatchEvent(new Event("playing"));
      };
      for (const value of [true, false]) {
        Object.defineProperty(document, "hidden", {
          value,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
        if (value) Reflect.get(window, "remoteplay")();
      }
    }, mode);
    await tick(43);
    const transport = page.locator(".transport");
    if (mode === "backward seek" || mode === "long seek") {
      await video.evaluate((v: HTMLVideoElement) => {
        Object.defineProperty(v, "seeking", {
          get: () => v.dataset.seeking === "yes",
        });
        v.dataset.seeking = "yes";
        v.dispatchEvent(new Event("seeking"));
        v.currentTime = 10;
      });
      if (mode === "long seek") await page.clock.fastForward(5200);
      await video.evaluate((v) => {
        v.dataset.seeking = "no";
        v.dispatchEvent(new Event("seeked"));
      });
      await tick(11);
      await page.clock.fastForward(5100);
      if (mode === "backward seek") await tick(12);
      await page.clock.fastForward(3100);
      if (mode === "long seek")
        await expect.poll(() => codes).toContain("remote_stall");
      else {
        expect(ids).toHaveLength(count);
        expect(codes).not.toContain("remote_stall");
      }
      return;
    }
    if (mode === "late pause") {
      await video.dispatchEvent("pause");
      await expect(
        transport.getByLabel("Pause", { exact: true }),
      ).toBeAttached();
      await page.clock.fastForward(5100);
      await page.clock.fastForward(3100);
      await expect.poll(() => codes).toContain("remote_stall");
      return;
    }
    if (mode === "late playing" || mode === "paused reload") {
      await transport.getByLabel("Pause", { exact: true }).click();
      if (mode === "late playing") await video.dispatchEvent("playing");
      else {
        await page.getByLabel("Playback settings").dispatchEvent("click");
        await page.getByText("Reload stream", { exact: true }).click();
        await expect.poll(() => ids.length).toBe(count + 1);
        await video.dispatchEvent("loadedmetadata");
        await expect(video).toHaveJSProperty("currentTime", 43);
      }
      await expect(
        transport.getByLabel("Play", { exact: true }),
      ).toBeAttached();
      await expect(video).toHaveJSProperty("paused", true);
      return;
    }
    if (mode === "delayed timer" || mode === "confirmation deadline") {
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          value: true,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.clock.fastForward(mode === "confirmation deadline" ? 5100 : 4500);
      await page.clock.setSystemTime(
        new Date((await page.evaluate(() => Date.now())) + 3500),
      );
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", {
          value: false,
          configurable: true,
        });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      if (mode === "confirmation deadline") {
        await expect.poll(() => codes, { timeout: 1800 }).toContain("remote_stall");
        return;
      }
      await page.clock.fastForward(1000);
      await tick(44);
      await page.clock.fastForward(2200);
      await page.getByLabel("Playback settings").dispatchEvent("click");
      await page.getByText("Playback timeline").click();
      const log = page.locator(".healthLog");
      await expect(log).toContainText("Playback confirmed");
      await expect(log).toContainText("System Play");
      expect(ids).toHaveLength(count);
      return;
    }
    if (mode !== "single frame" && mode !== "healthy") {
      await transport.getByLabel("Pause", { exact: true }).click();
      if (mode === "manual pause")
        await page.evaluate(() =>
          Reflect.get(window, "rejectPlay")(new DOMException("", "AbortError")),
        );
      if (mode.endsWith("play"))
        await transport.getByLabel("Play", { exact: true }).click();
    }
    await page.clock.fastForward(5100);
    if (mode === "healthy") await tick(44);
    await page.clock.fastForward(3100);
    const expected =
      mode === "single frame"
        ? "remote_stall"
        : mode === "ignored pause"
          ? "control_pause"
          : mode === "stalled play"
            ? "control_stall"
            : mode === "blocked play"
              ? "control_play"
              : null;
    if (expected) await expect.poll(() => codes).toContain(expected);
    if (expected && mode !== "blocked play") {
      await expect.poll(() => ids.length).toBe(count + 1);
      await video.dispatchEvent("loadedmetadata");
      await expect(video).toHaveJSProperty("currentTime", 43);
      if (mode === "ignored pause")
        await expect(
          transport.getByLabel("Play", { exact: true }),
        ).toBeAttached();
    } else {
      expect(ids).toHaveLength(count);
      await expect(video).toHaveJSProperty("paused", mode !== "healthy");
    }
  });
}

test.describe("release 168 · saved queues", () => {
  test.use({ serviceWorkers: "block", isMobile: true, hasTouch: true });
  for (const mode of [
    "restore",
    "append",
    "suffix",
    "manage",
    "quota",
    "conflict",
    "timing",
  ]) {
    test(mode, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 680 });
      await openPlaylistQueue(page, ["Now", "Two", "Three", "Four"]);
      const playing = await page.locator(".mini video").elementHandle();
      const pane = page.locator(".savedQueues");
      const rows = page.locator(".queueItem strong");
      const click = (name: string) =>
        page.getByRole("button", { name, exact: true }).click();
      if (mode === "timing") {
        await page.getByText("Queue start times", { exact: true }).click();
        await page.getByLabel("Start time in queue").fill("1:17");
        await click("Set start time");
      }
      await pane.locator("summary").click();
      await pane.getByLabel("Queue name").fill("Weekend");
      if (mode === "quota")
        await page.evaluate(() => {
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) {
            if (k.endsWith(":savedQueues")) throw new Error();
            set.call(this, k, v);
          };
        });
      if (mode === "conflict")
        await page.evaluate(() => {
          localStorage.setItem(
            "itube:profile:00000000-0000-4000-8000-000000000001:savedQueues",
            JSON.stringify([
              {
                id: "a",
                name: "Elsewhere",
                items: [
                  { id: "12345678901", by: "a", duration: "", title: "b" },
                ],
              },
            ]),
          );
        });
      await click("Save queue");
      if (mode === "quota" || mode === "conflict") {
        await expect(pane.getByRole("status")).toContainText(
          mode === "quota" ? "Couldn’t save changes" : "Queues changed",
        );
        await expect(rows).toHaveText(["Two", "Three", "Four"]);
        return;
      }
      await expect(pane.locator("li strong")).toHaveText([
        "Two",
        "Three",
        "Four",
      ]);
      expect(
        await pane.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await page.evaluate(() =>
          Object.keys(localStorage).filter((k) => k.endsWith(":savedQueues")),
        ),
      ).toEqual([
        "itube:profile:00000000-0000-4000-8000-000000000001:savedQueues",
      ]);
      if (mode === "manage") {
        await click("Rename queue");
        await pane.getByLabel("Queue name").fill("Commute");
        await click("Rename");
        const find = pane.getByLabel("Find saved queues");
        await find.fill("Weekend");
        await expect(pane.locator("section")).toHaveCount(0);
        for (const q of ["ocean", "THREE", "Commute"]) {
          await find.fill(q);
          await expect(pane.locator("section")).toHaveCount(1);
        }
        await click("Delete queue");
        await expect(pane.locator("section")).toHaveCount(0);
        await click("Undo queue deletion");
        await expect(pane).toContainText("Commute");
        return;
      }
      if (mode === "append") {
        await click("Remove Three");
        await click("Append missing");
        await expect(rows).toHaveText(["Two", "Four", "Three"]);
        await click("Append missing");
        await expect(pane).toContainText("Nothing to add");
        return;
      }
      if (mode === "suffix") {
        page.once("dialog", (d) => d.accept());
        await pane.getByText("Restore from here").first().click();
        await expect(rows).toHaveText(["Three", "Four"]);
        await click("Undo queue change");
        await expect(rows).toHaveText(["Two", "Three", "Four"]);
        return;
      }
      await click("Clear queue");
      await click("Restore queue");
      await expect(rows).toHaveText(["Two", "Three", "Four"]);
      if (mode === "timing")
        await expect(page.locator(".queueItem small")).toContainText("1:17");
      expect(await playing!.evaluate((v) => v.isConnected)).toBe(true);
    });
  }
});

test.describe("release 168 · guest queue", () => {
  test.use({ serviceWorkers: "block" });
  test("reopen a local queue without reading account saves", async ({
    page,
  }) => {
    await page.route("https://**/*", (r) => r.abort());
    await page.route("**/relay", (r) =>
      r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      }),
    );
    await page.addInitScript(() => {
      const v = {
        id: "12345678901",
        title: "Trip",
        by: "Sea",
        duration: "3:00",
        channel: "",
        stats: "",
        progress: 0,
        queueStart: 0,
      };
      localStorage.setItem(
        "itube:profile:guest:guestQueue",
        JSON.stringify([v]),
      );
      localStorage.setItem(
        "itube:profile:other:savedQueues",
        JSON.stringify([{ id: "a", name: "Private", items: [v] }]),
      );
    });
    await page.goto("/");
    const queue = page.getByRole("button", { name: "Queue", exact: true });
    await queue.click();
    const pane = page.locator(".savedQueues");
    await pane.locator("summary").click();
    await expect(pane).not.toContainText("Private");
    await pane.getByLabel("Queue name").fill("Weekend");
    await pane.getByText("Save queue", { exact: true }).click();
    await page.reload();
    await queue.click();
    await pane.locator("summary").click();
    await pane.getByText("Weekend").click();
    await expect(pane.locator("li")).toContainText("0:00");
    await expect(pane).not.toContainText("Private");
  });
});

test.describe("release 171 · compare Home formats", () => {
  async function review(page: import("@playwright/test").Page) {
    await fixture(page, "Off", false, "", false);
    let round = 0;
    await page.route("**/relay", (route) => {
      const { url, body } = route.request().postDataJSON();
      if (
        !url.includes("/browse") ||
        JSON.parse(body).browseId !== "FEwhat_to_watch"
      )
        return route.fallback();
      const old = ++round === 1;
      const contents = [
        ...[...(old ? "ABCDEFG" : "AHIJKLM")].map((n) => ({
          videoRenderer: {
            title: { simpleText: n },
            videoId: n.padEnd(11, "0"),
            shortBylineText: { runs: [{ text: "Channel " + n }] },
            lengthText: { simpleText: n === "B" ? "20:00" : "4:59" },
          },
        })),
        ...(old
          ? ["short100000", "short200000"]
          : ["short200000", "short300000", "short400000"]
        ).map((videoId) => ({
          reelItemRenderer: { videoId, headline: { simpleText: videoId } },
        })),
        {
          videoRenderer: {
            title: { simpleText: old ? "Old live" : "New live" },
            videoId: old ? "live1000000" : "live2000000",
            lengthText: { simpleText: "LIVE" },
          },
        },
      ];
      return route.fulfill({ json: { contents } });
    });
    const refresh = () => page.locator(".feed-refresh").dispatchEvent("click");
    await refresh();
    await expect(
      page.locator("article .caption").filter({ hasText: /^B$/ }).first(),
    ).toBeVisible();
    await refresh();
    await expect(
      page.locator("article .caption").filter({ hasText: /^H$/ }).first(),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Recent feeds", exact: true })
      .click();
    return page.getByRole("dialog");
  }
  test("separates live and Shorts and clears stale selections", async ({
    page,
  }) => {
    const d = await review(page);
    await d.getByText("Live", { exact: true }).click();
    await expect(d.locator(".reviewVideo")).toHaveCount(1);
    await expect(d.locator(".reviewVideo")).toContainText("Old live");
    await d.getByText("Select displayed").click();
    await d.getByText("Shorts", { exact: true }).click();
    await expect(d.getByText("Deselect all")).toHaveCount(0);
    await expect(d.locator(".reviewVideo")).toContainText("short100000");
    await d.getByText("In both · 1").click();
    await expect(d.locator(".reviewVideo")).toContainText("short200000");
    await d.getByText("Added · 2").click();
    await d.locator(".reviewVideo button").first().click();
    for (const id of ["short300000", "short400000"]) {
      await expect(page.locator(".reel .stage")).toHaveAttribute(
        "data-clip",
        id,
      );
      await page.mouse.move(160, 450);
      await page.mouse.down();
      await page.mouse.move(160, 180, { steps: 8 });
      await page.mouse.up();
    }
    await expect(page.getByText("End of selected Shorts")).toBeVisible();
  });
  test("combines runtime, channel, saved and appearance filters", async ({
    page,
  }) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        "itube:profile:00000000-0000-4000-8000-000000000001:saved",
        JSON.stringify([{ id: "B0000000000", title: "B" }]),
      ),
    );
    const d = await review(page);
    const rows = d.locator(".reviewVideo");
    await expect(rows).toHaveCount(6);
    await d.getByText("More filters").click();
    await d
      .getByLabel("Duration", { exact: true })
      .selectOption("20 min or longer");
    await expect(rows).toHaveCount(1);
    await d.getByText("Hide saved").click();
    await expect(rows).toHaveCount(0);
    await d.getByLabel("Duration", { exact: true }).selectOption("Any length");
    await d
      .getByLabel("Channel", { exact: true })
      .selectOption({ label: "Channel C" });
    await expect(rows).toContainText("Channel C");
    await d.getByLabel("Channel", { exact: true }).selectOption("");
    await d.getByText("In both · 1").click();
    await expect(rows).toHaveCount(1);
    await d.getByText("Only seen in one feed").click();
    await expect(rows).toHaveCount(0);
  });
});

test.describe("release 173 · saved queue editor", () => {
  test.use({ serviceWorkers: "block", isMobile: true, hasTouch: true });
  for (const mode of ["copy", "edit", "conflict", "cancel"]) {
    test(mode, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 680 });
      await openPlaylistQueue(page, ["Now", "Two", "Three", "Four"]);
      const video = await page.locator(".mini video").elementHandle();
      const pane = page.locator(".savedQueues");
      const click = (name: string) =>
        pane.getByRole("button", { name, exact: true }).click();
      await pane.locator("summary").click();
      await pane.getByLabel("Queue name").fill("Weekend");
      await click("Save queue");
      await click("Edit saved queue");
      await click("Move up · Three");
      await click("Remove · Four");
      const titles = pane.locator("li strong");
      await expect(titles).toHaveText(["Three", "Two"]);
      await click("Undo");
      await expect(titles).toHaveText(["Three", "Two", "Four"]);
      await click("Redo");
      await expect(titles).toHaveText(["Three", "Two"]);
      if (mode === "copy") {
        await click("Add waiting videos · 1");
        await click("Pin resume times");
        await expect(
          pane.locator("li small").filter({ hasText: "Fixed start · 0:00" }),
        ).toHaveCount(3);
        await pane.getByLabel("Copy name").fill("weekend");
        await click("Save as copy");
        await expect(pane.getByText("Choose another queue name")).toBeVisible();
        await pane.getByLabel("Copy name").fill("Morning");
        await click("Save as copy");
        await expect(titles).toHaveText(["Three", "Two", "Four"]);
        await pane.getByText("Weekend", { exact: true }).click();
        await expect(titles).toHaveText(["Two", "Three", "Four"]);
      } else if (mode === "edit") {
        await pane.getByText("Queue start times", { exact: true }).click();
        await pane.getByLabel("Start time in queue").fill("1:17");
        await click("Set start time");
        expect(
          await pane.evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        await click("Save edits");
        await expect(titles).toHaveText(["Three", "Two"]);
        await expect(pane.locator("li").first()).toContainText("1:17");
      } else if (mode === "conflict") {
        await page.evaluate(() =>
          localStorage.removeItem(
            "itube:profile:00000000-0000-4000-8000-000000000001:savedQueues",
          ),
        );
        await click("Save edits");
        await expect(pane.getByRole("status")).toContainText("Queues changed");
        await expect(titles).toHaveCount(0);
      } else {
        await click("Cancel");
        await expect(titles).toHaveText(["Two", "Three", "Four"]);
      }
      await expect(page.locator(".queueItem strong")).toHaveText([
        "Two",
        "Three",
        "Four",
      ]);
      expect(await video!.evaluate((el) => el.isConnected)).toBe(true);
    });
  }
});
test.describe("release 175 · interruption history", () => {
  for (const mode of ["progress", "seek", "frozen", "limit"]) {
    test(mode, async ({ page }) => {
      await page.clock.install();
      await page.setViewportSize({ width: 320, height: 720 });
      const { tick } = await fixture(page, "Off");
      await tick(42);
      await page.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", { value: undefined });
        const el = document.querySelector("video")!;
        el.dispatchEvent(new Event("waiting"));
        el.dispatchEvent(new Event("playing"));
      });
      const media = page.locator("video");
      await page.getByLabel("Playback settings").dispatchEvent("click");
      await page.getByText("Playback timeline").click();
      const d = page.locator(".healthLog");
      const journal = d.locator(".incidentLog");
      await journal.locator("summary").click();
      await expect(journal).toContainText("Progress unconfirmed");
      if (mode === "frozen") await d.getByText("Freeze readings").click();
      await page.clock.fastForward(500);
      if (mode === "seek") await media.dispatchEvent("seeking");
      else await tick(43);
      if (mode === "limit") {
        for (let i = 0; i < 8; i++) await journal.getByText("Mark now").click();
        await expect(journal.locator("option")).toHaveCount(6);
        await journal.getByText("Clear interruptions").click();
        await expect(journal).toContainText("No interruptions recorded.");
        await expect(d.locator("li").first()).toBeVisible();
        return;
      }
      await journal.getByText("Copy interruption").click();
      const report = await d.locator("textarea").inputValue();
      expect(report).not.toMatch(
        /https|googlevideo|Ocean|token|profile|currentTime|abcdefghijk/,
      );
      const { incident } = JSON.parse(report);
      expect(incident.trigger).toBe("Waiting");
      expect(incident.outcome).toBe(
        mode === "frozen"
          ? undefined
          : mode === "seek"
            ? "Seek"
            : "Clock advanced",
      );
      if (mode !== "frozen")
        expect(incident.elapsed).toBeGreaterThanOrEqual(500);
      expect(incident.follow.some((e: any) => e.name === "Playing")).toBe(true);
      expect(
        await journal.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(1);
    });
  }
});
test.describe("release 181 · transcript matches", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  for (const mode of [
    "phrase",
    "words",
    "context",
    "return",
    "save",
    "gap",
    "loop",
    "punctuation",
  ]) {
    test(mode, async ({ page }) => {
      await fixture(page, "Off");
      const media = page.locator(".watch video");
      await media.evaluate((v) => {
        const track = v.addTextTrack("captions", "English", "en");
        track.mode = "showing";
        for (const [i, text] of [
          "Before",
          "Café,",
          "on the",
          "beach!",
          "After",
          "Cafe on the beach",
          "Stop",
          "Later",
        ].entries()) {
          const t = i === 7 ? 60 : i * 4;
          track.addCue(new VTTCue(t, t + 4, text));
        }
        v.currentTime = 21;
        v.dispatchEvent(new Event("loadedmetadata"));
      });
      await page.getByLabel("Playback settings").tap();
      await page.getByText("Caption preferences").tap();
      await page.getByLabel("Caption position").selectOption("top");
      await page.getByText("Show transcript", { exact: true }).tap();
      const box = page.locator(".transcript");
      const b = (name: string) =>
        box.getByRole("button", { name, exact: true });
      const rows = box.locator(".cueList button");
      const field = box.getByLabel("Search transcript");
      await expect(rows).toHaveCount(8);
      if (mode === "gap" || mode === "punctuation") {
        await field.fill(mode === "gap" ? "stop later" : "!");
        await expect(rows).toHaveCount(mode === "gap" ? 0 : 1);
        return;
      }
      if (mode === "words") {
        await field.fill("beach cafe");
        await expect(rows).toHaveCount(0);
        await b("All words in any order").tap();
        await expect(rows).toHaveCount(2);
        return;
      }
      await field.fill("CAFE on the beach");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("Café, on the beach!");
      if (mode === "save") {
        await b("Save match").tap();
        await expect(page.getByLabel("Moment note")).toHaveValue(
          "Café, on the beach!",
        );
        return;
      }
      if (mode === "loop") {
        await b("Loop match").tap();
        await expect(media).toHaveJSProperty("currentTime", 4);
        await expect(field).toBeHidden();
        return;
      }
      if (mode === "return") {
        await b("Start 3s earlier").tap();
        await expect(media).toHaveJSProperty("currentTime", 1);
        await rows.last().tap();
        await expect(media).toHaveJSProperty("currentTime", 20);
        await b("Back to playback position · 0:21").tap();
        await expect(media).toHaveJSProperty("currentTime", 21);
        await expect(field).toHaveValue("");
        return;
      }
      if (mode === "context") {
        await b("Surrounding lines").tap();
        await expect(box.locator(".cueContext small")).toHaveText([
          "Before",
          "After",
        ]);
        expect(
          await box.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        return;
      }
      await b("Next match").tap();
      await expect(rows.last()).toHaveAttribute("aria-pressed", "true");
      await expect(b("Next match")).toBeDisabled();
      await b("Previous match").tap();
      await expect(media).toHaveJSProperty("currentTime", 21);
    });
  }
});
test.describe("release 182 · offline reader", () => {
  test.use({ viewport: { width: 320, height: 680 }, hasTouch: true });
  for (const mode of [
    "search",
    "filter",
    "order",
    "chapter",
    "bookmark",
    "thumbnail",
    "quota",
    "conflict",
    "paging",
  ]) {
    test(mode, async ({ page }) => {
      const key = "itube:profile:00000000-0000-4000-8000-000000000001:reading";
      await fixture(page, "Off", false, "", false);
      await page.evaluate((k) => {
        const v = {
          id: "abcdefghijk",
          title: "Zulu",
          by: "Ocean",
          duration: "2:15",
        };
        localStorage.setItem(
          k,
          JSON.stringify([
            {
              v,
              picture: "data:image/jpeg;base64,AAAA",
              chapters: [{ time: 28, title: "Chapter two" }],
              lines: Array.from({ length: 80 }, (_, i) => ({
                start: i * 2,
                text:
                  i === 14 || i === 30 ? "Café water " + i : "Sentence " + i,
              })),
            },
            {
              v: { ...v, id: "12345678901", title: "Alpha" },
              description: "Other topic",
            },
          ]),
        );
        localStorage.setItem(
          "itube:profile:guest:reading",
          JSON.stringify([{ v: { ...v, title: "Private entry" } }]),
        );
      }, key);
      await page.getByLabel("Settings", { exact: true }).tap();
      await page.getByText("Privacy and storage", { exact: true }).tap();
      const lib = page.locator(".reading");
      await lib.getByText(/^Offline library/).tap();
      const rows = lib.locator("details summary");
      await expect(rows).toHaveCount(2);
      if (mode === "filter") {
        await lib.getByLabel("Reading filter").selectOption("lines");
        await expect(rows).toHaveCount(1);
        await lib.getByLabel("Reading filter").selectOption("mark");
        await expect(rows).toHaveCount(0);
        return;
      }
      if (mode === "order") {
        await lib.getByLabel("Reading order").selectOption("title");
        await expect(rows.first()).toContainText("Alpha");
        await lib.getByLabel("Reading order").selectOption("size");
        await expect(rows.first()).toContainText("Zulu");
        return;
      }
      if (mode === "search") {
        await lib.getByLabel("Search offline library").fill("cafe");
        await expect(rows).toHaveCount(1);
      }
      await rows.first().tap();
      const b = (name: string) =>
        lib.getByRole("button", { name, exact: true });
      const lines = lib.locator(".bookReader p");
      await expect(lines).toHaveCount(12);
      if (mode === "search") {
        await expect(lines.first()).toContainText("water 14");
        await b("Next match").tap();
        await expect(lines.first()).toContainText("water 30");
        return;
      }
      if (mode === "chapter") {
        await lib.getByLabel("Jump to saved chapter").selectOption("28");
        await expect(lines.first()).toContainText("water 14");
        return;
      }
      if (mode === "thumbnail") {
        await b("Remove thumbnail only · 1k").tap();
        await expect(lib.locator("img")).toHaveCount(0);
        await expect(lines).toHaveCount(12);
        return;
      }
      await b("Next page").tap();
      await expect(lines.first()).toContainText("Sentence 12");
      if (mode === "paging") {
        await b("Previous page").tap();
        await expect(lines.first()).toContainText("Sentence 0");
        expect(
          await lib.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        return;
      }
      if (mode === "quota")
        await page.evaluate(() => {
          const original = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) {
            if (k.endsWith(":reading")) throw new Error("quota");
            original.call(this, k, v);
          };
        });
      if (mode === "conflict")
        await page.evaluate((k) => localStorage.removeItem(k), key);
      await b("Bookmark page · 0:24").tap();
      if (mode !== "bookmark") {
        await expect(lib.getByRole("alert")).toContainText(
          mode === "quota" ? "Could not save" : "Library changed",
        );
        return;
      }
      await rows.first().tap();
      await rows.first().tap();
      await expect(lines.first()).toContainText("Sentence 12");
      await b("Clear bookmark").tap();
      await expect(b("Go to bookmark · 0:24")).toHaveCount(0);
    });
  }
});
test.describe("release 183 · picture and sound", () => {
  for (const mode of [
    "normal",
    "still",
    "unsupported",
    "cancel",
    "pause",
    "seeking",
    "visibilitychange",
    "compare",
  ]) {
    test(mode, async ({ page }) => {
      await page.clock.install();
      await page.setViewportSize({ width: 320, height: 680 });
      const { tick } = await fixture(page, "Off");
      await tick(42);
      await page.getByLabel("Playback settings").dispatchEvent("click");
      await page.getByText("Playback timeline").click();
      const box = page.locator(".frameCheck");
      await box.locator("summary").click();
      await page.locator(".watch video").evaluate((v, mode) => {
        let total = 0;
        Object.defineProperty(v, "requestVideoFrameCallback", {
          value:
            mode === "unsupported"
              ? undefined
              : (cb: () => void) =>
                  window.setTimeout(cb, mode === "still" ? 60000 : 100),
        });
        Object.defineProperty(v, "cancelVideoFrameCallback", {
          value: (id: number) => clearTimeout(id),
        });
        Object.defineProperty(v, "getVideoPlaybackQuality", {
          value: () => ({
            totalVideoFrames: total,
            droppedVideoFrames: total / 10,
          }),
        });
        setInterval(() => {
          v.currentTime += 0.25;
          total += 10;
          v.dispatchEvent(new Event("timeupdate"));
        }, 250);
      }, mode);
      const run = () =>
        box.getByText("Check playback", { exact: true }).click();
      await run();
      if (mode === "cancel") {
        await box.getByText(/Cancel check/).click();
        await page.clock.runFor(11000);
        await expect(box.locator(".frameResult")).toHaveCount(0);
        return;
      }
      if (["pause", "seeking", "visibilitychange"].includes(mode)) {
        await page.evaluate(
          (mode) =>
            (mode === "visibilitychange"
              ? document
              : document.querySelector("video")!
            ).dispatchEvent(new Event(mode)),
          mode,
        );
        await expect(box).toContainText("Check interrupted");
        return;
      }
      await page.clock.runFor(10500);
      await expect(box).toContainText("Check complete");
      await box.getByText("Show check report").click();
      const raw = await box.locator("textarea").inputValue();
      expect(raw).not.toMatch(
        /https|token|profile|currentTime|abcdefghijk|Ocean/,
      );
      const result = JSON.parse(raw).checks[0];
      expect(result.advancedMs).toBeGreaterThan(9000);
      expect(result.dropped).toBeGreaterThan(0);
      if (mode === "unsupported") expect(result.callbacks).toBeUndefined();
      else if (mode === "still") {
        expect(result.callbacks).toBe(0);
        expect(result.longestFrameGapMs).toBeGreaterThanOrEqual(10000);
      } else expect(result.callbacks).toBeGreaterThan(90);
      if (mode === "compare") {
        await run();
        await page.clock.runFor(10500);
        await expect(box.locator(".frameResult")).toHaveCount(2);
        await box.getByText("Clear checks").click();
        await expect(box.locator(".frameResult")).toHaveCount(0);
      }
    });
  }
});
