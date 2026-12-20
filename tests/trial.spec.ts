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
    await page.route("https://**", (r) => r.abort());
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
