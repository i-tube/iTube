# Operations and privacy

[Installation](install.md) · [User guide](guide.md)

## Serving the app
Build the Dockerfile and serve its port 8080 behind HTTPS. For local development use Node 24, `npm ci` and `npm run dev` on localhost:8080. The relay has no built-in access control. On a public deployment, anyone can use the permitted YouTube endpoints through your IP address. Rate-limit requests at the ingress and use a trusted TLS provider. Never log request bodies or cache relay traffic. The server sees tokens in transit. It stores no user state.

The production build precompresses text files with Brotli and gzip. Hashed bundles are immutable for one year. The HTML shell revalidates using an ETag. Icons and the web manifest have shorter lifetimes. Keep the CDN configured to respect origin headers, bypass /relay and preserve OAuth responses without transformations. A TLS-terminating CDN can see the relay traffic.

iTube keeps the YouTube grant on this device across launches. A non-exportable Web Crypto key and the encrypted grant live in IndexedDB. Code running on the app origin can still use the key. If durable storage is unavailable, the app warns you and uses tab storage. Clearing website data, storage eviction or Google revocation can require another sign-in. Settings → Sign out clears the local grant without revoking it at Google.

Cards, Shorts and the player reuse creator images from feeds and watch details. Cards missing an image use anonymous owner lookups through the relay. The feed prioritizes thumbnails and owner metadata up to 1680 pixels ahead and 480 pixels behind in the current scroll direction, with at most two concurrent lookups. Offline, hidden, Save-Data and 2G starts use the visible area only. Public logo URLs are cached locally for up to seven days by channel, or by video for collaborations and unidentified uploaders. Display names alone never establish identity. Thumbnail choices are remembered in memory for 30 minutes, separately for videos and Shorts. Playback diagnostics show local cache hits, misses and shared requests. The browser manages image downloads independently.

Recent searches, bookmarks, resume positions and preferences have separate local keys for the selected YouTube channel. If YouTube does not provide an unambiguous channel ID, a random profile lasts for that saved sign-in. Signing out and authorizing again in that case starts a fresh profile. Only one grant is active at a time. Signing out clears encrypted snapshots and turns off reporting. Image caches and aggregate release metrics are device-wide. Local profiles prevent accidental mixing in the UI. Same-origin scripts can still read local storage. Clear local data before sharing a device and clear website data to remove every profile. YouTube.js uses unofficial APIs that can change. Direct playback requires a compatible Google CDN response and a working network. Both guests and signed-in viewers use an anonymous stream lookup. Safari uses native HLS. For on-demand video in browsers without reliable native HLS, iTube selects compatible direct files. When audio and video are separate, the video clock drives a second audio element. This avoids reading the CDN response in JavaScript. Live or manifest-only streams still need native HLS or a CDN that permits cross-origin requests for hls.js. Linux WebKit builds also need functioning GStreamer decoders for the selected formats. There is no media relay fallback.

When the CDN refuses a media request, iTube drops the cached stream and requests fresh playback metadata up to twice. Audio and video still load directly from Google. The optional error report uses `cdn_denied` only when the browser exposes a 403. A generic media error alone cannot identify the HTTP status.

## Verification

Run `npm ci`, `npx playwright install chromium`, `npm run build` and `npm test`. Browser tests use simulated accounts, feeds, media events and sponsor segments. They do not modify an account. Test real playback, account updates and Home Screen behavior separately on iPhone.

MIT covers original iTube code. This project is independent of YouTube and Google.
