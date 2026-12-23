import { test, expect } from "@playwright/test";

test("static assets negotiate compression, validators and cache lifetimes", async ({
  request,
}) => {
  expect((await request.get("/sw.js")).headers()["cache-control"]).toBe(
    "private, no-store",
  );
  const page = await request.get("/", {
    headers: { "accept-encoding": "br, gzip" },
  });
  expect(page.status()).toBe(200);
  expect(page.headers()).toMatchObject({
    "content-encoding": "br",
    "cache-control": "public, no-cache, must-revalidate",
    vary: "Accept-Encoding",
  });
  const match = (await page.text()).match(/src="(\/assets\/[^"]+\.js)"/);
  const url = match![1];
  const plain = await request.get(url, {
    headers: { "accept-encoding": "identity" },
  });
  expect(plain.headers()["content-encoding"]).toBeUndefined();
  expect(plain.headers()["cache-control"]).toContain(
    "max-age=31536000, immutable",
  );
  for (const [accept, encoding] of [
    ["gzip, br", "br"],
    ["br;q=0, gzip", "gzip"],
    ["gzip;q=1, br;q=0.2", "gzip"],
  ]) {
    const asset = await request.get(url + "?v=1", {
      headers: { "accept-encoding": accept },
    });
    expect(asset.headers()["content-encoding"]).toBe(encoding);
    expect(asset.headers().etag).toBe(plain.headers().etag);
    expect(Number(asset.headers()["content-length"])).toBeLessThan(
      Number(plain.headers()["content-length"]),
    );
    expect((await asset.body()).equals(await plain.body())).toBeTruthy();
  }
  const cached = await request.get("/", {
    headers: { "if-none-match": page.headers().etag },
  });
  expect(cached.status()).toBe(304);
  const head = await request.head("/manifest.webmanifest");
  expect(head.headers()["cache-control"]).toContain("max-age=300");
  const image = await request.get("/apple.png");
  expect(image.headers()["cache-control"]).toContain("max-age=86400");
  expect(image.headers()["content-encoding"]).toBeUndefined();
  expect(
    (
      await request.get(url, { headers: { "accept-encoding": "*;q=0" } })
    ).status(),
  ).toBe(406);
});

test("relay and error responses cannot enter shared caches", async ({
  request,
}) => {
  for (const response of [
    await request.get("/relay"),
    await request.post("/relay", { data: {} }),
    await request.get("/assets/missing.js"),
    await request.get("/index.html.br"),
  ]) {
    expect([403, 404]).toContain(response.status());
    expect(response.headers()["cache-control"]).toBe("private, no-store");
  }
});

test("iPhone startup assets match their declared size and orientation", async ({
  request,
}) => {
  const html = await (await request.get("/")).text();
  for (const [w, h] of [
    [1179, 2556],
    [2556, 1179],
    [1170, 2532],
    [1206, 2622],
  ]) {
    const path = "/launch/" + w + "x" + h + ".png";
    expect(html).toContain(
      'rel="apple-touch-startup-image" href="' + path + '"',
    );
    const image = await request.get(path);
    expect(image.headers()["content-type"]).toBe("image/png");
    const data = await image.body();
    expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([w, h]);
  }
});

test("diagnostics accepts only consented, bounded, structured reports", async ({
  request,
}) => {
  const data = {
    consent: true,
    version: "0.0.0",
    code: "media",
    standalone: false,
    hidden: false,
    online: true,
    engine: "native",
    paused: false,
    resuming: true,
    seeking: false,
    network: 2,
    ready: 1,
    mediaError: 3,
  };
  const headers = { "X-iTube": "1" };
  const trace = {
    ...data,
    code: "background",
    steps: [
      "hidden",
      "active",
      "armed",
      "pause",
      "active",
      "attempt",
      "denied",
      "returned_paused",
    ],
  };
  expect(
    (await request.post("/diagnostics", { headers, data: trace })).status(),
  ).toBe(204);
  const timed = { ...trace, pauseMs: -155, attemptMs: 1, playingMs: null };
  expect(
    (await request.post("/diagnostics", { headers, data: timed })).status(),
  ).toBe(204);
  for (const extra of [
    { pauseMs: -2001 },
    { attemptMs: 60001 },
    { playingMs: 3 },
    { pauseMs: 2 },
    { attemptMs: "5" },
    { pauseMs: 0.1 },
    { playingMs: 0, steps: [...trace.steps, "playing"] },
  ]) {
    expect(
      (
        await request.post("/diagnostics", {
          headers,
          data: { ...timed, ...extra },
        })
      ).status(),
    ).toBe(400);
  }
  for (const extra of [
    { pauseMs: 0 },
    { steps: [] },
    { steps: Array(25).fill("hidden") },
    { steps: ["private"] },
    { steps: ["constructor"] },
    { steps: [{}] },
    { consent: false },
    { position: 42 },
    { code: "media" },
  ]) {
    expect(
      (
        await request.post("/diagnostics", {
          headers,
          data: { ...trace, ...extra },
        })
      ).status(),
    ).toBe(400);
  }
  const valid = await request.post("/diagnostics", { headers, data });
  expect(valid.status()).toBe(204);
  expect(valid.headers()["cache-control"]).toContain("no-store");
  for (const extra of [
    { consent: false },
    { code: "invalid" },
    { code: "constructor" },
    { url: "unexpected" },
    { mediaError: 5 },
    { ready: -1 },
    { standalone: 1 },
    { version: "0.0.0\nextra" },
  ]) {
    expect(
      (
        await request.post("/diagnostics", {
          headers,
          data: { ...data, ...extra },
        })
      ).status(),
    ).toBe(400);
  }
  expect((await request.post("/diagnostics", { data })).status()).toBe(403);
  expect(
    (
      await request.post("/diagnostics", {
        headers: { ...headers, "sec-fetch-site": "cross-site" },
        data,
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await request.post("/diagnostics", {
        headers,
        data: { ...data, extra: "x".repeat(1100) },
      })
    ).status(),
  ).toBe(413);
});

test("performance reports enforce rounding, consent and allowed fields", async ({
  request,
}) => {
  const send = (extra: object) =>
    request.post("/diagnostics", {
      headers: { "X-iTube": "1" },
      data: {
        consent: true,
        version: "0.0.0",
        code: "performance",
        prepared: true,
        timing: "frame",
        startMs: 300,
        apiMs: 100,
        stalls: 1,
        waitMs: 900,
        stallsPerMinute: null,
        ...extra,
      },
    });
  expect((await send({})).status()).toBe(204);
  const extended = { reused: true, failures: 1, imageHitPercent: 82 };
  expect((await send(extended)).status()).toBe(204);
  const failed = {
    ...extended,
    denials: 1,
    recovered: 0,
    recoveries: 1,
    timing: "failed",
    startMs: null,
    apiMs: null,
  };
  expect((await send(failed)).status()).toBe(204);
  for (const extra of [
    { denials: -1 },
    { recovered: 2 },
    { failures: 0 },
    { startMs: 100 },
    { timing: "frame" },
  ])
    expect((await send({ ...failed, ...extra })).status()).toBe(400);

  for (const extra of [
    { ...extended, failures: -1 },
    { ...extended, imageHitPercent: 101 },
    { ...extended, reused: "yes" },
    { consent: false },
    { id: "x" },
    { waitMs: 1 },
    { apiMs: -100 },
    { stalls: 1000 },
    { startMs: 600100 },
    { timing: "unexpected" },
  ])
    expect((await send(extra)).status()).toBe(400);
});
test("new YouTube writes require credentials and reject arbitrary playlist edits", async ({
  request,
}) => {
  const send = (path: string, headers = {}, data = {}) =>
    request.post("/relay", {
      headers: { "X-iTube": "1" },
      data: {
        method: "POST",
        headers,
        body: JSON.stringify(data),
        url: "https://www.youtube.com/youtubei/v1/" + path,
      },
    });
  for (const path of [
    "like/like",
    "like/dislike",
    "like/removelike",
    "comment/perform_comment_action",
    "comment/create_comment_reply",
    "feedback",
    "playlist/create",
    "playlist/delete",
    "notification/get_unseen_count",
    "notification/get_notification_menu",
    "subscription/subscribe",
    "subscription/unsubscribe",
    "playlist/get_add_to_playlist",
    "browse/edit_playlist",
  ])
    expect((await send(path)).status()).toBe(403);
  for (const [path, data] of [
    ["playlist/create", { privacyStatus: "PUBLIC", title: "test" }],
    [
      "playlist/create",
      { privacyStatus: "PRIVATE", title: "test", videoIds: ["bad"] },
    ],
    ...[
      [],
      ["abcdefghijk", "bad"],
      ["abcdefghijk", "abcdefghijk"],
      Array.from({ length: 101 }, (_, i) => String(i).padStart(11, "0")),
    ].map((videoIds) => [
      "playlist/create",
      { privacyStatus: "PRIVATE", title: "test", videoIds },
    ]),
    ["playlist/delete", { playlistId: "WL" }],
    [
      "browse/edit_playlist",
      {
        playlistId: "PLtest",
        actions: [
          {
            action: "ACTION_MOVE_VIDEO_AFTER",
            setVideoId: "same",
            movedSetVideoIdPredecessor: "same",
          },
        ],
      },
    ],
  ] as const)
    expect(
      (await send(path, { authorization: "Bearer test" }, data)).status(),
    ).toBe(403);
  for (const target of [
    "invalid",
    { playlistId: "abcdefghijk" },
    { videoId: "invalid" },
  ])
    expect(
      (
        await send("like/like", { authorization: "Bearer test" }, { target })
      ).status(),
    ).toBe(403);
  expect(
    (
      await send(
        "browse/edit_playlist",
        { authorization: "Bearer test" },
        { playlistId: "WL", actions: [{ action: "ACTION_SET_PLAYLIST_NAME" }] },
      )
    ).status(),
  ).toBe(403);
});

test("TV history uses one anonymous player build lookup and preserves existing timestamps", async () => {
  const { historyPlayer } = await import("../history-player.mjs");
  const requests: any[] = [];
  const prepare = historyPlayer(async (url: string, options: RequestInit) => {
    requests.push({ url, options });
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const text of [
            '<script>{"ST',
            'S":20802001',
            ',"other":1}</script>',
          ])
            controller.enqueue(new TextEncoder().encode(text));
          controller.close();
        },
      }),
    );
  });
  const body = (clientName: string, signatureTimestamp?: number) =>
    JSON.stringify({
      context: { client: { clientName } },
      videoId: "abcdefghijk",
      playbackContext: {
        contentPlaybackContext: { signatureTimestamp, vis: 0 },
      },
    });
  for (const input of ["bad", body("VISIONOS"), body("TVHTML5", 12345)])
    expect(await prepare(input)).toBe(input);
  expect(requests).toHaveLength(0);
  const input = body("TVHTML5");
  const expected = body("TVHTML5", 20802001);
  const updated = await Promise.all([prepare(input), prepare(input)]);
  for (const result of [...updated, await prepare(input)])
    expect(JSON.parse(result)).toEqual(JSON.parse(expected));
  expect(requests).toHaveLength(1);
  expect(requests[0].url).toBe("https://www.youtube.com/");
  expect(Object.keys(requests[0].options.headers).sort()).toEqual([
    "accept-language",
    "user-agent",
  ]);
  expect(requests[0].options.redirect).toBe("error");
  expect(requests[0].options.body).toBeUndefined();
});
test("missing public build data preserves the TV request and limits retries", async () => {
  const { historyPlayer } = await import("../history-player.mjs");
  const input = JSON.stringify({
    context: { client: { clientName: "TVHTML5" } },
    playbackContext: { contentPlaybackContext: {} },
  });
  for (const text of [
    "no config",
    '{"STS":123456789012}',
    "x".repeat(2100000) + '{"STS":20802001}',
    null,
  ]) {
    let attempts = 0;
    const prepare = historyPlayer(async () => {
      attempts++;
      if (!text) throw Error();
      return new Response(text);
    });
    expect(await prepare(input)).toBe(input);
    expect(await prepare(input)).toBe(input);
    expect(attempts).toBe(1);
  }
});
