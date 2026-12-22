import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });
for (const mode of ["signed", "guest", "native", "combined"]) {
  test("direct playback with " + mode, async ({ page }) => {
    const signed = mode === "signed";
    const cdn = "https://test.googlevideo.com/";
    const grants: boolean[] = [];
    await page.addInitScript((mode) => {
      if (mode === "signed")
        sessionStorage.setItem(
          "itube-session",
          JSON.stringify({
            profile: "00000000-0000-4000-8000-000000000001",
            access_token: "test",
            refresh_token: "dummy",
            expiry_date: "2099-01-01",
          }),
        );
      const m = HTMLMediaElement.prototype;
      m.canPlayType = (t) =>
        t.includes("mpegurl")
          ? mode === "native"
            ? "probably"
            : mode === "signed"
              ? "maybe"
              : ""
          : "probably";
      Object.defineProperty(navigator, "vendor", { value: "Google Inc." });
      Object.defineProperties(m, {
        src: {
          set(v) {
            this.dataset.src = v;
            if (this.tagName === "AUDIO") (window as any).track = this;
          },
        },
        currentTime: {
          get() {
            return Number(this.dataset.time || 0);
          },
          set(v) {
            this.dataset.time = v;
          },
        },
        paused: {
          get() {
            return this.dataset.running !== "yes";
          },
        },
        readyState: {
          get() {
            return 4;
          },
        },
        duration: {
          get() {
            return 200;
          },
        },
      });
      m.play = async function () {
        this.dataset.running = "yes";
        this.dispatchEvent(new Event("playing"));
      };
      m.pause = function () {
        this.dataset.running = "no";
        this.dispatchEvent(new Event("pause"));
      };
    }, mode);
    await page.route("https://**/*", (r) => r.abort());
    await page.route("**/relay", (r) => {
      const { url, headers } = r.request().postDataJSON();
      if (url.includes("sw.js_data"))
        return r.fulfill({
          body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
        });
      if (url.includes("/browse")) {
        grants.push(!!headers.authorization);
        return r.fulfill({
          json: {
            contents: [
              {
                videoRenderer: {
                  title: { simpleText: "Direct demo" },
                  videoId: "abcdefghijk",
                  ownerText: { simpleText: "Studio" },
                },
              },
            ],
          },
        });
      }
      if (!url.includes("/player") || headers.authorization)
        return r.fulfill({ json: {} });
      const picture = {
        itag: 136,
        width: 1280,
        height: 720,
        qualityLabel: "720p",
        mimeType: 'video/mp4; codecs="avc1.4D401F"',
        url: cdn + "video",
      };
      return r.fulfill({
        json: {
          playabilityStatus: { status: "OK" },
          videoDetails: { videoId: "abcdefghijk", title: "Direct demo" },
          streamingData: {
            hlsManifestUrl: cdn + "main.m3u8",
            formats:
              mode === "combined"
                ? [{ ...picture, url: cdn + "combined", audioBitrate: 128 }]
                : [],
            adaptiveFormats: [
              { ...picture, url: "https://evilexample.org/not-allowed" },
              picture,
              {
                ...picture,
                itag: 247,
                mimeType: 'video/webm; codecs="vp9"',
                url: cdn + "webm",
              },
              {
                itag: 140,
                audioBitrate: 128,
                mimeType: "audio/mp4",
                url: cdn + "audio",
              },
            ],
          },
        },
      });
    });
    await page.goto("/");
    if (!signed) await page.getByText("Continue as guest").click();
    await page.locator("article .card").first().click();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute(
      "data-src",
      cdn +
        (mode === "native"
          ? "main.m3u8"
          : mode === "combined"
            ? "combined"
            : mode === "guest"
              ? "webm"
              : "video"),
    );
    expect(grants[0]).toBe(signed);
    if (mode === "native" || mode === "combined") {
      expect(await page.evaluate(() => !!(window as any).track)).toBe(false);
      return;
    }
    expect(
      await video.evaluate((v: HTMLVideoElement) => {
        const a = (window as any).track as HTMLAudioElement;
        v.currentTime = 41;
        v.playbackRate = 1.5;
        v.muted = true;
        for (const name of ["seeking", "seeked", "volumechange", "timeupdate"])
          v.dispatchEvent(new Event(name));
        const state = [
          a.dataset.src,
          a.currentTime,
          a.playbackRate,
          a.muted,
          a.paused,
        ];
        v.pause();
        return [...state, a.paused];
      }),
    ).toEqual([cdn + "audio", 41, 1.5, true, false, true]);
  });
}
