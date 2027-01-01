import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });
for (const mode of [
  "silent audio",
  "stuck audio",
  "audio ahead",
  "frozen clock",
  "slow start",
  "slow no alternate",
  "combined learned",
  "signed",
  "guest",
  "bounded preparation",
  "oversized preparation",
  "channel quality",
  "native",
  "combined",
  "adaptive",
  "video rejection",
  "recover",
  "denied",
]) {
  test("direct playback with " + mode, async ({ page }) => {
    const signed = mode === "signed";
    const cdn = "https://test.googlevideo.com/";
    let lookups = 0;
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
      localStorage.setItem("itube:profile:guest:previews", "false");
      if (mode === "silent audio" || mode === "stuck audio")
        localStorage.setItem("itube:reportErrors", "true");
      if (mode === "combined learned")
        localStorage.setItem(
          "itube:formatHealth",
          JSON.stringify({
            "Default/Paired WebM": { at: Date.now(), score: 3 },
          }),
        );
      if (mode === "adaptive") {
        localStorage.setItem(
          "itube:formatHealth",
          JSON.stringify({
            "Default/Native HLS": { at: Date.now(), score: -3 },
            "Default/Paired MP4": { at: Date.now(), score: 1 },
          }),
        );
      }
      if (mode.endsWith("preparation")) {
        localStorage.setItem("itube:profile:guest:lookupOnly", "false");
        Object.defineProperty(navigator, "connection", {
          value: Object.assign(new EventTarget(), {
            effectiveType: "4g",
            downlink: 10,
            rtt: 40,
          }),
        });
      }
      const m = HTMLMediaElement.prototype;
      m.canPlayType = (t) =>
        t.includes("mpegurl")
          ? mode === "native" || mode === "adaptive"
            ? "probably"
            : mode === "signed"
              ? "maybe"
              : ""
          : "probably";
      Object.defineProperty(navigator, "vendor", { value: "Google Inc." });
      Object.defineProperties(m, {
        src: {
          set(v) {
            if (this.tagName === "VIDEO" && !this.isConnected)
              (window as any).detached = this;
            this.dataset.src = v;
            this.currentTime = 0;
            if (mode.startsWith("slow") && v.endsWith("/webm")) return;
            queueMicrotask(() =>
              this.dispatchEvent(new Event("loadedmetadata")),
            );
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
        if (mode.startsWith("slow") && this.dataset.src?.endsWith("/webm"))
          return;
        this.dispatchEvent(new Event("playing"));
      };
      m.pause = function () {
        this.dataset.running = "no";
        this.dispatchEvent(new Event("pause"));
      };
    }, mode);
    await page.route("https://**/*", (r) => r.abort());
    const reports: any[] = [];
    await page.route("**/diagnostics", (r) => {
      reports.push(r.request().postDataJSON());
      return r.fulfill({ status: 204 });
    });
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
      lookups++;
      const picture = {
        itag: 136,
        contentLength: mode === "bounded preparation" ? "350000" : "35000000",
        width: 1280,
        height: 720,
        qualityLabel: "720p",
        mimeType: 'video/mp4; codecs="avc1.4D401F"',
        url: cdn + "video" + (lookups > 1 ? lookups : ""),
      };
      return r.fulfill({
        json: {
          playabilityStatus: { status: "OK" },
          videoDetails: {
            videoId: "abcdefghijk",
            title: "Direct demo",
            channelId: "UCabcdefghijklmnopqrstuv",
          },
          streamingData: {
            hlsManifestUrl: cdn + "main.m3u8",
            formats: mode.startsWith("combined")
              ? [{ ...picture, url: cdn + "combined", audioBitrate: 128 }]
              : [],
            adaptiveFormats: [
              { ...picture, url: "https://evilexample.org/not-allowed" },
              ...(mode === "slow no alternate" ? [] : [picture]),
              {
                ...picture,
                itag: 135,
                height: 480,
                width: 854,
                qualityLabel: "480p",
                url: cdn + "low",
              },
              {
                ...picture,
                itag: 247,
                mimeType: 'video/webm; codecs="vp9"',
                url: cdn + "webm" + (lookups > 1 ? lookups : ""),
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
    if (mode.endsWith("preparation")) {
      await expect.poll(() => lookups).toBe(1);
      if (mode === "bounded preparation")
        await page.waitForFunction(() => !!(window as any).detached);
      else {
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => !!(window as any).detached)).toBe(
          false,
        );
      }
    }
    await page.locator("article .card").first().click();
    const video = page.locator(".watch video");
    await expect(video).toHaveAttribute(
      "data-src",
      cdn +
        (mode === "native"
          ? "main.m3u8"
          : mode.startsWith("combined")
            ? "combined"
            : !signed && mode !== "adaptive"
              ? "webm"
              : "video"),
    );
    if (mode.endsWith("preparation")) {
      expect(lookups).toBe(1);
      expect(await video.evaluate((v) => v === (window as any).detached)).toBe(
        mode === "bounded preparation",
      );
      return;
    }
    expect(grants[0]).toBe(signed);
    if (mode.startsWith("slow") || mode === "frozen clock") {
      if (mode === "frozen clock") {
        await video.evaluate((v: HTMLVideoElement) => {
          Object.defineProperty(v, "buffered", {
            value: { length: 1, start: () => 0, end: () => 198 },
          });
          v.currentTime = 41;
          v.dispatchEvent(new Event("timeupdate"));
          v.dispatchEvent(new Event("waiting"));
        });
      }
      await expect(video).toHaveAttribute(
        "data-src",
        cdn + (mode === "slow no alternate" ? "low" : "video2"),
        { timeout: 14000 },
      );
      expect(lookups).toBe(2);
      if (mode === "frozen clock")
        await expect(video).toHaveJSProperty("currentTime", 41);
      expect(reports).toEqual([]);
      return;
    }
    if (["silent audio", "stuck audio", "audio ahead"].includes(mode)) {
      const result = await video.evaluate((v: HTMLVideoElement, mode) => {
        const a = (window as any).track as HTMLAudioElement;
        if (mode === "audio ahead") {
          a.currentTime = 1;
          a.dispatchEvent(new Event("timeupdate"));
          for (let i = 0; i < 12; i++) v.dispatchEvent(new Event("timeupdate"));
          if (!a.paused || a.currentTime !== 1)
            throw Error("audio replayed during freeze");
        } else if (mode === "silent audio") a.pause();
        for (let i = 0; i < (mode === "stuck audio" ? 9 : 2); i++) {
          v.currentTime += 0.25;
          v.dispatchEvent(new Event("timeupdate"));
        }
        const recovered =
          !a.paused && Math.abs(a.currentTime - v.currentTime) < 0.3;
        v.pause();
        v.dispatchEvent(new Event("timeupdate"));
        return recovered && a.paused;
      }, mode);
      expect(result).toBe(true);
      if (mode === "audio ahead") expect(reports).toEqual([]);
      else {
        await expect.poll(() => reports.length).toBe(1);
        expect(reports[0]).toMatchObject({
          code: mode === "silent audio" ? "audio_paused" : "audio_stall",
          engine: "paired",
          consent: true,
        });
        expect(JSON.stringify(reports)).not.toContain("googlevideo");
      }
      return;
    }
    if (mode === "channel quality") {
      await page.getByLabel("Playback settings").click();
      await page.getByLabel("Remember quality for this channel").check();
      await page.getByLabel("Quality", { exact: true }).selectOption("save");
      await expect(video).toHaveAttribute("data-src", cdn + "low");
      await page.reload();
      await page.locator("article .card").first().click();
      await expect(video).toHaveAttribute("data-src", cdn + "low");
      expect(
        await page.evaluate(() =>
          localStorage.getItem("itube:profile:guest:quality:Default"),
        ),
      ).toBeNull();
      return;
    }
    if (mode === "video rejection") {
      for (const src of ["video2", "webm3"]) {
        await video.evaluate((v: HTMLVideoElement) => {
          v.currentTime = 41;
          v.dispatchEvent(new Event("timeupdate"));
          Object.defineProperty(v, "error", {
            configurable: true,
            value: { code: 4, message: "Received 403 HTTP error code" },
          });
          v.dispatchEvent(new Event("error"));
          Reflect.deleteProperty(v, "error");
        });
        await expect(video).toHaveAttribute("data-src", cdn + src);
        await expect(video).toHaveJSProperty("currentTime", 41);
        await expect(video).toHaveJSProperty("paused", false);
      }
      expect(lookups).toBe(3);
      expect(
        await page.evaluate(() => localStorage.getItem("itube:formatHealth")),
      ).toBeNull();
      return;
    }
    if (mode === "recover" || mode === "denied") {
      for (
        let attempt = 1;
        attempt <= (mode === "recover" ? 1 : 3);
        attempt++
      ) {
        await video.evaluate((v: HTMLVideoElement) => {
          v.currentTime = 41;
          v.dispatchEvent(new Event("timeupdate"));
          const a = (window as any).track;
          Object.defineProperty(a, "error", {
            value: { code: 4, message: "Received 403 HTTP error code" },
          });
          a.dispatchEvent(new Event("error"));
          v.dispatchEvent(new Event("error"));
        });
        if (attempt < 3) {
          await expect(video).toHaveAttribute(
            "data-src",
            cdn + "webm" + (attempt + 1),
          );
          await expect(video).toHaveJSProperty("currentTime", 41);
          await expect(video).toHaveJSProperty("paused", false);
        }
      }
      if (mode === "denied") {
        await expect(page.getByText(/refused playback/)).toBeVisible();
        await page.waitForTimeout(1800);
      }
      expect(lookups).toBe(mode === "recover" ? 2 : 3);
      if (mode === "recover") {
        await page.getByLabel("Minimize").dispatchEvent("click");
        await page.getByLabel("Close player").click();
        await page.getByLabel("Settings", { exact: true }).click();
        await page.getByText("Diagnostics", { exact: true }).click();
        await page.getByText("Playback by release").click();
        await expect(page.locator(".releaseStats")).toContainText(
          "1 / 1 (100%)",
        );
        await expect(
          page
            .locator(".releaseStats dt")
            .filter({ hasText: "CDN refusals" })
            .locator("+ dd"),
        ).toHaveText("1");
      }
      return;
    }
    if (mode === "native" || mode.startsWith("combined")) {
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
