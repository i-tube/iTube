// A clean guest context. Never print browser exceptions, URLs or response bodies.
import { chromium, webkit } from "playwright";
const name = process.argv[2];
const browser = await { chromium, webkit }[name].launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
let phase = "launch",
  lookups = 0,
  denials = 0,
  media = false,
  relayed = false;
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    serviceWorkers: "allow",
  });
  page.setDefaultTimeout(25000);
  await page.addInitScript(() => {
    for (const name of ["previews", "prepare"])
      localStorage.setItem("itube:profile:guest:" + name, "false");
  });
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
  page.on("response", (r) => {
    if (
      r.status() === 403 &&
      new URL(r.url()).hostname.endsWith(".googlevideo.com")
    )
      denials++;
  });
  await page.goto(process.env.APP || "http://127.0.0.1:4225/");
  phase = "guest home";
  await page.getByLabel("Search", { exact: true }).click();
  phase = "public search";
  await page
    .getByLabel("Search YouTube")
    .fill("Big Buck Bunny Blender Foundation");
  await page.getByLabel("Submit search").click();
  const clip = page.locator('article .card[data-prepare="aqz-KE-bpKQ"]');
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
  phase = "direct connection";
  if (!media || !lookups || relayed) throw Error();
  console.log(name, "played directly");
} catch {
  console.error(name, "failed at", phase);
  process.exitCode = 1;
} finally {
  console.log({ lookups, denials });
  await browser.close();
}
