# iTube

An independent, self-hosted YouTube client for iPhone Safari. YouTube.js runs in the browser. A small Node service serves the app and forwards selected API requests. Media goes directly from Google to the device. No TubeTV installation, account database or media proxy is required.

## Use

1. Open the protected site in Safari, then use Share → Add to Home Screen for standalone mode. Sign in inside the installed app because Safari and standalone storage can be separate.
2. Select **Sign in to YouTube**. Copy the device code and open Google, approve only the code you requested, then close the Google tab. If Safari blocks clipboard access or a popup, use the manual link.
3. Browse Home, Subscriptions, History or You. Find a video with Search, tap a channel, or open a card’s menu to share or save. Watch later and Liked videos read YouTube lists. Saved is local to this device.
4. Tap the down arrow or swipe down on the player header to keep watching in the mini-player. Tap the waveform for playback speed, sponsor settings and local diagnostics. The player sends watch progress after ten seconds, periodically and on pause. Account actions depend on YouTube accepting the TV session.

### SponsorBlock

Community annotations come from [SponsorBlock](https://sponsor.ajay.app/). Auto skips sponsor segments only. Undo replays the segment without skipping it again during the current video. Ask shows a skip button. Off disables lookups. Choose the mode in Settings or Playback. Lookups send a four-character SHA-256 prefix of the video ID directly to SponsorBlock, which also sees the requesting IP. The app matches records locally. No Google credentials go to SponsorBlock. Coverage varies and native fullscreen can hide inline controls.

## Hosting

Build the Dockerfile and serve its port 8080 behind HTTPS and private authentication covering **all paths**, including POST /relay. For local development use Node 24, `npm ci` and `npm run dev` on localhost:8080. The relay has no built-in access control. Restrict access to trusted users. Never log request bodies or cache relay traffic. The server sees tokens in transit. It stores no user state.

iTube keeps the YouTube grant on this device across launches. A non-exportable Web Crypto key and the encrypted grant live in IndexedDB. Code running on the app origin can still use the key. If durable storage is unavailable, the app warns you and uses tab storage. Clearing website data, storage eviction or Google revocation can require another sign-in. Settings → Sign out clears the local grant without revoking it at Google. Keycloak sessions are independent.

Visible cards without a logo use an anonymous YouTube owner lookup through the relay. The browser caches logo URLs by channel for seven days. Initials remain a fallback.

Recent searches, saved videos, resume positions and preferences use local storage, shared across accounts in this browser profile. Clear local data in Settings before sharing a device. YouTube.js uses unofficial APIs that can change. Direct playback requires a compatible Google CDN response and a working network. Safari uses native HLS. Other browsers can use hls.js only when the CDN allows cross-origin requests. There is no media relay fallback.

## Verification

Run `npm ci`, `npx playwright install chromium`, `npm run build` and `npm test`. Browser tests use simulated accounts, feeds, media events and sponsor segments. They do not modify an account. Test real playback, account updates and Home Screen behavior separately on iPhone.

MIT covers original iTube code. This project is independent of YouTube and Google.
