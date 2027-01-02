import { test, expect } from "@playwright/test";

test.use({ serviceWorkers: "block" });
for (const mode of [
  "ios short speech",
  "ios cascade",
  "ios seek decode",
  "ios combined",
  "ios audio alternate",
  "ios exhausted",
  "ios video",
  "ios slow hls",
  "silent audio",
  "stuck audio",
  "audio ahead",
  "frozen clock",
  "slow start",
  "slow no alternate",
  "combined learned",
  "signed",
  "guest",
  "release 183 paired clocks",
  "release 183 smooth drift",
  "release 183 missing words",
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
    if (mode === "release 183 paired clocks") await page.clock.install();
    const signed = mode === "signed";
    const cdn = "https://test.googlevideo.com/";
    let lookups = 0;
    const grants: boolean[] = [];
    await page.addInitScript((mode) => {
      Object.defineProperty(navigator, "userAgent", {
        value: mode.startsWith("ios")
          ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
          : "Desktop",
      });
      if (mode.startsWith("ios") && mode !== "ios video")
        localStorage.setItem("itube:reportErrors", "true");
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
      if (mode === "adaptive" || mode.startsWith("ios")) {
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
          ? mode.startsWith("ios")
            ? "maybe"
            : mode === "native" || mode === "adaptive"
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
        if (mode === "ios slow hls" && this.dataset.src?.endsWith("m3u8"))
          return;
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
            hlsManifestUrl:
              mode.startsWith("ios") &&
              !["ios cascade", "ios seek decode", "ios slow hls"].includes(mode)
                ? undefined
                : cdn + "main.m3u8",

            formats: [
              "ios cascade",
              "ios seek decode",
              "ios combined",
              "ios slow hls",
            ].includes(mode)
              ? [
                  {
                    ...picture,
                    itag: 18,
                    width: 640,
                    height: 360,
                    qualityLabel: "360p",
                    url: cdn + "mux" + lookups,
                    audioBitrate: 128,
                  },
                ]
              : mode.startsWith("combined")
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
              ...(mode === "ios audio alternate"
                ? [
                    {
                      itag: 251,
                      audioBitrate: 128,
                      mimeType: "audio/webm",
                      url: cdn + "otherAudio",
                    },
                  ]
                : []),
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
    if (mode === "ios short speech") {
      await page.locator("article .card").first().waitFor();
      await page.evaluate(
        () =>
          (location.hash =
            "share=" +
            encodeURIComponent("https://youtube.com/shorts/abcdefghijk")),
      );
      await page.getByText("Play shared Short", { exact: true }).click();
      await page.waitForFunction(() => !!Reflect.get(window, "track"));
      const clocks = await page
        .locator("video")
        .first()
        .evaluate((v: HTMLVideoElement) => {
          const a = Reflect.get(window, "track") as HTMLAudioElement;
          const event = (name: string) => v.dispatchEvent(new Event(name));
          v.currentTime = 1.5;
          a.dispatchEvent(new Event("loadedmetadata"));
          event("timeupdate");
          const startup = [v.currentTime, a.currentTime];
          event("seeking");
          event("seeked");
          a.currentTime = 2;
          v.currentTime = 2.12;
          event("timeupdate");
          const rate = a.playbackRate;
          event("waiting");
          v.currentTime = 2.8;
          event("playing");
          event("timeupdate");
          const resume = [v.currentTime, a.currentTime];
          event("seeking");
          event("seeked");
          v.currentTime = 12;
          event("seeking");
          event("seeked");
          const scrub = a.currentTime;
          a.currentTime = 13;
          a.dispatchEvent(new Event("timeupdate"));
          v.currentTime = 12.3;
          event("timeupdate");
          const held = a.paused;
          v.currentTime = 13;
          event("timeupdate");
          const resumed = !a.paused;
          v.currentTime = 0;
          event("seeking");
          event("seeked");
          return {
            startup,
            rate,
            resume,
            scrub,
            held,
            resumed,
            loop: a.currentTime,
          };
        });
      expect(clocks).toEqual({
        startup: [0, 0],
        rate: 1,
        resume: [2, 2],
        scrub: 12,
        held: true,
        resumed: true,
        loop: 0,
      });
      return;
    }
    await page.locator("article .card").first().click();
    const video = page.locator(".watch video");
    if (mode.startsWith("ios")) {
      const error = async (audio = false) =>
        video.evaluate((v: HTMLVideoElement, audio) => {
          v.currentTime = 41;
          v.dispatchEvent(new Event("timeupdate"));
          const target = audio ? (window as any).track : v;
          Object.defineProperty(target, "error", {
            configurable: true,
            value: { code: 4, message: "unsupported" },
          });
          target.dispatchEvent(new Event("error"));
          Reflect.deleteProperty(target, "error");
        }, audio);
      const codes = () => reports.map((r) => r.code);
      if (mode === "ios combined") {
        await expect(video).toHaveAttribute("data-src", cdn + "mux1");
        expect(await page.evaluate(() => !!(window as any).track)).toBe(false);
        return;
      }
      if (mode === "ios seek decode") {
        await expect(video).toHaveAttribute("data-src", cdn + "main.m3u8");
        await video.evaluate((v) => {
          v.currentTime = 41;
          v.dispatchEvent(new Event("timeupdate"));
          Object.defineProperty(v, "seeking", {
            configurable: true,
            value: true,
          });
          Object.defineProperty(v, "error", {
            configurable: true,
            value: { code: 3 },
          });
          v.dispatchEvent(new Event("error"));
          Reflect.deleteProperty(v, "seeking");
          Reflect.deleteProperty(v, "error");
        });
        await expect(video).toHaveAttribute("data-src", cdn + "mux2");
        await expect(video).toHaveJSProperty("currentTime", 41);
        expect(lookups).toBe(2);
        return;
      }
      if (mode === "ios cascade" || mode === "ios slow hls") {
        await expect(video).toHaveAttribute("data-src", cdn + "main.m3u8");
        if (mode === "ios cascade") await error();
        await expect(video).toHaveAttribute("data-src", cdn + "mux2", {
          timeout: 13000,
        });
        if (mode === "ios slow hls") return;
        await expect(video).toHaveJSProperty("currentTime", 41);
        await error();
        await expect(video).toHaveAttribute("data-src", cdn + "video3");
        await expect
          .poll(codes)
          .toEqual(expect.arrayContaining(["track_hls", "track_combined"]));
        expect(codes()).not.toContain("recovery_playing");
        // A brief recovery followed by companion drift must start a new
        // observation window, even if the two clocks later line up again.
        await video.evaluate((v: HTMLVideoElement) => {
          const a = (window as any).track;
          for (let i = 0; i < 6; i++) {
            v.currentTime += 0.25;
            a.currentTime = v.currentTime;
            v.dispatchEvent(new Event("timeupdate"));
          }
          a.currentTime = v.currentTime + 1;
          a.dispatchEvent(new Event("timeupdate"));
          for (let i = 0; i < 7; i++) {
            v.currentTime += 0.25;
            a.currentTime = v.currentTime;
            v.dispatchEvent(new Event("timeupdate"));
          }
        });
        await expect.poll(codes).toContain("audio_drift");
        expect(codes()).not.toContain("recovery_playing");
        await video.evaluate((v: HTMLVideoElement) => {
          const a = (window as any).track;
          for (let i = 0; i < 12; i++) {
            v.currentTime += 0.25;
            a.currentTime = v.currentTime;
            v.dispatchEvent(new Event("timeupdate"));
          }
        });
        await expect.poll(codes).toContain("recovery_playing");
        expect(lookups).toBe(3);
      } else {
        await expect(video).toHaveAttribute("data-src", cdn + "video");
        if (mode === "ios video") {
          await error();
          await expect(video).toHaveAttribute("data-src", cdn + "webm2");
          await error();
          await expect(video).toHaveAttribute("data-src", cdn + "low");
          expect(reports).toEqual([]);
          return;
        }
        await error(true);
        await expect.poll(codes).toContain("track_audio");
        if (mode === "ios exhausted") {
          await expect.poll(codes).toContain("recovery_failed");
          expect(lookups).toBe(2);
          expect(codes()).not.toContain("recovery_playing");
        } else {
          await expect(video).toHaveAttribute("data-src", cdn + "video2");
          await expect
            .poll(() => page.evaluate(() => (window as any).track.dataset.src))
            .toBe(cdn + "otherAudio");
        }
      }
      expect(JSON.stringify(reports)).not.toContain("googlevideo");
      return;
    }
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
    if (mode === "release 183 missing words") {
      const result = await video.evaluate((v) => {
        const a = Reflect.get(window, "track") as HTMLAudioElement;
        for (let i = 1; i <= 8; i++) {
          a.currentTime = v.currentTime = i / 4;
          v.dispatchEvent(new Event("timeupdate"));
        }
        for (let i = 0; i < 2; i++) {
          v.currentTime += 0.25;
          v.dispatchEvent(new Event("timeupdate"));
        }
        const held = [v.currentTime, a.currentTime];
        v.dispatchEvent(new Event("seeked"));
        a.currentTime = v.currentTime = 2.25;
        v.dispatchEvent(new Event("timeupdate"));
        v.currentTime = 3;
        a.currentTime = 2.5;
        v.dispatchEvent(new Event("timeupdate"));
        const recovered = [v.currentTime, a.currentTime];
        v.currentTime = 27;
        v.dispatchEvent(new Event("seeking"));
        v.dispatchEvent(new Event("seeked"));
        return { held, recovered, seek: a.currentTime };
      });
      expect(result).toEqual({ held: [2, 2], recovered: [2.5, 2.5], seek: 27 });
      return;
    }
    if (mode === "release 183 smooth drift") {
      const result = await video.evaluate((v) => {
        const a = Reflect.get(window, "track") as HTMLAudioElement;
        let rate = 1,
          writes = 0,
          jumps = 0;
        Object.defineProperty(a, "playbackRate", {
          get: () => rate,
          set: (n: number) => {
            rate = n;
            writes++;
          },
        });
        // Advance the underlying clocks independently. Only the player's
        // corrections should go through the companion currentTime setter.
        let audioTime = 0;
        Object.defineProperty(a, "currentTime", {
          get: () => audioTime,
          set: (n: number) => {
            audioTime = n;
            jumps++;
          },
        });
        function run(offset: number) {
          audioTime = v.currentTime + offset;
          const previous = jumps;
          const before = writes;
          for (let i = 0; i < 32; i++) {
            v.currentTime += 0.25;
            audioTime += rate * 0.25;
            v.dispatchEvent(new Event("timeupdate"));
          }
          return {
            jumps: jumps - previous,
            writes: writes - before,
            difference: Math.abs(audioTime - v.currentTime),
            rate,
          };
        }
        const ahead = run(0.23);
        const behind = run(-0.23);
        const severe = run(1);
        v.currentTime = 50;
        v.dispatchEvent(new Event("seeking"));
        v.dispatchEvent(new Event("seeked"));
        return { ahead, behind, severe, audioTime };
      });
      for (const sample of [result.ahead, result.behind]) {
        expect(sample.jumps).toBe(0);
        expect(sample.writes).toBeLessThanOrEqual(3);
        expect(sample.difference).toBeLessThan(0.06);
        expect(sample.rate).toBe(1);
      }
      expect(result.severe.jumps).toBe(1);
      expect(result.audioTime).toBe(50);
      return;
    }
    if (mode === "release 183 paired clocks") {
      await page.getByLabel("Playback settings").dispatchEvent("click");
      await page.getByText("Playback timeline").click();
      await page.getByText("Picture and sound check").click();
      await video.evaluate((v) => {
        const a = Reflect.get(window, "track") as HTMLAudioElement;
        setInterval(() => {
          v.currentTime += 0.25;
          a.currentTime = v.currentTime + 0.08;
          v.dispatchEvent(new Event("timeupdate"));
        }, 250);
      });
      await page.getByText("Check playback", { exact: true }).click();
      await page.clock.runFor(10500);
      await expect(page.locator(".frameResult")).toContainText(
        "Peak clock difference 80 ms",
      );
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
