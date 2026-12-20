# iTube browser trial

Experimental iPhone-first client. This branch is independent of TubeTV. Run Node 24, `npm ci`, `npm run build` and `node server.mjs` to serve on localhost:8080. Docker listens on port 8080. Put the entire site behind HTTPS and private authentication. The relay has no built-in user access control. Never log request bodies. YouTube credentials pass through the relay and are retained in browser session storage. Closing a tab may clear them. Forgetting the session does not revoke the Google grant.

YouTube.js runs in the browser. The Node service serves static files and forwards only selected YouTube requests. It has no database, cookie jar, media endpoint or persistent credentials. Native HLS requests go straight to Google. A network change can invalidate a stream. No media fallback is intentional for this trial.

## Device verification

1. Open in Safari. Try the sample without signing in. Check that the direct player advances with sound for 15 seconds. Repeat over cellular.
2. Choose Sign in, then Copy code and open Google. Paste the code and approve in the Google tab. Close the Google tab to return to iTube. If copying is blocked, long-press the code to copy it manually. Check Home against your usual recommendations and check Subscriptions and History. Never share a device code.
3. Pick a previously unwatched recommendation. After 10 seconds of actual playback the trial submits a watch event and progress. Compare the before and after results, then verify the item in the official YouTube app. A successful tracking response alone does not establish synchronization.
4. Repeat from the installed Home Screen app if desired. Safari and standalone sessions may be separate.

Run `npx playwright install chromium` and `npm test` after building for local relay restrictions and synthetic browser tests. Tests do not sign in to a real account. Original TubeTV client and its tests remain on main.
