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
  await page.route("https://**", (r) => r.abort());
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
