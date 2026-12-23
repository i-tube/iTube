// The TV player needs the public player build timestamp even when we request
// only tracking metadata. Never forward a viewer's headers or ID to the homepage.
async function playerTimestamp(request) {
  const response = await request("https://www.youtube.com/", {
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    headers: {
      "accept-language": "en-US",
      "user-agent":
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/133.0.0.0 Safari/537.36",
    },
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return;
  }
  let tail = "",
    bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.length;
    if (bytes > 2 * 1024 * 1024) return;
    const text = tail + Buffer.from(chunk).toString("latin1");
    const match = /"STS"\s*:\s*([1-9]\d{4,9})\s*[,}]/.exec(text);
    if (match) return Number(match[1]);
    tail = text.slice(-64);
  }
}

export function historyPlayer(request = fetch) {
  let value,
    pending,
    expires = 0;
  return async function prepare(body) {
    let payload;
    try {
      payload = JSON.parse(body);
    } catch {
      return body;
    }
    const playback = payload?.playbackContext?.contentPlaybackContext;
    if (
      payload?.context?.client?.clientName !== "TVHTML5" ||
      !playback ||
      typeof playback !== "object" ||
      Array.isArray(playback) ||
      playback.signatureTimestamp != null
    )
      return body;
    if (Date.now() >= expires) {
      // Share a cold fetch across viewers. Retain the last known value on
      // transient errors and limit failed refreshes to once per minute.
      pending ??= playerTimestamp(request)
        .catch(() => undefined)
        .then((stamp) => {
          if (stamp) value = stamp;
          expires = Date.now() + (stamp ? 3600000 : 60000);
          pending = undefined;
        });
      await pending;
    }
    if (!value) return body;
    playback.signatureTimestamp = value;
    return JSON.stringify(payload);
  };
}
