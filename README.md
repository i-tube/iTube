# iTube

An independent mobile web client for [TubeTV](https://github.com/eddieatjollyroger/smarttubelite). Install from Safari using Share → Add to Home Screen. Requires a network connection. MIT covers the original client code only.

## Hosting

Build with Node 24, `npm ci && npm run build`, or build the Dockerfile and serve on port 8080. Place both services behind the same private authentication boundary. **Everyone with access shares the same YouTube account.** Sign in to YouTube using TubeTV's own UI first.

Route GET /feed to TubeTV's /, and forward /subs, /history, /search, /channel and the required /api routes unchanged (including byte ranges, query strings and POST /api/log). Serve everything else from the static container. Keep admin routes private. The client reads HTML cards and JSON from TubeTV revision 1bd5b2639fb6. Changes to its markup can break feeds.

The player uses native HLS on Safari, dynamically loads hls.js on MSE browsers, and tries muxed MP4 for failed on-demand streams when available. It rejects separate audio and video URLs. Open the waveform button during playback for timing, stalls and dropped frames. Limited numeric metrics and fixed labels go to /api/log. Normal requests, including thumbnails, playback and watch progress, still identify videos to your server. Saved videos and resume positions persist in browser storage.

## Tests

Run `npm ci`, `npx playwright install chromium`, `npm run build` and `npm test`. Browser tests use synthetic feeds and simulated media events. Verify native playback on an actual iPhone separately.
