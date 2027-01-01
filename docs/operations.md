# Operations and privacy

[Installation](install.md) · [User guide](guide.md)

## Troubleshooting lock-screen playback

If Play advances briefly and freezes, iTube checks the playback clock again and retries from the saved position. A later manual pause cancels the pending Play check. If Pause fails to stop the media element, iTube reloads the stream in a paused state. iOS can delay checks while the app is suspended.

With error reporting enabled, `remote_stall` identifies a failed system resume. `control_stall`, `control_play` and `control_pause` distinguish a stalled in-app Play, a rejected Play request and a Pause that failed to stop playback. A browser permission denial requires another user gesture.

## Serving the app
Build the Dockerfile and serve its port 8080 behind HTTPS. For local development use Node 24, `npm ci` and `npm run dev` on localhost:8080. The relay has no built-in access control. On a public deployment, anyone can use the permitted YouTube endpoints through your IP address. Rate-limit requests at the ingress and use a trusted TLS provider. Never log request bodies or cache relay traffic. The server sees tokens in transit. It stores no user state.

For signed TV history lookups missing a player build timestamp, the relay reads the public YouTube homepage without cookies, authorization or a video ID. Each process caches just the numeric timestamp for one hour. If refresh fails, it keeps the last value and waits at least a minute to retry. Without a cached value the original request still goes through.

The production build precompresses text files with Brotli and gzip. Hashed bundles are immutable for one year. The HTML shell revalidates using an ETag. Icons and the web manifest have shorter lifetimes. Keep the CDN configured to respect origin headers, bypass /relay and preserve OAuth responses without transformations. A TLS-terminating CDN can see the relay traffic.

iTube keeps the YouTube grant on this device across launches. A non-exportable Web Crypto key and the encrypted grant live in IndexedDB. Code running on the app origin can still use the key. If durable storage is unavailable, the app warns you and uses tab storage. Clearing website data, storage eviction or Google revocation can require another sign-in. Settings → Sign out clears the local grant without revoking it at Google.

Cards, Shorts and the player reuse creator images from feeds and watch details. Cards missing an image use anonymous owner lookups through the relay. The feed prioritizes thumbnails and owner metadata up to 1680 pixels ahead and 480 pixels behind in the current scroll direction, with at most two concurrent lookups. Offline, hidden, Save-Data and 2G starts use the visible area only. Public logo URLs are cached locally for up to seven days by channel, or by video for collaborations and unidentified uploaders. Display names alone never establish identity. Thumbnail choices are remembered in memory for 30 minutes, separately for videos and Shorts. Playback diagnostics show local cache hits, misses and shared requests. The browser manages image downloads independently.

Recent searches, bookmarks, resume positions and preferences have separate local keys for the selected YouTube channel. If YouTube does not provide an unambiguous channel ID, a random profile lasts for that saved sign-in. Signing out and authorizing again in that case starts a fresh profile. Only one grant is active at a time. Signing out clears encrypted snapshots and turns off reporting. Image caches and aggregate release metrics are device-wide. Local profiles prevent accidental mixing in the UI. Same-origin scripts can still read local storage. Clear local data before sharing a device and clear website data to remove every profile. YouTube.js uses unofficial APIs that can change. Direct playback requires a compatible Google CDN response and a working network. Both guests and signed-in viewers use an anonymous stream lookup. Safari prefers native HLS. For seven days iTube remembers local format outcomes by reported network type. It can prefer a supported direct format after native failures, or favor a more reliable codec at the same resolution. Explicit CDN refusals do not count as codec failures. For on-demand video in browsers without reliable native HLS, iTube selects compatible direct files. When audio and video are separate, the video clock drives a second audio element. This avoids reading the CDN response in JavaScript. Live or manifest-only streams still need native HLS or a CDN that permits cross-origin requests for hls.js. Linux WebKit builds also need functioning GStreamer decoders for the selected formats. There is no media relay fallback.

When the CDN refuses a media request, iTube drops the cached stream and requests fresh playback metadata up to twice. For a rejected direct video track, iTube tries a different supported format at the same resolution when available. It keeps the audio selection separate. Audio and video still load directly from Google. The optional error report uses `cdn_denied` only when the browser exposes a 403. A generic media error alone cannot identify the HTTP status.

The service worker caches up to 96 public YouTube thumbnails under 1 MiB each. It omits credentials and skips signed URLs, private responses and media. Clearing local data or signing out deletes this cache. Allow `https://i.ytimg.com` in the worker’s connect policy. A browser can evict cached data earlier.

## Mix lookups

For signed-in Mixes, iTube first reads the TV watch response using YouTube.js. Only tiles whose playback action matches the requested playlist ID are eligible. If no tracks match, iTube tries web and then mobile web while the app is visible and online. Guest sessions start with web. Each request includes a starting video when available. iTube uses the current session for every request and rejects an explicitly signed-out response for an account. These internal response shapes can change. Recommendations beside the playlist are excluded.

Opt-in reports use `mix_fallback` for a successful fallback and `mix_load` when the list cannot be loaded. Neither includes playlist IDs, video IDs or titles. Opening a Mix loads metadata. Tap a track or **Play all** to begin playback, as [WebKit can require a user gesture](https://webkit.org/blog/6784/new-video-policies-for-ios/) for audible media.

## Direct playback recovery

On iPhone and iPad, each new on-demand play starts with native HLS when YouTube offers a compatible manifest. Past format scores cannot suppress that first attempt. If HLS fails or is unavailable, iTube prefers a single file containing picture and sound, even at a lower resolution. Separate tracks remain available when a combined file would remove language choices or no compatible combined file remains.

On automatic retries, the iOS player excludes failed formats across fresh URLs. A failed companion track can be replaced by another encoding of the same language. If all compatible options fail, playback stops with a retry option. Manual retry starts a new attempt. Exclusions stay in memory and clear after 20 seconds of progress. All media still travels directly from the CDN.

Other platforms prefer a healthy combined stream at the same resolution when separate language tracks are unnecessary. If direct video or native iOS on-demand HLS takes 10 seconds to start, iTube requests fresh URLs and tries another compatible format at the same resolution or a lower resolution when available. This leaves the saved quality preference unchanged. A foreground video clock that stops for six seconds between samples with at least three seconds buffered can trigger the same recovery. Pauses, background playback and seeks are excluded from this early freeze check.

With **Direct tracks**, iTube holds audio that runs ahead of a frozen picture. If the video keeps advancing while audio stops, iTube tries to restart the audio twice before escalating to stream recovery. Ten seconds of stable progress restores the audio retry budget. Safari can still require a tap to resume.

Opt-in diagnostics distinguish separate tracks (`paired`) from a combined file (`file`). The codes `audio_paused`, `audio_stall` and `audio_drift` describe an unexpected pause, a stopped audio clock and a synchronization correction. `direct_start` and `buffered_freeze` identify early recovery attempts. No media URLs, track names or playback positions are sent.

Opt-in reports identify failures in HLS, a combined file, separate video or separate audio with `track_hls`, `track_combined`, `track_video` and `track_audio`. A `recovery_playing` event requires at least two seconds of progress across three or more updates since the last interruption or drift correction and, for separate audio, a moving audio clock close to the video. This cannot verify audible speaker output. `recovery_failed` indicates an exhausted recovery. `recovery_gesture` and `audio_blocked` indicate a browser playback restriction. Reports are rate limited and contain no session identifier.

## Live playback checks

The **Public playback** GitHub workflow supports manual runs. Set the repository variable `LIVE_PLAYBACK=true` to opt into daily checks at 06:23 UTC. YouTube can require login on hosted runners, so test manually first. For repeatable checks on your own network, schedule the commands below with `APP` set to your instance URL. Each browser opens a clean guest session on a local build, searches for a public Blender film, verifies direct playback and prints counts, test phases and a limited set of playback status codes. A search failure can indicate changed availability. A failure from a hosted runner can also reflect YouTube restrictions on that network. Playwright WebKit runs on Linux and cannot verify iPhone hardware decoding, AirPlay or iOS suspension.

To run locally, install the Playwright browsers and start the built server with `PORT=4225 node server.mjs`. In another terminal run `node scripts/check-playback.mjs chromium` and `node scripts/check-playback.mjs webkit`. Append `--mini` to exercise the installed layout, swipe down, scroll the feed, verify that playback advances in the visible mini-player and expand it again. This simulates standalone mode in a desktop browser.

## Verification

Run `npm ci`, `npx playwright install chromium`, `npm run build` and `npm test`. Browser tests use simulated accounts, feeds, media events and sponsor segments. They do not modify an account. Test real playback, account updates and Home Screen behavior separately on iPhone.

MIT covers original iTube code. This project is independent of YouTube and Google.

## Compare playback across releases

Import [the Grafana dashboard](../examples/playback.json) with a Loki data source using UID **loki**. Collect JSON stdout from all replicas with the label **app="itube"** or adjust the selector. Restrict dashboard access to operators. If your ingress logs URLs, omit query strings on the root path to keep incoming shares private.

Filtering on **itube.performance** gives opt-in summaries grouped by client version. Percentiles use available timings. The recovery ratio divides successful recoveries by retry attempts, including multiple attempts in one session. A missing ratio means there were no measured retries. Empty graphs can mean nobody opted in. Results are sampled, self-reported and subject to browser visibility and delivery limits. They cannot establish unique viewer counts or service availability.

## Release checks

Playback by release compares cold and prepared starts against the previous recorded release with data for each category. Different videos, devices, networks and small samples can distort this comparison.

The browser tests include repeated playback, synthetic clock progression, mini-player visibility and luminance comparisons at three viewport sizes. To refresh snapshots after reviewing an intentional design change, run `ITUBE_VISUAL_BASELINES=write npm test -- -g "visual regression of settings"` in the matching browser environment. Review the full-size screenshots in the test output before committing the small grayscale references in `tests/layout`. Browser tests do not establish native iPhone power use or lock-screen behavior.
