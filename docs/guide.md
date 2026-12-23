# Using iTube

## Offline and startup

Open iTube online once to install the app shell. On later launches, iTube can show up to eight cached cards while reconnecting. It prefers the last saved feed when available. Offline browsing still shows the full saved list. Offline, use the page tabs to browse recent lists. Guest pages stay in the guest profile. Signed-in snapshots use the saved login key. Pages expire after 24 hours. Previously viewed thumbnails may be missing if storage is full or cleared. Playback and new searches need a connection.

On iPhone, install before signing in. [Home Screen apps keep separate site data](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/), so an import sees only guest data in the same installation. [WebKit can evict stored data](https://webkit.org/blog/14403/updates-to-storage-policy/).

## Guest mode

Home opens automatically in guest mode unless you have a saved sign-in. When YouTube returns an empty Home feed, Explore offers topics that start a search. Search, Shorts, comments, playback and sharing work without an account where YouTube permits. The last 100 played videos, searches, preferences, playback positions and saved videos stay in the guest profile on that browser. Other guests in the same installation use this profile too. Use **Settings → Privacy and storage → Clear local data** before handing over a device.

Guest mode stays active until you tap **Sign in**. Signing in opens a separate profile. YouTube still receives public requests and media connections. Guest mode does not hide your IP address.

Tap **Follow** on a video or Short to save its channel locally. Manage these channels in **You → Following on this device**. On the next refresh, guest Home favors followed creators and topics from recent views and saves, and moves watched videos down. When YouTube returns no public videos, iTube tries a public channel from these choices. YouTube sees that channel request. Turn off **Settings → Feed and previews → Personalize guest Home** to disable ranking and channel suggestions.

After signing in, use the import prompt or **Settings → Import guest data**. Merge bookmarks on this device and optionally copy missing playback and layout settings. Existing settings take priority. You can also select individual channels and confirm a subscription on YouTube. Nothing is selected for subscription by default. Guest history, reporting choices and credentials are excluded. Your guest data remains available after sign-out.

## Signed-in use

1. Open the site in Safari, then use Share → Add to Home Screen for standalone mode. Sign in inside the installed app because Safari and standalone storage can be separate.
2. Select **Sign in** → **Sign in to YouTube**. Copy the device code and open Google, approve only the code you requested, then close the Google tab. If Safari blocks clipboard access or a popup, use the manual link. Return to the original iTube window to finish sign-in automatically. If Google says the code was already redeemed, wait for the approval check. If sign-in still doesn’t finish, select **Get a new code** and use only the replacement.
3. Browse Home, Subscriptions, History or You. Find a video with Search, tap a channel, or open a card’s menu to share or save. Save opens a choice of YouTube playlists including Watch later, plus a separate device-only bookmark. Check marks show membership reported by YouTube. Tap a checked list to remove the video. Browse your playlists in You → Playlists.
4. Pull down at the top of a feed to refresh or use the refresh button with a mouse. Mobile Home promotes unseen uploads ahead of repeats from the previous feed and pushes videos with at least 90% watched toward the end. It spaces out repeat creators, groups mixes and live streams, and aims for four Shorts after the first two videos and every four videos thereafter. Availability depends on each page YouTube returns. Community posts can include swipeable images. Turn off Settings → Feed and previews → Mobile Home layout and refresh to compare with the source order. With Mobile Home enabled, when a manual Home refresh repeats the top videos, iTube checks up to two additional pages for new recommendations and puts those first in YouTube’s order. Scroll down to hide the header, topics and phone navigation bar, then scroll up to bring them back. The Shorts filter requests a separate Shorts sequence only if Home has no Shorts. Subscriptions only shows Shorts from that feed. Cards request 720p thumbnails and fall back to smaller images on older uploads.
5. Swipe up for the next Short and down to revisit clips back to the one you opened. Tap to pause. The upper-left arrow returns to the feed from any Short.
6. Swipe down on the video or tap the down arrow to keep watching in the mini-player. Tap the gear for playback speed, sponsor settings and local diagnostics. The player sends watch progress after ten seconds, periodically and on pause. If the signed-in TV lookup lacks tracking URLs, iTube tries a signed-in visionOS metadata lookup. Playback streams remain anonymous. Account actions depend on YouTube accepting the session.

### Open a shared video

Installed browsers with Web Share Target support can offer iTube in the system share menu. Choose **Play** to use the link’s timestamp or queue a regular video from the beginning. iTube accepts YouTube watch, live, Shorts and youtu.be links. The browser sends the shared URL or text as a query to the host before iTube clears the address, so avoid sharing sensitive text.

[Safari lacks this share target](https://bugs.webkit.org/show_bug.cgi?id=194593). On iPhone, paste the link in Search or create an [Apple Shortcut](https://support.apple.com/en-gb/guide/shortcuts/apd163eb9f95/ios).

1. Enable **Show in Share Sheet** and accept URLs.
2. Add **URL Encode** with Shortcut Input.
3. Add a **URL** action. Copy the prefix from **Settings → Open links from iPhone** and append the encoded variable directly after the equals sign.
4. Add **Open URLs**. iOS may open Safari with a separate session. The shortcut uses a fragment so the shared link stays out of the initial HTTP request.

### Channels and live streams

**Featured** can show a trailer and the eight most viewed regular uploads among loaded cards with readable view counts. This shelf needs at least three eligible videos. Open **About this channel** for details or switch between Videos, Live, Shorts and Playlists.

Some live playlists or segments are incompatible with a browser’s media engine or cross-origin policy. After a direct live playback error, **Use YouTube player** loads [YouTube’s privacy-enhanced embed](https://support.google.com/youtube/answer/171780?hl=en). This sends your IP and the site origin to YouTube. The embedded player has its own controls and may show ads. If embedding is disabled, use **Open on YouTube**.

**Go live** seeks to the latest playable point. Drag to rewind when the browser exposes a [seekable window](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/seekable) longer than five seconds. **Live chat** reads up to 100 recent text messages, newest first. It polls while open and visible. Use the YouTube link to participate or if chat is unavailable.

On scheduled uploads, **Add reminder** downloads a calendar event with a ten-minute alert. Import it in your calendar and confirm the alert. The event reserves one hour and does not track schedule changes.

### Library, playback and accounts

- **Settings → Appearance and gestures** lets you follow the system or choose light or dark, use compact cards, swap History and Shorts in navigation, and choose a hold speed or disable the gesture.
- In **Subscriptions → Organize channels**, pick a channel, mark it as a favorite, assign a group or enable alerts. Alerts appear on a subsequent refresh for new uploads near the top of the list. These preferences stay in your local profile. No background push or YouTube notification settings change. **Unread** excludes videos with progress and up to 1,500 recently opened or marked IDs. Use **Mark read** on the filtered selection.

- Subscriptions lists channels from the loaded feed in upload order. Tap an avatar to filter or tap again for all uploads. A live badge appears when a live stream is present.
- **Continue watching** in History and You combines recent local playback and YouTube progress. Live streams, Shorts and videos at least 98% complete are excluded. The player ignores resume points in the first and last ten seconds.
- Use **Play all** or **Shuffle** in a playlist, Watch later, Liked videos or a Mix. iTube builds a queue of distinct playable IDs and follows up to 50 additional pages. If the full list cannot be loaded, the existing queue stays intact. A Mix uses its returned tracks. Shorts in a playlist play in the regular player. Use the queue grip to drag entries or tap the arrows. Repeat cycles through the queue for the current session.
- Open **Show transcript** from the description or playback settings. Search the lines and tap a timestamp to seek. iTube uses [readable text tracks](https://developer.mozilla.org/en-US/docs/Web/API/TextTrack/cues) and requests YouTube’s transcript only when the panel opens. Some streams expose only buffered cues or no transcript. **Caption preferences** remembers visibility, language, size and background. [Cue styling](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/::cue) depends on browser and system player support.
- Double-tap a Short to like it. A second double tap leaves the like in place. Turn on **Auto-advance Shorts** in playback settings for hands-free playback in the foreground. Looping is the default. [WebKit’s playback policies](https://webkit.org/blog/6784/new-video-policies-for-ios/) can still require a tap for sound. The player now covers the viewport independently of the underlying feed’s scroll height.
- Version 1.18 and earlier shared local keys between sign-ins. On upgrading a saved session, use **Settings → Import pre-1.19 local data** only if all of the earlier searches, bookmarks, positions and preferences are yours. Import moves the old keys into the current profile and keeps existing profile values where keys collide. Sign out removes the import option. Device reporting consent and preview history opt-in are excluded from import.
- **Settings → Diagnostics → Account diagnostics → Check account features** inspects History removal actions, the first custom playlist and the notification menu. Opening notifications may reset the unseen count. No playlist edits, history removals or likes are sent by the check. The summary stays in the app. A successful read does not prove that YouTube will authorize edits.

### Library and playback

- Open the Home bell for recent YouTube notifications. Unread entries appear first. Tap **View channel** when a video notification includes a channel link. The badge uses YouTube’s unseen count while the app is open. The inbox depends on support for the current sign-in. There is no push subscription or background notification server.
- Mobile Home looks ahead up to eight rows to separate repeated creators. If an old continuation repeats or runs out, refresh can try the current Home continuation within the two-request limit. Mobile Home remembers up to 300 recent video IDs in memory across refreshes. **Hide for 24 hours** suppresses a recommendation locally and saves the dismissal in encrypted session storage when available. It sends no feedback to YouTube.
- Search the loaded pages of a channel or History, then tap **Load more** to extend the search. Channel videos can be sorted by reported views or viewed in reverse order. History’s **Unfinished** filter uses local positions and YouTube progress. Removal requires confirmation and a YouTube removal action for that item.
- Create a private playlist from **You → Playlists** or **Save**. YouTube’s edit permissions determine whether you can rename, reorder or delete it. Reordering needs entry IDs for both adjacent videos. Deleting a playlist requires confirmation.
- Automatic SponsorBlock skips have a three-second countdown when segments are known in advance. Tap **Keep watching** to cancel, or **Undo** after a skip. Playback settings can exempt the current channel on this device when the video has a channel ID.
- Share from the player to choose the beginning or the current second. Short links use the Shorts page for untimed playback. Timed links use the watch player. When native sharing is unavailable, the link is copied or shown for manual copying.

### Browsing

Paste a YouTube video or Shorts link into Search to open it directly without saving the link as a query. Recent matches can include thumbnails. Channel and playlist results show subscriber or video counts when supplied. Search filters request specific types, upload dates, duration or subtitles from YouTube. Channel and playlist results open in iTube. Home displays topics and offers Not interested and Don’t recommend channel in video options when YouTube supplies those actions. The previous button revisits up to 20 videos from the current playback session. A Short opened from a feed keeps the originating tab highlighted.

### Finding and playing videos

- Search matches recent queries on this device from the first character. Tap × beside a recent query to forget it. Combine a video type, upload date, duration and features. Tap a selected filter to remove it or **All** to reset. Channels and Playlists are separate searches.
- When supplied by YouTube, the channel handle and featured trailer appear above the uploads. Tap a video title to open its description. Chapter cards and timestamps seek in place. Links and @handles open externally.
- Pull up while dragging the timeline to see up to five storyboard frames. Fine seeking uses tenths of a second and bypasses chapter snapping.
- With preparation enabled, iTube can start the anonymous stream lookup before the muted preview begins and ask the browser to preconnect to the selected media host when data settings allow. Shorts can fetch the next page while one clip remains and reuse a pending request across swipes.

### Channels and navigation

On a phone, drag the highlighted pill across the bottom bar and release on a tab to open it. Lift well above the bar to cancel. Tapping still works. Reduce Motion disables the animated tab and screen transitions.

Open a channel to see Featured, Videos, Shorts, Live and Playlists. iTube uses channel tab endpoints when YouTube provides them. Other sections filter the available channel feed and can be empty. Banners, avatars, subscriber counts and descriptions depend on the response.

Swipe right from the left edge to preview the previous screen. Reverse direction before release to cancel. iTube remembers the position of horizontally scrolled shelves when returning to the same layout. The browser may handle edge gestures itself.

When reopening Home, iTube can show up to eight saved videos before the rest of the encrypted feed archive finishes loading. This preview needs a saved session and a recent local snapshot. Guest previews use separate local data. WebKit [may evict stored data](https://webkit.org/blog/14403/updates-to-storage-policy/), in which case Home loads from the network.

### Player controls

Swipe down from a menu header or the top of its list to dismiss it. This also works for comments. Closing a sheet keeps unfinished comments, replies and confirmed ratings in memory for the current session, up to 60 entries. Posting always requires an explicit tap. A confirmed post shows your text locally. If confirmation fails, check YouTube before trying again.

Pinch the mini-player to resize it around your fingers, then release to snap into a corner. Double-tap it to switch sizes. Pull up on the small white handle along the bottom of the mini-player to expand it. Reverse direction before releasing to cancel. Flick the mini-player down or drag it past the bottom edge to close it. Drag it to snap to the nearest corner, or drag past a side edge to tuck it away without stopping playback.

- Drag the timeline to preview a timestamp, chapter and storyboard frame when available. Regular videos snap to a chapter within six screen pixels and three seconds. A small dead zone keeps the selection steady once snapped. Fine mode bypasses snapping. Move your finger up while dragging for ten times finer control. Release to seek.
- Pinch a regular video to zoom up to 8× around your fingers. The picture snaps to fill near the screen ratio. Tap **Fill** on a letterboxed video for a one-tap crop and **Reset** to undo it. Drag to pan, pinch back to 1× or tap **Reset** to restore the original framing. The inline player keeps its zoom, controls and playhead when rotating. Swipe up in phone landscape to see related videos.
- In playback settings, **Sleep timer** pauses after 5–60 minutes or at the end of the current video, before the next queued video. A timed countdown continues across queued videos until the player closes. If iOS suspends the app, the deadline is checked again on return.
- Safari chooses native HLS quality automatically. Settings show the current resolution when reported. For direct files, Auto selects up to 720p when available and Higher quality targets 1080p. A quality change reloads the files at the current position. On this path, adjacent Shorts prepare only their links. Where hls.js exposes levels, select **Data Saver** (up to 480p when available), **Higher quality** (highest available resolution), a specific resolution or **Auto**. iTube remembers this choice for Wi-Fi and cellular separately when the browser reports the connection type. Other connections use the Default profile. Missing resolutions fall back to Auto for that video. [iPhone Safari lacks Network Information support](https://caniuse.com/netinfo) and its native HLS player controls quality.
- Hold a playing Short for 2× speed and release to resume the previous speed. Tap a Short to pause or play. The icon flashes briefly. On browsers supporting CSS dynamic range limits, Shorts use standard range to keep overlay contrast consistent.

### Playback and startup

Rotate a phone while watching a regular video for landscape controls. Tap the title for the description or **More videos** for recommendations. Swipe up to reveal a horizontal row of recommendations over the playing video. Filter by creator, related videos, recommendations, recent uploads or watch history when available. Swipe down or tap × to dismiss. Recently uploaded uses recognizable English or German upload ages of up to a week in the current recommendations. An active queue takes the place of recommendations. Use the inward arrows to return to the inline layout without interrupting playback.

- **Keep playing when locked** is on by default for regular videos. Turn it off in **Settings → Playback and data** or the player gear menu. The choice is saved per profile. On supported browsers, iTube requests a [playback audio session](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type) while the video player is mounted. The video stream still uses data and other apps’ audio may pause. If audible video pauses within 850 ms before or after the app becomes hidden, iTube can try once to continue on the same video. Pausing in iTube, using the system pause command or reaching the sleep timer cancels the retry. A browser pause without a corresponding command can look like a lock. Browsers cannot reliably distinguish locking the phone from switching apps. [iOS restricts video under lock](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/audio/ios/MediaSessionManagerIOS.mm#L89-L91) and may suspend the app or require a gesture. In that case, press Play on the lock screen or reopen iTube.
- Open the gear and tap **Listen in background** when an original or unlabelled direct AAC/MP4 track is available. The player switches to audio at the current position. If the audio stream stalls during startup or seeking, iTube retries with a fresh stream once and returns to video if that fails. Use **Return to video** to switch back. Lock-screen play, pause, seeking and previous/next track depend on Media Session support. If system Play fails or the playback clock stalls for five seconds, iTube tries one fresh stream at the saved position. If the browser denies Play or iOS suspends the app, reopen iTube and tap Play.
- Tap **Picture in Picture** in the video controls or **Start Picture in Picture** in Playback settings where supported. If the system refuses, iTube offers **Listen in background** when a direct audio track is available. [Home Screen web apps may lack PiP](https://bugs.webkit.org/show_bug.cgi?id=303885) even on devices where Safari offers it. Open the site in Safari if needed. The in-app mini-player works independently.
- Choose **Play next** or **Add to queue** from a video menu. Open the queue to move, remove or clear entries. Guest queues and repeat settings persist on this device. Remove finished videos in one tap. Queued videos take precedence over autoplay, which prefers unwatched regular recommendations and skips live streams and scheduled uploads. Shorts stay in their own swipe sequence.
- **Settings → Playback and data → Prepare playback** is on by default and uses extra data. When inline playback is off, iTube can still prepare one likely selection with an anonymous stream lookup. Both modes favor fully visible thumbnails near the center and use scroll direction to break close ties. Automatic regular video lookups skip reported 3G and Data Saver quality. Enabled inline previews can still play. When a Shorts shelf settles near the center, iTube prepares one visible tile if no video preview is active. During Shorts playback it prepares the previous and next clips, including poster images. When data settings allow, each neighbor gets a muted video element. Where available, the decoded frame appears under your finger during a swipe in either direction. On cellular or 3G connections reported by the browser, or with Data Saver quality, preparation is limited to metadata. **Limit preload data** defaults to on in Safari. When a browser exposes battery charge, iTube pauses speculative loading at 20% or less while unplugged. Otherwise, queued and autoplay videos get an anonymous stream lookup in the last 20 seconds of wall time at the current speed after 70% has played. Shorts request a buffer without starting playback, then hand that element to the player when you swipe. [Preload is a browser hint](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preload), so Safari may only retrieve metadata. Preparation stops on pause, buffering or backgrounding. Near the end of a shelf, it can fetch more personalized Shorts using the signed-in session. Preparation does not write watch history. It skips hidden pages, offline mode and browser-reported Save-Data or 2G connections. The separate anonymous playback client is reused for up to 90 seconds to avoid repeated session setup. Up to five stream lookups stay in memory for at most 90 seconds and are discarded on detected network changes.
- Search suggests completions after two characters and a short pause. Partial queries go through the relay to YouTube without OAuth credentials. Submit normally if suggestions are unavailable.
- The service worker caches public startup files. On launch, iTube requests fresh HTML with a cached fallback for slow connections. Updates activate without reloading open players. iTube checks when it opens, resumes or spends five minutes in the foreground. An update can install after 30 seconds of inactivity on Home if the feed and scroll position fit in the encrypted snapshots and both save successfully. Playback, unmuted previews, dialogs, hidden pages and temporary sign-ins defer automatic installation. Muted feed previews may restart. Tap **Reload for iTube** on the feed or dismiss it and use **Settings → Check for updates** later. The version appears in both Settings and Playback diagnostics. Updates preserve local data and sign-in. When upgrading from an older cache-first release, one additional relaunch may be needed. Fresh feeds and playback require a network connection.

## Playback in feeds

**Settings → Feed and previews → Playback in feeds** enables muted previews on Home and search results. The initial setting follows your playback preparation preference (on by default). Previews use mobile data as well as Wi-Fi. Save-Data and 2G signals disable them where the browser provides those signals.

After scrolling stops for 540 ms, one regular video with at least 70% of its thumbnail visible can play. The top of the list favors the first eligible card. Farther down the list, the card closest to the center wins. Shorts and live streams are excluded. Leaving the page, opening a sheet or using the mini-player stops preview playback.

Use the overlay to pause, unmute, seek or switch captions when the stream provides them. Tap the picture or title to open the full player at the preview position. iTube reuses the active video element and its HLS session when available. [Safari may still require a tap for sound](https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari). Preview playback uses the anonymous stream lookup and direct CDN connection. Preview watch history is off by default. Enable it in Settings to add a preview to YouTube history after ten seconds of visible playback, excluding seeks, with progress updates every 30 seconds. Previews never write local resume positions. Signing out clears this preference. If autoplay is blocked or the stream fails, the thumbnail stays tappable.

## Navigation and motion

- With persistent sign-in, iTube restores up to eight recent screens, their scroll offsets and feed filters. It stores up to 120 cards each for up to five recent lists, plus a small Home preview, for up to 24 hours. Visible Home checks for fresh recommendations after 15 minutes. While you scroll or watch a preview, new results wait quietly. Tap Home again or pull to refresh to load them. The queue is saved separately. These snapshots are encrypted locally with the login key and cleared on sign-out. Continuation tokens and playback URLs stay out of the snapshots. A relaunch returns to the feed behind the player. Inline previews can start muted there.
- Swipe right from the left edge to preview the previous screen. Release partway to cancel or swipe through to go back. Native system gestures can take priority. Shorts keep their own Back button and vertical paging. An edge swipe on a regular video minimizes it. Close the mini-player to shrink back into the original card when visible.
- Cards expand into the player, sheets and the player respond to drag speed, and loading lists show placeholders. Reduce Motion disables these animations.
- **Playback settings → Ambient mode** is enabled by default for regular video. A small display-only canvas crossfades between video samples from the bottom third of the picture about twice per second while visible and playing. Adjust **Glow intensity** in Playback settings. The poster supplies a fallback. Sampling stops in the background, under Reduce Motion and in the mini-player. No frames are exported.
- [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) allows data eviction. The [Home Screen app and Safari use separate website storage](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/), so each instance restores its own history.

### Player gestures

- Drag the timeline to preview thumbnails when YouTube provides them. Pull up for the five-frame strip and higher for **Extra fine** seeking in tenths of a second. Release to seek. Rotating cancels an uncommitted seek.
- In Playback settings, set speed from 0.5× to 2× in 0.05× steps. **Remember for this channel** saves the preference locally for up to 200 channel IDs. The switch is available when YouTube supplies a channel ID. Clear local data to remove the preferences.
- Shorts give the next clip priority over the previous one. If the next clip is still loading after a swipe, the player briefly keeps the preview under its controls.
- If the connection drops, the player can use already buffered media. Reconnecting allows a fresh recovery attempt. When a browser does not report network switches, iTube checks whether playback is progressing after a stall. Offline downloads are not supported.

With auto-advance enabled, tap **Auto** on the Short to return to looping. When swiping rapidly through Shorts, iTube prioritizes the direction of travel and delays preparing the opposite neighbor. Safari can still postpone loading.

The player prefers the original audio track for videos and Shorts. Open the gear and select **Audio track** to switch for the current video. The selector appears when the stream exposes multiple tracks. If the original cannot be identified, the stream default stays selected.

To save a channel’s language, choose the track and enable **Remember audio language for this channel**. An unavailable language falls back to the original when identifiable. For captions, expand **Caption preferences** and enable **Remember captions for this channel** before making changes. Enable **Remember quality for this channel** before selecting a resolution on streams with manual quality controls. Safari manages native HLS quality. These optional preferences stay on this device and are separated by profile, with room for 200 channels. Turn off a switch to forget its override.

- Double-tap the left or right side to seek. Additional taps extend the jump. Settings offers 5–60 seconds or Off. Hold the video for temporary 2× playback. Swipe up to request fullscreen.
- Drag the mini-player to move it. Pinch or double-tap to resize it. Drag it to an edge to tuck it away, tap the edge arrow to bring it back, or tap the video to expand.
- Tap the chapter name above the timeline to jump between sections. iTube reads YouTube chapter markers and falls back to timestamps in descriptions. Safari controls native fullscreen, where inline gestures and overlays may be unavailable.

### Comments

Select the preview below the player or the comment icon on a card. You can sort by Top or Newest when provided, expand replies, copy links and tap timestamps during playback. The comment field submits a public top-level comment only when you tap Post. Use the thumbs to rate a comment, or Reply to draft a response and Post public reply to send it. If YouTube does not provide commands for that comment, you can still open the thread on YouTube.

### Community features

[DeArrow](https://dearrow.ajay.app/) titles are enabled by default. Choose Titles, Thumbnails, Both or Off in **Settings → SponsorBlock and DeArrow**. The video menu and description let you compare with the original. When no suitable community choice exists the original remains visible. Replacement images are opt-in because the thumbnail service receives the full video ID and timestamp.

Under [SponsorBlock](https://sponsor.ajay.app/), expand **Categories & highlights** in **Settings → SponsorBlock and DeArrow** or Playback. Custom mode defaults to automatically skipping sponsors, self-promotion, interaction reminders, intros and outros. Configure Auto, Ask or Off separately by category. Ask for all prompts for enabled categories. Undo replays an automatically skipped segment. Colored markers identify segments, and a highlight button jumps to the community-selected moment when available.

Both community APIs receive a four-character SHA-256 prefix of the video ID and the requesting IP. Matching happens locally without sending Google credentials. Disable both to stop these requests.

## Returning to playback

When the app returns to the foreground, iTube checks whether playback advances. A failed or frozen stream gets one fresh lookup. For on-demand video the player tries to restore the position. A paused video stays paused. If the browser requires a gesture, tap Play.

A playback wait of eight seconds, a startup timeout of 30 seconds or a transient media failure can trigger a fresh stream lookup. A rejected media request can trigger up to two retries. The retry budget resets after 20 seconds of progress. When offline, the player waits for reconnection. A network change checks for progress before interrupting an active stream.

Anonymous session setup and player lookups retry once after a connection failure, HTTP 408, a server error or four seconds without response headers. The second attempt waits up to nine seconds. Account writes are never retried by this mechanism. If native on-demand video stalls after starting, iTube keeps the player attached while looking for a replacement. If playback resumes or you pause, the replacement is discarded. If the lookup fails or takes over 4.5 seconds, iTube tries the previous in-memory stream once at the saved position, provided it has no media error and is outside its expiry window. **Retry** after a playback error restores the current video position even if Safari has reset its playback clock.

## Playback diagnostics

The player gear shows time from selection to the first video frame (or the playing event when frame timing is unavailable), stream lookup and video details latency, and buffering count, duration and frequency. The lookup duration includes session setup and may precede selection for prepared streams. Frequency appears after ten seconds of playback.

**Settings → Diagnostics → Playback by release** keeps aggregate measurements for the last five versions on the device, starting with 1.9.0. Close the player to include a session. Version 1.21 adds failed starts, explicit CDN 403 counts and the percentage of automatic retries that reached playback. Browsers can hide HTTP status codes. Version 1.12 adds the average time from selection to the player’s first animation frame, Shorts startup time and recovery counts. These additional measurements stay on device. Average startup is measured from selection. Prepared counts include stream cache hits and player reuse. Image hits count iTube’s own image choices during playback. Dropped frame counts depend on browser support. Clear local data to erase these totals. These additional measurements stay on your device.

**Settings → Privacy and storage → Share playback performance** is off by default and independent of error reports. When enabled before opening a video and still enabled on leaving, the client can send one summary per 30 seconds to `POST /diagnostics`. This includes the app version, preparation flag, timing method, startup and stream lookup times, wait count, total wait time, rounded frequency, player reuse, failure count and image cache hit percentage (when available). Failure counts cover video details, stream resolution, timeouts, HLS and media network failures including failed starts. Summaries also count CDN refusals, retries and successful recoveries. A failed start has no startup time. The image measurement covers iTube’s own avatar and thumbnail caches. Times are rounded to 100 ms. The server logs these as `itube.performance` with the same consent and request limits as error reports. No video or account identifiers are included.

## Optional error reports

**Settings → Privacy and storage → Share error reports** is off by default. This device preference survives reopening and resets on sign-out or clearing local data. Turning it off clears pending reports and stops future delivery. While enabled, iTube keeps the latest unsent report per error code on this device. It retries after temporary errors, on reconnect, on return and at startup. Reports expire after 24 hours and are discarded on the next queue check. A lost acknowledgement can cause duplicate delivery. Expiry times stay local.

After opt-in, the browser sends predefined [error codes](../error-codes.json), app version, standalone mode, online status and page visibility to same-origin `POST /diagnostics`. Media errors can also include playback engine, resume status, paused and seeking flags, media error code and browser readiness and network states. Reports omit raw exceptions, stacks, links, video and account identifiers, credentials and playback positions. Requests omit cookies and referrers. As with other requests, the transport and reverse proxy can still see connection metadata such as IP addresses.

With error sharing enabled, regular videos also report up to 24 [background playback events](../background-steps.json) per transition, including successful transitions. These show the order of pauses, audio session changes and resume attempts. The browser reports the page becoming hidden for both screen lock and app switching. The latest sequence is saved locally until return or player teardown. After an interrupted session, startup may deliver a partial sequence without a final step. The same 24-hour expiry applies.

The server accepts JSON up to 1 KiB with `X-iTube: 1` and explicit consent. It writes accepted reports to standard output as `itube.client_error` or `itube.background` events. Log retention is controlled by the operator. Clients throttle identical error codes for 30 seconds. Each server process accepts up to 60 reports per minute. Reports are unauthenticated, so treat them as untrusted observations.

## Home feed comparison

Home starts with TV. Use Settings → Diagnostics → Compare Home feeds to try mobile and desktop web with the same account. Desktop web is diagnostic only. [YouTube.js documents OAuth support only for TV](https://ytjs.dev/guide/authentication), so either web client may be unavailable. Ordinary refreshes skip this comparison. Mobile web must confirm sign-in, offer pagination, return at least as many regular videos, and improve at least one of Shorts count, topic count or other supported cards without reducing the others. This measures coverage, not recommendation quality. Inconclusive comparisons keep TV. If a later mobile refresh fails, Home falls back to TV. Login and playback stay unchanged.

The decision applies on the next refresh. Counts, overlap and the selected client stay in memory for the active session. No additional feed data is sent to diagnostics.


## Playback recovery

The player opens with the feed image while the stream resolves. Drag the timeline up for fine control and neighboring storyboard frames where available. In fine mode a full-width drag moves at most one minute. While playing in the foreground, iTube also checks for a frozen playback clock without a buffering event. Recovery uses the same retry limit and saved position as a stream error.
