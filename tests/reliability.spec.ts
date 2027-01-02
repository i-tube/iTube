import { test, expect } from "@playwright/test";
const id = "UC" + "a".repeat(22);
const channel = { id, name: "Observatory" };
const clip = {
  id: "bbbbbbbbbbb",
  by: "Observatory",
  channel: id,
  title: "Telescope optics",
};
const profile = "00000000-0000-4000-8000-000000000001";
const prefix = "itube:profile:" + profile + ":";
const guest = "itube:profile:guest:";
function card(videoId: string, title: string, browseId: string) {
  return {
    videoRenderer: {
      title: { simpleText: title },
      videoId,
      ownerText: {
        runs: [
          { text: title, navigationEndpoint: { browseEndpoint: { browseId } } },
        ],
      },
    },
  };
}
test("guest follows and history rank public recommendations without account access", async ({
  page,
}) => {
  await page.addInitScript(
    ({ guest, channel }) => {
      localStorage.setItem(guest + "following", JSON.stringify([channel]));
      localStorage.setItem(
        guest + "history",
        JSON.stringify([{ id: "aaaaaaaaaaa", title: "Watched" }]),
      );
    },
    { guest, channel },
  );
  let channelLookup = false;
  let empty = false;
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url, headers, body } = r.request().postDataJSON();
    expect(headers.authorization).toBeFalsy();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (!url.includes("/browse")) return r.fulfill({ json: {} });
    channelLookup = JSON.parse(body).browseId === id;
    return r.fulfill({
      json: {
        contents: channelLookup
          ? [card("ddddddddddd", "Channel result", id)]
          : empty
            ? []
            : [
                card("aaaaaaaaaaa", "Watched", ""),
                card("ccccccccccc", "Other", ""),
                card(clip.id, clip.title, id),
              ],
      },
    });
  });
  await page.goto("/");
  await expect(page.locator("article .card").first()).toHaveAttribute(
    "data-prepare",
    clip.id,
  );
  await expect(page.locator("article .card").last()).toHaveAttribute(
    "data-prepare",
    "aaaaaaaaaaa",
  );
  empty = true;
  await page.reload();
  await expect(
    page.getByText("Channel result", { exact: true }).first(),
  ).toBeVisible();
  expect(channelLookup).toBeTruthy();
});
test("guest import merges bookmarks, preserves account settings and only subscribes after confirmation", async ({
  page,
}) => {
  await page.addInitScript(
    ({ profile, guest, prefix, clip, channel }) => {
      sessionStorage.setItem(
        "itube-session",
        JSON.stringify({
          profile,
          access_token: "test",
          refresh_token: "dummy",
          expiry_date: "2099-01-01",
        }),
      );
      localStorage.setItem(guest + "saved", JSON.stringify([clip]));
      localStorage.setItem(guest + "following", JSON.stringify([channel]));
      localStorage.setItem(guest + "seek", "5");
      localStorage.setItem(guest + "autoplay", "true");
      localStorage.setItem(guest + "history", JSON.stringify([clip]));
      localStorage.setItem(guest + "reportErrors", "true");
      localStorage.setItem(
        prefix + "saved",
        JSON.stringify([{ ...clip, id: "aaaaaaaaaaa" }]),
      );
      localStorage.setItem(prefix + "seek", "10");
    },
    { profile, guest, prefix, clip, channel },
  );
  let writes = 0;
  await page.route("**/relay", (r) => {
    const { url, body } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (url.includes("subscription/subscribe")) {
      writes++;
      expect(JSON.parse(body).channelIds).toEqual([id]);
    }
    return r.fulfill({ json: { contents: [] } });
  });
  await page.goto("/");
  await page.getByLabel("Settings", { exact: true }).click();
  await page.getByText("Import guest data", { exact: true }).click();
  await page.getByLabel(/Copy missing/).check();
  const sub = page.getByLabel("Observatory", { exact: true });
  await expect(sub).not.toBeChecked();
  await sub.check();
  const apply = page.getByText("Import selected", { exact: true });
  page.once("dialog", (d) => d.dismiss());
  await apply.click();
  expect(writes).toBe(0);
  page.once("dialog", (d) => d.accept());
  await apply.click();
  await expect(page.getByText(/Import complete/)).toBeVisible();
  expect(writes).toBe(1);
  const storage = await page.evaluate(() => ({ ...localStorage }));
  expect(storage[prefix + "seek"]).toBe("10");
  expect(storage[prefix + "autoplay"]).toBe("true");
  expect(storage[prefix + "history"]).toBeUndefined();
  expect(storage[prefix + "reportErrors"]).toBeUndefined();
  expect(JSON.parse(storage[prefix + "saved"])).toHaveLength(2);
  expect(JSON.parse(storage[guest + "saved"])).toEqual([clip]);
});
test("offline Home and channel snapshots survive cold launch and reconnect", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.evaluate(
    async ({ guest, clip }) => {
      await navigator.serviceWorker.ready;
      localStorage.setItem(
        guest + "pages",
        JSON.stringify({
          at: Date.now(),
          items: [
            { key: "Home/", items: [clip] },
            {
              key: "Channel/" + clip.channel,
              channelInfo: {
                name: "Observatory",
                subscribers: "123 subscribers",
                params: {},
              },
              items: [{ ...clip, title: "Offline upload" }],
            },
          ],
        }),
      );
    },
    { guest, clip },
  );
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Offline · Saved pages")).toBeVisible();
  await expect(page.getByText(clip.title)).toBeVisible();
  await page.getByRole("button", { name: "Observatory" }).click();
  await expect(page.getByText("Offline upload")).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator(".offlineHint")).toHaveCount(0);
});
test("public thumbnails remain visible offline without caching relay responses", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Worker request interception requires Chromium",
  );
  await context.route("https://i.ytimg.com/**", (r) =>
    r.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"/>',
    }),
  );
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    return r.fulfill({ json: { contents: [card(clip.id, clip.title, id)] } });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect(page.locator("article .card").first()).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await (await caches.open("itube-public-images")).keys()).map(
          (r) => r.url,
        ),
      ),
    )
    .toContain("https://i.ytimg.com/vi/bbbbbbbbbbb/hq720.jpg");
  await context.unroute("https://i.ytimg.com/**");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText("Offline · Saved pages")).toBeVisible();
  await expect(page.locator(".thumb img").first()).toHaveJSProperty(
    "naturalWidth",
    640,
  );
  const cached = await page.evaluate(async () =>
    Promise.all(
      (await caches.keys()).map(async (k) =>
        (await (await caches.open(k)).keys()).map((r) => r.url),
      ),
    ),
  );
  expect(cached.flat().join(" ")).not.toMatch(/relay|googlevideo/);
});

test("cached guest launch paints a bounded preview while the relay is pending", async ({
  page,
}) => {
  await page.addInitScript(
    ({ guest, clip }) =>
      localStorage.setItem(
        guest + "pages",
        JSON.stringify({
          at: Date.now(),
          items: [
            {
              key: "Home/",
              items: Array.from({ length: 64 }, (_, i) => ({
                ...clip,
                id: String(i).padStart(11, "0"),
              })),
            },
          ],
        }),
      ),
    { guest, clip },
  );
  await page.route("**/relay", () => {});
  await page.goto("/");
  await expect(page.locator(".restoring article")).toHaveCount(8);
  await expect(page.locator(".restoring img[fetchpriority=high]")).toHaveCount(
    2,
  );
  await expect(page.locator(".restoring article").first()).toContainText(
    clip.title,
  );
});
test("release 128 · guest shelves and search stay isolated from the signed-in library", async ({
  page,
}) => {
  await page.addInitScript(
    ({ guest, channel, clip, prefix }) => {
      localStorage.setItem(guest + "following", JSON.stringify([channel]));
      localStorage.setItem(guest + "saved", JSON.stringify([clip]));
      localStorage.setItem(
        guest + "homeSections",
        JSON.stringify(["Favorite channels", "Watch later"]),
      );
      localStorage.setItem(
        prefix + "moments",
        JSON.stringify([{ video: clip, note: "Never show this", time: 33 }]),
      );
    },
    { guest, channel, clip, prefix },
  );
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url, headers, body } = r.request().postDataJSON();
    expect(headers.authorization).toBeFalsy();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    if (!url.includes("/browse")) return r.fulfill({ json: {} });
    expect(JSON.parse(body).browseId).not.toMatch(
      /FEsubscriptions|VLWL|FEhistory/,
    );
    return r.fulfill({ json: { contents: [card(clip.id, clip.title, id)] } });
  });
  await page.goto("/");
  for (const name of ["Followed channels", "Saved videos"])
    await expect(page.getByRole("region", { name })).toContainText(clip.title);
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByRole("button", { name: "Search library" }).click();
  const sheet = page.getByRole("dialog", { name: "Search library" });
  await expect(sheet).toContainText(clip.title);
  await expect(sheet).not.toContainText("Never show this");
  await expect(sheet).not.toContainText("Include recent YouTube library");
});

test("installed offline reader merges guest queue once without exposing another profile", async ({
  page,
  context,
}) => {
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    return r.fulfill({ json: { contents: [card(clip.id, clip.title, id)] } });
  });
  await page.goto("/");
  await page.evaluate(
    async ({ prefix, guest, clip }) => {
      await navigator.serviceWorker.ready;
      localStorage.setItem(
        prefix + "reading",
        JSON.stringify([{ v: { ...clip, title: "Private entry" } }]),
      );
      localStorage.setItem(
        guest + "reading",
        JSON.stringify([{ v: clip, description: "Guest science notes", lines: [{start:42,text:"Blue sea"}] }]),
      );
    },
    { prefix, guest, clip },
  );
  await context.setOffline(true);
  await page.reload();
  await page.getByText(/^Offline library/).click();
  await page
    .locator(".reading details summary")
    .filter({ hasText: clip.title })
    .click();
  await expect(page.getByText("Guest science notes")).toBeVisible();
  await page.getByLabel("Find in saved transcript").fill("sea");
  await expect(page.locator(".readingHit")).toContainText("Blue sea");
  await page.getByRole("button", {name: "Bookmark page · 0:42"}).click();
  await expect(page.getByRole("button", {name: "Go to bookmark · 0:42"})).toBeVisible();
  await expect(page.getByText("Private entry")).toHaveCount(0);
  await page.getByRole("button", { name: "Add to queue on reconnect" }).click();
  await expect(page.getByText("Cancel queued addition")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel("Search", { exact: true })).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate((k) => localStorage.getItem(k + "offlineQueue"), guest),
    )
    .toBe("[]");
  await page.reload();
  await expect(page.getByLabel("Search", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k + "guestQueue")!),
      guest,
    ),
  ).toEqual([clip]);
});
test("release 136 · installed guest Home restores the scroll offset with the same cards", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    return r.fulfill({
      json: {
        contents: Array.from({ length: 18 }, (_, i) =>
          card(String(i).padStart(11, "0"), "Clip " + i, id),
        ),
      },
    });
  });
  await page.goto("/");
  await expect(page.locator("article")).toHaveCount(18);
  const el = page.locator(".installedFeed");
  await el.evaluate((n) => n.scrollTo(0, 830));
  await expect
    .poll(() =>
      page.evaluate(
        (p) => Number(localStorage.getItem(p + "homeScroll")),
        guest,
      ),
    )
    .toBe(830);
  await page.reload();
  await expect(page.locator(".installedFeed article")).toHaveCount(18);
  await expect.poll(() => el.evaluate((n) => n.scrollTop)).toBe(830);
});

test("release 144 · installed guest history keeps private positions and queued timestamps separate", async ({
  page,
}) => {
  await page.route("https://**/*", (r) => r.abort());
  await page.route("**/relay", (r) => {
    const { url } = r.request().postDataJSON();
    if (url.includes("sw.js_data"))
      return r.fulfill({
        body: ")]}'\n" + JSON.stringify([[0, 0, [[["en", "US"]], "key"]]]),
      });
    return r.fulfill({ json: { contents: [card(clip.id, clip.title, id)] } });
  });
  await page.addInitScript(
    ({ prefix, guest, clip }) => {
      const entry = { ...clip, duration: "3:20", progress: 30 };
      localStorage.setItem(
        prefix + "pos:" + clip.id,
        JSON.stringify({ time: 120, length: 200 }),
      );
      localStorage.setItem(
        guest + "pos:" + clip.id,
        JSON.stringify({ time: 60, length: 200 }),
      );
      localStorage.setItem(guest + "history", JSON.stringify([entry]));
      localStorage.setItem(
        guest + "guestQueue",
        JSON.stringify([{ ...entry, queueStart: 45 }]),
      );
    },
    { prefix, guest, clip },
  );
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByLabel("Browse unfinished videos").click();
  await expect(page.locator(".resumeItem")).toContainText("This device · 1:00");
  await page.getByText("Queue matches · 1").click();
  await expect(
    page.getByText("Already in queue", { exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      (k) =>
        JSON.parse(localStorage.getItem(k + "guestQueue")!).map(
          (v: { queueStart: number }) => v.queueStart,
        ),
      guest,
    ),
  ).toEqual([45]);
});
