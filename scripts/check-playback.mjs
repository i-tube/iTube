// A clean guest context. Never print browser exceptions, URLs or response bodies.
import { chromium, webkit } from "playwright";
const name = process.argv[2];
const prepared = process.argv.includes("--prepared");
const browser = await { chromium, webkit }[name].launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
let phase = "launch",
  availability = "unknown",
  lookups = 0,
  http403Responses = 0,
  media = false,
  relayed = false;
try {
  const page = await browser.newPage({
    locale: "en-US",
    viewport: { width: 390, height: 844 },
    serviceWorkers: "allow",
  });
  page.setDefaultTimeout(25000);
  const mini = process.argv.includes("--mini");
  if (mini)
    await page.addInitScript(() =>
      Object.defineProperty(navigator, "standalone", { value: true }),
    );
  await page.addInitScript((prepare) => {
    window.media403Errors = 0;
    // Detached audio elements do not bubble error events to the document.
    const m = HTMLMediaElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(m, "src");
    const observed = new WeakSet();
    Object.defineProperty(m, "src", {
      ...desc,
      set(value) {
        if (!observed.has(this)) {
          observed.add(this);
          this.addEventListener("error", () => {
            if (/\b403\b/.test(this.error?.message ?? ""))
              window.media403Errors++;
          });
        }
        desc.set.call(this, value);
      },
    });
    for (const name of ["previews", prepare ? "lookupOnly" : "prepare"])
      localStorage.setItem("itube:profile:guest:" + name, "false");
  }, prepared);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname.endsWith(".googlevideo.com")) media = true;
    if (u.pathname === "/relay" && r.method() === "POST") {
      const { url, headers } = r.postDataJSON();
      if (
        new URL(url).hostname.endsWith(".googlevideo.com") ||
        headers?.authorization
      )
        relayed = true;
      if (new URL(url).pathname.endsWith("/player")) lookups++;
    }
  });
  page.on("response", async (r) => {
    const req = r.request();
    if (
      new URL(r.url()).pathname === "/relay" &&
      req.method() === "POST" &&
      new URL(req.postDataJSON().url).pathname.endsWith("/player")
    ) {
      try {
        const data = await r.json();
        const status = data?.playabilityStatus?.status;
        availability = [
          "OK",
          "LOGIN_REQUIRED",
          "UNPLAYABLE",
          "ERROR",
          "AGE_CHECK_REQUIRED",
        ].includes(status)
          ? status
          : "unknown";
        if (
          availability === "OK" &&
          !(
            data.streamingData?.adaptiveFormats?.length ||
            data.streamingData?.formats?.length ||
            data.streamingData?.hlsManifestUrl
          )
        )
          availability = "NO_STREAMS";
      } catch {
        availability = "lookup HTTP " + r.status();
      }
    }
    if (
      r.status() === 403 &&
      new URL(r.url()).hostname.endsWith(".googlevideo.com")
    )
      http403Responses++;
  });
  await page.goto(process.env.APP || "http://127.0.0.1:4225/");
  phase = "guest home";
  const search = page.getByLabel("Search", { exact: true });
  await search.waitFor();
  console.log(
    "Search ready (ms)",
    await page.evaluate(() => Math.round(performance.now())),
  );
  await search.click();
  phase = "public search";
  await page.getByLabel("Search YouTube").fill("Me at the zoo jawed");
  await page.getByLabel("Submit search").click();
  const clip = page.locator('article .card[data-prepare="jNQXAC9IVRw"]');
  await clip.first().waitFor();
  await page.evaluate(() => {
    document.addEventListener(
      "click",
      () => {
        const start = performance.now();
        function attach() {
          const v = document.querySelector(".watch video");
          if (!v) {
            if (performance.now() - start < 20000)
              requestAnimationFrame(attach);
            return;
          }
          window.mountMs = Math.round(performance.now() - start);
          v.requestVideoFrameCallback?.(() => {
            window.firstFrameMs = Math.round(performance.now() - start);
          });
        }
        requestAnimationFrame(attach);
        document.addEventListener(
          "playing",
          function started(event) {
            if (!event.target.matches?.(".watch video")) return;
            document.removeEventListener("playing", started, true);
            window.startMs = Math.round(performance.now() - start);
          },
          true,
        );
      },
      { once: true, capture: true },
    );
  });
  if (prepared) await page.waitForTimeout(2800);
  await clip.first().click();
  phase = "playback";
  await page.waitForFunction(() => {
    const v = document.querySelector(".watch video");
    return (
      v &&
      !v.paused &&
      v.videoWidth > 0 &&
      v.currentTime > 2 &&
      new URL(v.currentSrc).hostname.endsWith(".googlevideo.com")
    );
  });
  console.log(
    "Click to playing (ms)",
    await page.evaluate(() => window.startMs),
  );
  phase = "first frame budget";
  const timing = await page.evaluate(() => ({
    frame: window.firstFrameMs,
    mount: window.mountMs,
    callback: "requestVideoFrameCallback" in HTMLVideoElement.prototype,
  }));
  console.log("Player mount and compositor frame (ms)", timing);
  const budgetMs = prepared
    ? name === "webkit"
      ? 10000
      : 2500
    : name === "webkit"
      ? 15000
      : 6000;
  console.log(
    "First frame budget (ms)",
    budgetMs,
    prepared ? "preloading enabled" : "cold",
  );
  if (!Number.isFinite(timing.mount) || timing.mount > 3000) throw Error();
  if (
    timing.callback &&
    (!Number.isFinite(timing.frame) || timing.frame > budgetMs)
  )
    throw Error();
  phase = "direct connection";
  if (!media || !lookups || relayed) throw Error();
  console.log(name, "played directly");
  if (mini) {
    phase = "minimizing";
    const video = await page.locator(".watch video").elementHandle();
    const before = await video.evaluate((v) => v.currentTime);
    await page.mouse.move(160, 138);
    await page.mouse.down();
    await page.mouse.move(160, 410, { steps: 9 });
    await page.mouse.up();
    await page.locator(".mini .dock").waitFor();
    phase = "visible mini-player with advancing playback";
    await page
      .locator(".installedFeed")
      .evaluate((feed) => feed.scrollBy(0, 360));
    await page.waitForFunction(
      ({ video, before }) => {
        const dock = video.closest(".mini .dock");
        if (
          !dock ||
          video.paused ||
          video.currentTime < before + 2 ||
          !video.videoWidth
        )
          return false;
        const r = dock.getBoundingClientRect();
        return (
          r.width > 140 &&
          r.height > 70 &&
          r.top >= 0 &&
          r.bottom <=
            document.querySelector(".navAnchor").getBoundingClientRect().top &&
          dock.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        );
      },
      { video, before },
    );
    phase = "expanding mini-player";
    await page.locator(".mini .expand").click();
    await page.locator(".watch video").waitFor();
    if (!(await video.evaluate((v) => v.isConnected && !v.paused)))
      throw Error();
    console.log(name, "mini-player remained visible, playing and tappable");
  }
} catch {
  console.error(name, "failed at", phase);
  process.exitCode = 1;
} finally {
  const media403Errors = await browser
    .contexts()[0]
    ?.pages()[0]
    ?.evaluate(() => window.media403Errors)
    .catch(() => undefined);
  console.log({
    availability,
    lookups,
    media,
    http403Responses,
    media403Errors,
  });
  await browser.close();
}
