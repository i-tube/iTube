# Using iTube

## Short audio on iPhone (1.83.2)

When a Short falls back to separate tracks, iTube keeps speech at the selected speed, including during startup and after buffering. If the picture runs more than 350 ms ahead in the foreground, a few frames may repeat to let you hear the missing words. Scrubbing, looping and changing audio tracks still move the sound to the selected position.

## Audio gaps on separate tracks (1.83.1)

When a video uses separate audio and video streams, iTube now corrects small timing differences with gradual speed adjustments. If the picture runs more than 350 ms ahead after both tracks have played together in the foreground, the player can briefly repeat the picture to preserve speech. Repeated stalls have a limited number of repairs. Deliberate seeks still move both tracks.

On iPhone, a fatal decoder error during an on-demand HLS seek can now trigger the existing direct format fallback. Available alternatives depend on the video. If words still disappear, run the picture and sound check below while it happens.

## Check for a frozen picture (1.83)

While a video is playing, open **Playback settings → Playback timeline → Picture and sound check**. Tap **Check playback** and keep the panel open for ten seconds. Repeat after changing quality to compare the latest two completed checks in this player.

- **Video clock** shows how far playback advanced. At 1.5×, ten seconds normally advances the clock by about fifteen seconds. The longest interval between observed advances includes the 250 ms sampling interval.
- Compare **Minimum buffer** and waiting events with the longest gap between [frame callbacks](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback). An advancing clock with few callbacks can indicate a picture problem. Slow frame rates, browser scheduling and obscured video can also cause gaps. Missing browser support is shown separately.
- Dropped frames use the change in browser counters during the check. Separate direct audio tracks also show their clock progress and the largest sampled difference from the video clock. Neither clock proves that sound reached the speakers.
- Pausing, seeking, changing speed, switching apps or a long scheduling delay interrupts the check. Closing the panel cancels it. These checks never restart or seek the stream.
- **Show check report** gives you selectable measurements without video identifiers, absolute playback positions or URLs. The results stay in memory and aren't uploaded, even when diagnostic sharing is enabled. **Clear checks** clears both results.

## Read a saved transcript offline (1.82)

Open **Offline library** on the disconnected launch screen or in **Settings → Privacy and storage**. Save the transcript while online first.

- Search titles, channels, descriptions, chapter names and transcript lines. Search ignores accents and case. A matching transcript opens at the first matching line. Use the match buttons to browse or clear the search inside the reader.
- Filter by transcripts, bookmarks or thumbnails. In a saved collection, **Missing offline copy** shows videos you still need to save before disconnecting.
- Choose title order or **Largest first**. Sizes are approximate thousands of stored characters. **Remove thumbnail only** keeps the saved text and bookmark.
- Read twelve lines at a time or jump to the first line at or after a chapter start. **Bookmark page** remembers the first visible page line for this video. Reopening the copy without a search resumes there. **Clear bookmark** removes the marker.

Bookmarks stay with the local copy in the current profile. Removing a copy removes its bookmark. Keep the installed app and Safari tab separate when testing because they have separate storage. Browser storage can be evicted. Video and audio need a connection.

## Find a spoken phrase (1.81)

Open **Show transcript** in playback settings or the video details. Type into **Search transcript**. Search ignores case, accents and punctuation between words. It can join up to three neighbouring lines when the gaps are at most three seconds. Turn on **All words in any order** to match whole words in a different sequence.

- Browse with **Previous match** and **Next match** without seeking. **Surrounding lines** shows the line before and after the match.
- Tap a result to seek, or use **Start 3s earlier** to hear the lead-in. **Back to playback position** returns to the point before the first search jump while this transcript stays open.
- **Save match** opens the private moment editor with the matched lines at their first timestamp. **Loop match** repeats the full span.

Search uses the currently displayed transcript, including an available translation. Results depend on readable captions and their timing. Searches stay in this view and do not require indexing or additional caption downloads.

## Stop at a good point (1.80)

Open **Playback settings → More timer options → Time budget** on a regular video once its length is known.

- Enter 1–720 minutes. **Set video stop** converts the time available into a position at the current speed, capped at the end of the video. **Last chapter that fits** chooses the latest chapter ending inside the budget, including the rest of the current chapter.
- For a particular chapter, open **Chapter**, search by title and select an ending. The estimate includes playback from your current position.
- Adjust an active position by ten seconds or jump to the earlier or later chapter ending. This changes where playback will pause without seeking.
- Changing speed updates the estimated time left. The chosen stop stays fixed. Pauses, buffering and skips change the finish time. Seeking across the stop also pauses playback. Use **Duration** for a wall-clock deadline.

iTube rechecks the boundary on seek completion, visibility changes and page restoration. iOS can suspend the app, so an exact background pause cannot be guaranteed.

## Organize a saved Shorts list (1.79)

Open **You → Shorts library → Shorts lists**, choose a list and tap **Organize clips**.

- Search by title or channel. Tap clips individually or use **Select matches**. Changing the search clears the selection so hidden clips cannot be edited by accident.
- **Play selection** plays just the chosen clips in list order. **Move to start** and **Move to end** preserve that order while repositioning the group in the full list.
- Choose a **Destination list** to see how many clips it already contains. **Copy missing** appends only new clips. **Move selected** also removes all selected clips from the source, including ones already present at the destination.
- **Remove selected** affects only the open list. Leave at least one clip when removing or moving. Use **Undo list change** to reverse the last edit across both lists while the library stays open.

Edits stay in the current profile on this installation. They don't change YouTube playlists. Back up lists before clearing app data.

## Transfer individual lists (1.78)

1. Open **Settings → Privacy and storage → Local backup → Choose file contents**. Choose **Lists only** to include saved queues, Mixes and Shorts lists without other profile data. Uncheck any lists you want to keep private.
2. Export or share the file as described [below](#move-saved-lists-between-devices-169). Use iTube 1.78 or later on the receiving device for Shorts lists.
3. Open the backup in the destination profile and expand **Preview saved lists**. Check the titles in playback order. Matching IDs count as duplicates. Queues and Shorts lists also match by name.
4. Choose **Add missing lists and reload** to keep existing lists and skip duplicates. With individual rows unchecked, this is the only restore option. To replace a whole group, select all its rows first. Replacing with an empty group clears it. If the destination changed during preview, reopen the file before replacing.

## Make a Shorts list (1.77)

Open **You → Shorts library** and tap **Select** in history or favorites. Pick clips in playback order. **Select all** uses the current display order. Tap **Play selection** for a single session, or expand **Shorts lists**, enter a unique name and tap **Create list**.

- Pick more clips and choose an existing list. **Append missing** keeps the original order and adds each new clip once. Changing the gallery search or filter clears the current selection.
- Find a list by name, video title or channel. Select it to move clips, remove them or change the list name. Keep at least one clip or delete the list. **Undo list change** reverses the latest edit while the library stays open.
- **Play list** starts at the beginning. Tap a row to start there, or shuffle for one session. Swiping stops at the last clip.
- Lists store video references in this profile on this device. Clearing Shorts history or removing favorites leaves lists intact. Version 1.78 adds local file backups. Lists stay outside remote sync. Clearing app data or losing browser storage removes them. Playback needs a connection.

## Control the mini-player without dragging (1.76)

Minimize a video and tap **… → Position and size**. Pick a corner or choose Small, Medium or Large. Sizes adapt to available space. On narrow screens the largest size may span both corners. **Reset layout** restores the small bottom-right player. These choices affect the current in-app player only.

**Tuck left** and **Tuck right** leave a tab at the screen edge. Tap the tab or activate **Show player** with a keyboard to return to the mini-player. A quick drag now uses the release position, and resizing clears interrupted touches.

For videos with chapters, use **Previous chapter**, **Restart chapter** or **Next chapter** in the control sheet. Estimated time left in the chapter follows playback speed. **Undo seek** returns to the position before the last jump or scrub while the sheet stays open. Live playback skips these controls.

## Inspect an interruption (1.75)

Open **Playback settings → Playback timeline → Interruptions**. The player remembers six recent incidents in memory. Choose one by elapsed time, or tap **Mark now** to capture the current state after a glitch. A manual snapshot records what is observable at that moment.

- Each entry shows buffer depth, [media readiness](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/readyState), foreground or background state and the preceding events. A waiting event alone cannot establish the cause of a stall.
- Related signals share an entry. The player counts recovery attempts and shows up to six subsequent events. A new issue after 30 seconds can supersede an unresolved one.
- **Clock advanced** measures time until observed progress. A playing event alone does not count. A pause, seek or move to the background ends observation separately. Progress cannot confirm audible sound or visible frames.
- **Freeze readings** holds a snapshot for inspection. **Copy interruption** copies the selected record, including up to five preceding samples. If clipboard access fails, select the report manually. The existing playback report keeps its original format.
- **Clear interruptions** clears these entries while leaving the rolling timeline intact. Nothing from this journal is uploaded or saved across player sessions.

## Find and queue a passage (1.74)

Open **You → Transcripts → Search and playback options**. Searches use only transcripts you indexed in this profile. Choose a channel by display name or one video. Selecting either resets the other. **Whole words** excludes partial words. **Most matches** puts videos with the most matching caption lines first.

Enter a time range in m:ss or h:mm:ss. Matches include the start and exclude the end, based on the first caption of each phrase. Leave either boundary blank to search without that limit.

Choose how many lines to show on each side under **…**. Set a lead-in of up to 15 seconds to hear what came before a passage. Tap a line to play, or use **Queue passage** to append a regular video with a fixed start. An existing queue entry keeps its position and start. Playback never starts before 0:00. Saved moments and copied links still point to the exact passage.

## Edit a saved queue (1.73)

Open **Queue → Saved queues**, expand a list and choose **Edit saved queue**. The player and waiting queue stay unchanged.

- Move videos up or down and remove individual entries. Keep at least one video. **Add waiting videos** adds missing entries at the end in waiting order, preserving existing starts.
- Use **Queue start times** inside the editor to set a timestamp or return to automatic resume. **Pin resume times** freezes eligible automatic starts at the current estimate, including 0:00. It skips unknown durations, Shorts and live videos and keeps existing fixed starts.
- Undo or redo up to 20 changes. **Cancel** discards the draft. Closing the queue also discards unsaved edits.
- **Save edits** updates the original. To keep both versions, enter a unique name and choose **Save as copy**. If another tab changes saved queues, iTube reloads them and discards the conflicting draft.

Keep edits in the same profile and installed app. [Home Screen web apps have separate storage](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/). Use a backup to transfer saved queues.

## Plan a Mix (1.72)

Open a Mix and expand **Plan a Mix**. Pick individual tracks or use **Add matches** to collect results across searches. Each track appears once. Change the order with the arrows, remove a track or clear your picks. **Undo edit** reverses the last selection change.

Choose a time budget and tap **Fill remaining time**. iTube keeps your picks, then walks the loaded matches in order, skipping tracks that are too long or have unknown durations. The estimate uses saved progress and playback speed. An untimed pick blocks automatic fill until you remove it. Manual picks can exceed the budget.

**Play selection** starts the first track and queues the rest. **Queue next** and **Append** place the selection before or after other waiting videos. **Save videos** keeps the individual videos in your local library. The plan itself lasts until you leave the Mix. Planning makes no changes to the YouTube Mix.

## Compare Home recommendations (1.71)

After a Home refresh changes the feed, open **Recent feeds**. Pick Videos, Shorts or Live and compare against an earlier feed or all three previous feeds. Gone, Added and In both count distinct items before extra filters. A Live result records what was streaming when you loaded the feed. A broadcast may have ended since then.

Under **More filters**, choose a channel, narrow videos by length, hide items already saved in this profile or show items that appeared in just one snapshot. That last option excludes every repeated item, including all results in In both. Unknown runtimes have their own option.

Tap a Short to swipe forward through the filtered results in order. The sequence stops at the last match. Select items to save them, or queue regular videos. Restore brings back the whole selected feed. Comparisons use this Home visit only and disappear when you leave Home.

## Check a resume after screen lock (1.70)

Open **Playback settings → Playback timeline** after an interruption. **System Play** and **System Pause** identify commands from Media Session, including the lock screen. **In-app Play** and **In-app Pause** identify the player controls. **Playback confirmed** means the player clock advanced across two checks. **Recovery confirmed** means playback progressed after a repair. Neither verifies what came out of the speaker.

**Issues only** includes missed controls, rejected playback, audio drift and interrupted audio. Freeze readings before copying the timeline to keep the events leading up to a failure. The timeline is local and contains no video ID. Error reporting remains optional.

[WebKit can delay background timers](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/). On return, iTube checks overdue system playback requests once. Seeking during a resume restarts monitoring from the completed seek. If you choose **Reload stream** while paused, the player stays paused. **Retry** after an error still requests playback. If [Safari requires a gesture](https://webkit.org/blog/6784/new-video-policies-for-ios/), tap Play in the app.

## Move saved lists between devices (1.69)

Open **Settings → Privacy and storage → Local backup**. A file can help if [WebKit removes stored data](https://webkit.org/blog/14403/updates-to-storage-policy/). Keep a copy outside the app.

- Under **Choose file contents**, select saved queues, saved Mixes or other profile data. These choices apply to plain and encrypted local exports. For a lists-only file, uncheck **Other profile data**. Queues include fixed starts. Mixes contain shortcuts and YouTube may change the track list.
- **Export backup** downloads plain JSON. **Share unencrypted backup** opens the share sheet on supported devices. Anyone with the file can read the included data. If [file sharing](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) is unavailable, download instead. Use encrypted export for private files.
- In the destination profile on iTube 1.69 or later, choose **Restore backup** or open the encrypted file. Select groups and expand **Preview saved lists** to check names and queue sizes. Nothing is written before confirmation.
- **Add missing lists and reload** keeps existing queues and Mixes. It skips duplicate IDs and queue names, ignoring case and surrounding spaces. It never imports other profile data. **Replace and reload** overwrites selected groups present in the file, including empty lists. Export current data first.
- The 5 MB limit still applies. These controls do not enable sync or add lists to WebDAV.

## Saved queues (1.68)

Open **Queue → Saved queues**. If the waiting queue is empty, the Queue button is still available under **You**.

1. Name the waiting list and tap **Save queue**. The snapshot keeps the order and fixed starts, including 0:00. It excludes the playing video. Later edits to the live queue leave the snapshot intact.
2. Find a queue by name, video title or channel. Expand it to check the order, fixed starts and estimated remaining time. A plus sign means some durations are unknown. Automatic starts follow current progress.
3. **Restore queue** replaces waiting videos after confirmation if the queue has entries. **Restore from here** loads only the chosen video and those after it. **Append missing** keeps existing positions and appends new entries in saved order. All three skip the current video and leave playback alone.
4. **Undo queue change** restores the previous waiting list until you close the sheet or edit the queue again.
5. Rename a saved queue or delete it. **Undo queue deletion** remains available until the next saved-list change or closing the sheet.

Saved queues belong to this profile on this device. They contain references to videos and do not provide offline playback. Clearing local data or [browser storage eviction](https://webkit.org/blog/14403/updates-to-storage-policy/) can remove them. They are separate from YouTube playlists, whose [start and end fields are ignored](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems).

## Organize a Mix (1.67)

- Tap the clipboard beside Search and paste a YouTube Mix link. Choose **Open Mix** to browse the list. When the link includes a video, **Play now** opens just that video with its timestamp.
- The copy icon shares a clean YouTube link with the Mix ID and starting video when available. It leaves out timestamps, filters and tracking parameters. If [WebKit blocks the clipboard write](https://webkit.org/blog/10855/async-clipboard-api/), select and copy the displayed link.
- Bookmark a Mix to find it under **You → Saved Mixes**. The bookmark stores a shortcut in this profile on this device. YouTube chooses the available tracks, so another person may get a different list. Tap × beside the shortcut to remove it.
- Tap the list icon to switch between compact tracks and video cards. iTube remembers this choice for the profile.
- Search the loaded tracks by title or channel. Combine search with **Unwatched** to hide tracks with known progress. Clear both filters to see the full list.
- **Play all**, **Shuffle** and tapping a track use the visible results. **Next** moves them ahead of the waiting queue. **Append** moves them to the end. Both preserve the current video and unrelated queue entries, and move matching entries without duplicating them.

## Play a Mix (1.66)

Open a Mix on Home or in Search. A song can also appear as a regular video below the Mix shelf. Tap a track in the Mix to start there and queue the remaining tracks in order. **Play all** starts at the beginning. **Shuffle** uses the loaded tracks in random order. If you have a queue, iTube asks before replacing it.

YouTube generates each Mix and can change it on refresh. iTube shows the available tracks returned for that request, skipping repeats and unavailable entries. If the list fails, tap **Try again** or **Play starting video** when a starting video is available. The latter opens that video alone.

## Organize pasted links (1.65)

Tap the clipboard beside Search. Paste a message containing one or more YouTube links, including short links without `https://`. Open **Organize and share** for batch actions.

- **Paste more links** opens a field. Touch and hold to paste another message without losing the current order, selections or applied times. Each paste scans up to 4,096 characters. The draft stays in the open sheet.
- Repeated videos appear once. Pick a timestamp or range below the preview to use a different occurrence. **Resume** uses the normal resume point. **0:00** starts at the beginning. Apply manual timing edits before sharing or queueing.
- Use the arrows to reorder videos. Select all, deselect all, or choose **Exclude Shorts** in a mixed list. **Queue next** puts the selection before waiting videos. The normal queue button puts it at the end. Both move existing matches and leave unrelated entries in order.
- **Copy clean YouTube links** copies the selected videos in order, one per line, retaining applied times and omitting message text and tracking parameters. Playlists stay separate. If [WebKit declines clipboard access](https://webkit.org/blog/10855/async-clipboard-api/), select and copy the displayed links manually.

## Search preferences (1.64)

Open **Search → Search preferences** before typing.

- **Pause local search history** keeps new queries, thumbnails and discoveries out of this profile’s recent searches. Paused searches are excluded from iTube’s saved navigation and results on relaunch. You can still go Back in the current window.
- **While typing** defaults to local and YouTube suggestions. Choose **On this device only** to match recent terms, pinned searches and discovered titles locally, or **Off** to hide both sources. Matches ignore accents and word order. Escape clears a draft.
- **Manage recent searches** lets you delete several terms together. Removing a term clears related previews and results. Old discoveries without a known source are cleared on deletion. Explicitly saved searches remain available.
- Paste a YouTube link with or without the protocol. Supported links such as `youtu.be/abcdefghijk?t=42` use the link preview. Messages containing links go to review.

Submitting a text search still sends it to YouTube. These preferences do not change YouTube account history, saved searches, watch history or browser history. The [Home Screen app has separate local storage](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) from Safari. Set your preferences in the installation you use.

## Find different recommendations (1.63)

After Home changes, swipe along the filter row to **New to feed**. This shows regular videos absent from up to three earlier feeds during this Home visit. An older upload can be new to the feed. A video that disappears for one refresh and comes back is still a repeat. Refresh again to keep looking or tap **All** to return. YouTube can return only repeats.

Open **Recent feeds → All earlier feeds** to compare the current feed with the combined earlier selection. **Earlier only** recovers missing recommendations once each. **Repeated** shows current videos that appeared before. Each row counts feeds containing the video, including the current feed. Select an individual feed to restore it.

- Choose **Most appearances** for frequent suggestions or **Unwatched only** to hide videos with progress. Group counts are before filtering.
- Search across title and channel in any word order. **Select displayed** checks the current batch for saving or queueing. Use **Load more** to include more rows.
- The comparison uses in-memory snapshots. Clearing them or leaving Home ends the comparison. The separate short-term refresh history still helps rank repeats. No additional polling or YouTube permissions are needed.

## Playback interruptions (1.62)

Open **Playback settings → Playback timeline** after a stutter. **Freeze readings** holds the latest 30 samples and 24 events for inspection while playback continues. **Resume updates** returns to the live window. **Issues only** filters the list on screen. Copying still includes surrounding events from the displayed window.

- The low-buffer count shows how many samples had less than a second ready. Samples include transitions, so a low reading alone does not establish a network problem.
- Orange bars mark intervals with dropped frames. The percentage uses reported drops divided by total frames across recent samples with counters. [Browser counters](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/getVideoPlaybackQuality) can be unavailable. A missing measurement is shown separately from zero drops.
- A stopped clock during active playback appears in the event list. The foreground watchdog starts a fresh observation after returning to the app. [WebKit can suspend background pages](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/).
- For a small gap in a recorded native HLS video, the player checks once more if the next segment was missing at the first check. Pausing, seeking or leaving the app cancels the check. The existing recovery timeout still applies.

Readings stay with the open player. Copying the report includes numeric frame counts when available. It does not send the timeline to a server. Measurements come from the media element. [YouTube's iframe playback events](https://developers.google.com/youtube/iframe_api_reference#Events) apply to embedded players.

## Plan a break (1.61)

On **Home** or **Subscriptions**, swipe along the filter row and tap **Plan a break**. The planner works with the loaded videos in the current selection. Open it again after loading more. Shorts, live or scheduled items and videos without a usable duration are excluded.

- Choose 10, 20, 30 or 60 minutes or type 1–180 in the last field. The plan maximizes viewing time within that limit. It counts full lengths at 1×. Resume points, playback speed, skipped segments and buffering can change the finish time. This is not a sleep timer.
- Search titles and channels together. Turn off **Unwatched only** to include videos with progress. **One per channel** limits repeats.
- Use **Must include** to build around one video. If your filters or budget exclude it, clear that choice or adjust the limits.
- Tap × to skip a pick and refill the gap. **Undo last skip** restores eligibility. The up arrow moves a pick to the front.
- **Play this plan** starts the first video and queues the rest. If a queue already exists, you can decline replacement and keep editing. Closing the sheet discards the draft.

The planner runs locally. It uses no extra YouTube API calls and saves no planning history.

## Feed views and upload age (1.60)

The outlined play symbol marks the view count. Feed cards shorten upload ages, for example “vor 13 Std.” or “13h ago”. On narrow screens the age can move to a separate line. Screen readers retain the full view label.

## Find and pin settings (1.60)

Tap **Settings → Search settings** to browse the available shortcuts. The index covers 35 common destinations across the seven sections. You see the entries that apply to your current profile.

- Search in English or German. Try “background audio”, “same videos” or “Sperrbildschirm”. You can enter words in any order and omit accents.
- Swipe the section row sideways to narrow results. **Show all settings** clears an empty search and its section filter.
- Tap a result to open the page and highlight the target. Nested controls expand automatically. Opening a result never changes its value.
- Use the keyboard’s Go or Enter key when only one result remains. Back returns to the results with your query and section intact.
- Tap the pin beside a result to put it on the main Settings screen. You can pin up to six destinations per profile.
- Use the up arrow to move a shortcut to the top, or unpin it. **Undo shortcut change** restores the last arrangement while Settings is open.
- Open search with an empty query to revisit up to four recently opened shortcuts. **Clear** removes this list. Closing Settings discards the list and the search text.

Search runs locally. Only the pinned destination IDs are saved. Pins stay on this installation, outside backups and sync. Guest and signed-in pins are separate. [WebKit keeps Home Screen app data separate from Safari](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/), so pin your shortcuts inside the app you use.

## Feed previews (1.59)

Open **Settings → Feed and previews**. Turn on **Playback in feeds**, then expand **Customize previews**.

- Choose Home, search results and, when signed in, Subscriptions independently. Subscriptions start with previews off.
- Choose how long a card must stay still before playback starts. Options range from 300 ms to two seconds. The default is 540 ms.
- Pause after 5, 10, 20, 30 or 60 seconds of playback. Seeking does not consume the limit. Resume to continue that preview without a limit. The limit resets on a new preview and does not cap network downloads.
- Choose whether captions start on. The CC control still changes the current preview.
- Pick a preferred caption language. **Auto** follows your device language. If unavailable, iTube tries the device language and then the first available track. Only tracks provided by the stream are used. [YouTube caption downloads require editing permission](https://developers.google.com/youtube/v3/docs/captions/download).
- If [WebKit blocks autoplay](https://webkit.org/blog/6784/new-video-policies-for-ios/), tap **Play preview** to retry muted, or tap the thumbnail to open the full player.
- Repeated buffering notices no longer postpone the ten-second fallback to the thumbnail. Playback progress cancels a stale timeout.

Preview options belong to the current profile. Preview history stays independently opt-in. The installed iPhone app and Safari can have [separate settings](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/).

## Explore comment timestamps (1.58)

Open **Comments → Find comments → Timestamps**. Swipe the control row sideways for more options. Search by author or text to narrow the results.

- Times are grouped by second. Expand **Comments at this time** to read all matching comments. Repeating a time in one comment counts once.
- Choose **Most mentioned** to see which moments occur in the most matching comments. Ties keep chronological order.
- Choose **Nearest first** to explore around the position where you opened Timestamps. Tap **Update position** to recenter. Results stay still as playback continues.
- Pick a chapter when markers are available. A timestamp at the boundary belongs to the new chapter.
- **Hide later timestamps** removes whole comments that include a later valid timestamp, including those that also mention an earlier moment. It cannot detect spoilers in ordinary text.
- Choose a 5, 10 or 15 second lead-in to hear context before each moment. **Exact time** is the default.
- After jumping in the player, tap **Return to position** to go back to your position before the first jump. Seeking leaves a paused video paused. The return point lasts while this timestamp view stays open.

From a feed, tapping a time opens the player. Position controls require an open player. Inline jumps require a known finite duration. Links and times at or beyond a known duration are excluded. Results appear in batches of 30.

Search and grouping run on this device. Counts cover only loaded comments and replies. [YouTube can provide an incomplete thread](https://developers.google.com/youtube/v3/docs/commentThreads), so expand replies before searching to include them. No additional account permission is required.

## Playback recovery (1.57)

If a video freezes after you pause and play, leave the player open for a few seconds. A native HLS resume now checks for a stuck clock after four seconds. Repeated stall notifications at the same position keep the earliest check. A new pause or seek cancels that check. Existing recovery limits still apply.

For regular recorded videos using native HLS, iTube can step across a tiny gap after 900 ms of waiting at a buffered edge. The next buffered range must start within 300 ms and contain at least one second of media. Playback moves 20 ms into that range. This can skip a fraction of a second. Larger gaps use the normal recovery path. A delayed progress event can also dismiss the spinner even if the browser never sends another playing event.

Open **Playback settings → Playback diagnostics → Playback timeline** before closing the player.

- The bars show up to 30 recent buffer samples, oldest first. Height tops out at 30 seconds. Samples are event-based and include periodic updates during foreground playback.
- The list shows up to 24 events, newest first. Times are seconds since opening the player. A stall marks a browser notification and can occur during healthy playback. **Clock stopped** means a recovery check found no progress.
- Tap **Copy playback report** to copy the version, events, elapsed seconds, buffer readings and numeric media readiness. If [WebKit declines clipboard access](https://webkit.org/blog/10855/async-clipboard-api/), select and copy the text instead. This timeline stays in memory and is never uploaded. Sharing it manually is optional.

[WebKit may suspend background work](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/). Timing is approximate and these foreground checks do not guarantee uninterrupted lock-screen playback. Buffer readings use [the media element’s ranges](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/buffered), which can change during playback.

## Watch suggestions (1.56)

Below a video or in landscape **More videos**, tap the sliders beside **All**. Swipe the row sideways to reach all controls. Tap the sliders again to see categories while keeping the filters. The count shows how many videos match.

- Search by title and channel in either orientation. Words can be out of order and accents are optional.
- **Remaining watch time** uses the queue’s estimates, including saved progress and preferred speeds. Select a limit of 10, 20, 45 or 60 minutes. Unknown lengths are excluded under a limit.
- **Viewing progress** distinguishes unwatched, in progress and almost finished (95% or more). Missing progress counts as unwatched.
- Turn on **Saved only** to intersect suggestions with this profile’s saved videos.
- Choose **Quickest first** or **Longest first** to sort by estimated viewing time. Unknowns come last.
- **Mix channels** takes one suggestion from each creator in turn, preserving the original order within each channel.
- **Queue matches** appends matching recorded videos in display order. It skips existing queue entries, Shorts, live and upcoming videos. The count includes eligible videos already queued. Current playback continues.

**Reset filters** restores the category’s original order. These choices last for the current video and survive rotation. They do not change autoplay ranking. Filters run locally on loaded results. [YouTube retired related-video search](https://developers.google.com/youtube/data/revision_history), so results depend on the suggestions available to the player. No extra storage or permission is needed for filters.

## What's new in 1.55

**Lost your place?** Open **Playback settings → Resume options** on a recorded video. Compare the saved position on this device with any history estimate already available from the video. The estimate comes from percentage watched and can be approximate or stale. [YouTube's public API does not expose watch history](https://developers.google.com/youtube/data/revision_history). iTube makes no extra history request for this feature.

- After a jump of at least 30 seconds, look for **Earlier position**. iTube keeps up to five distinct points per video in this profile. Near-duplicate positions and points within ten seconds of either end are omitted. Chapter names appear when available. Choose a rewind of 5, 10, 30 or 60 seconds to replay the lead-in. Selecting a time exits a replay loop or chapter sequence and keeps paused playback paused.
- From **Continue watching → View all**, expand **Resume options** for a video with a known duration. Tap a point to play, or choose **Queue** beside it to set a fixed start without interrupting playback. An existing queue entry keeps its place and uses the new start.
- **Clear earlier positions** preserves the current resume time. **Undo clear** is available while the panel stays mounted. The earlier points share the local position's retention and removal rules. They are separate from named chapter sequences. Shorts, live streams and audio-only podcast progress use their existing behavior.

A completed seek can now save locally while paused. An interrupted seek leaves the last confirmed point available for Retry. [WebKit storage can be evicted](https://webkit.org/blog/14403/updates-to-storage-policy/) and iOS can suspend the app before a seek finishes.

## 1.54

**Save a chapter sequence.** In **Chapters → Chapter sequence**, pick chapters, set their order, passes and finish behavior, then enter a name and tap **Save sequence**. Save up to 100 sequences per profile, with up to 200 chapters each. Reusing a name on the same video offers **Replace saved sequence**.

**Pick up where you stopped.** During a sequence, reopen Chapters, name your checkpoint and tap **Save checkpoint**. This captures your position, chapter and pass when you tap. Checkpoints are manual. In **You → Saved sequences**, search by name, video, channel or chapter. Expand a result to inspect the order, rename it, remove it or open the video at the stored time. Undo the last removal before leaving the library.

**Resume or revise.** Opening the video plays normally. Choose **Chapters → Chapter sequence → Resume sequence** to reapply the sequence. **Edit sequence** loads the order and playback settings for changes or a fresh start. If markers have moved, review the title matches and check any missing chapters before saving again. If the video no longer has enough chapters, the saved outline remains available in the library.

Guest and signed-in libraries are separate. Export a backup from **Settings → Privacy and storage** to keep a copy. [WebKit can evict local data](https://webkit.org/blog/14403/updates-to-storage-policy/). These sequences stay local to iTube because [YouTube ignores playlist start and end times](https://developers.google.com/youtube/data/reference/rest/v3/playlistItems).

## 1.53

On a recorded video with at least two chapters and a known duration, open **Chapters → Chapter sequence**.

- Pick chapters in playback order or filter by title and tap **Add matches**. Changing the search keeps your selections. Adding the same chapter twice has no effect. Adjust the order with the arrows or remove individual entries.
- Choose one, two, three or five passes. The estimate uses the current playback speed and excludes buffering and future speed changes or skips. **Pause after sequence** is on by default. Turn it off to continue normally after the last selection.
- Tap **Play sequence** to replace the current replay loop. Adjacent chapters play through. Other transitions seek on the same player. Reopen Chapters to check time remaining, step through your picks, restart the current chapter or stop the sequence without seeking. An ordinary chapter jump exits the sequence.
- Active sequences last for this player. Closing the drawer discards unsaved edits. The sleep timer still takes priority. If Safari declines playback, tap play to resume.

iTube uses the markers and timestamped descriptions already loaded for this video. The [YouTube video resource](https://developers.google.com/youtube/data/reference/rest/v3/videos) has no separate chapter field. Progress events vary in frequency and [WebKit can suspend background work](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/). Chapter changes can run late, especially on the lock screen.

## 1.52

On **Home → All**, pull down to refresh. With **Mobile Home layout** enabled, iTube now checks short batches and recommendations prepared in the background when you request them. Muted creators and blocked titles don't count toward the goal of four fresh uploads. When every extra page repeats videos, another pull can continue from the next available page. The existing limit of two extra requests (four with **Look deeper on refresh**) still applies. YouTube can run out of recommendations.

After Home changes, swipe along the filter row to **Recent feeds**. Pick one of up to three earlier feeds, most recent first. **Gone**, **Added** and **In both** compare regular videos by ID, excluding Shorts, live and scheduled streams. Search by title or channel, tap to play, or check several videos to save or append them to the queue. Switching comparisons or editing the search clears the selection.

**Restore feed** brings back the loaded page including shelves. You can switch back the same way. Current visibility rules still apply. Earlier feeds stay in memory for this Home visit. Use **Clear recent feeds** to drop them sooner. Restoring a feed makes it the current Home page and uses the usual Home cache. The comparison doesn’t send feed history anywhere.

## 1.51
When a Home pull returns mostly familiar videos, Mobile Home now looks for four distinct unseen videos below 90% watched, even when one or two of the top results changed. It checks up to two extra pages, or four with **Look deeper on refresh**. YouTube may supply fewer.

Shorts shelves now prepare channel portraits before you tap, even when the tile shows only a title and thumbnail. The player also picks up an unfinished portrait request without waiting for the full video details. Data-saving and low-power limits still apply.

When you resume a paused native HLS video after returning to iTube, a stuck clock with only the current frame available now triggers a stream refresh check after 1.8 seconds. Playback progress or a new pause cancels early recovery. This shortens detection time while leaving network and decoder startup time dependent on the device and connection.


Open **Home → Live → Starting soon** to see scheduled videos grouped by day in the displayed time zone. Search the loaded schedule by title or channel. Filter by **My channels**, **Next 24 hours** or **Selected**. Results depend on the videos YouTube provided to the feed.

- Tap a countdown for a single one-hour calendar event with a ten-minute alert.
- For custom reminders, check individual streams or tap **Select matches**. Changing filters keeps your selections. Use **Selected** to review them before exporting.
- Choose an alert at the start, 5–60 minutes before, or none. Reserve 15 minutes to three hours per event. The guide flags overlapping reservations and alert times already in the past.
- **Download calendar** saves the selection as one calendar file. **Share calendar file** opens the system share sheet where file sharing is supported. Import the file into a calendar and verify the alerts.

The selection lasts while the guide is open. Returning to the app removes past starts from the agenda. Refresh the feed for schedule changes. The calendar file is a snapshot and contains titles, channels and links to this iTube site. Your calendar handles reminders, including when iTube is closed.

## Queue transfers (1.50)

Open **Queue → Transfer between devices**. Choose **Send waiting videos only** to keep the current video out of the link. Enable **Omit start times** before generating a link to leave playback positions out too. The receiver then uses their own resume settings. **Share transfer link** opens the system share sheet on supported browsers. Copy, manual selection and QR remain available.

On the receiving device, review the list before playing.

- Search by video ID or locally known title and channel. **Load more** reveals another 15 entries. Select or exclude matches across all pages. Clearing the search preserves your choices.
- The first occurrence of each video ID wins. **Move to front** picks the first video. Choose a different local checkpoint for any entry that has one.
- **Insert next** puts the new selections ahead of waiting videos. **Append to queue** puts them at the end. Both skip the playing video and entries already waiting, keeping existing start times intact.
- **Play and replace queue** starts the first selected video and replaces the waiting list with the rest. Close the sheet to cancel.

The link contains video IDs even when times are omitted. Treat it as private. It works only on the same iTube site.

## Queue start times (1.49)

Open **Queue → Queue start times** and pick a waiting video. The editor skips Shorts, live streams and upcoming videos.

- Enter **m:ss** or **h:mm:ss**, adjust by ten seconds, or choose **Beginning** to force playback from zero. When available, pick the local checkpoint, the video’s reported progress or a saved Moment.
- Check the estimated time remaining at the saved speed, then tap **Set start time**. The queue total and time-budget planner use the new start. If duration is unknown, the editor cannot check the upper bound.
- Look for **Fixed start** on queue rows or filter by it in **Plan queue**. Use **Use automatic resume** to remove an override. Reset all video starts together when several videos are waiting. **Undo start change** restores the last edit before you leave the sheet or change the queue again.
- Editing leaves watch history and saved playback positions alone. The override belongs to the waiting entry and is consumed when it plays. It does not carry over to a YouTube playlist.
- Queue transfers distinguish an explicit zero from automatic resume. Entries without timestamps, including those in older links, now follow the receiving device’s resume rules. To guarantee a restart, set **Beginning** before sending.

## Transcript library (1.48)

Open **You → Transcripts** to revisit captions you indexed with **Show transcript → Passages & transcript library → Index transcript**.

- Expand a video to read its lines without searching. Use the video picker to narrow your search.
- Search ignores case, accents and extra whitespace. A phrase can span several adjacent captions. Each matching start line counts once. **More lines** reveals another 20 results.
- Tap a line to play from its timestamp. Tap **…** to see and play the lines before or after the passage.
- **Save moment** adds the passage to **You → Moments** without overwriting an existing note at that second.
- **Copy timed link** copies a YouTube link to the start of the passage. If clipboard access fails, select the displayed link to copy it manually.
- **Forget transcript** removes the local index entry. **Undo** restores the last removal while the library stays open.

Only indexed lines in this profile are searchable. Indexing keeps up to 12 videos and 2,500 lines per video within a shared size limit. Browser storage can be evicted. Playing a video still requires a network connection.

## Shorts library (1.47)

Open **You → Shorts library** to browse the current profile’s history and favorites in a portrait grid. A star marks each favorite.

- Search by title or channel, filter history by favorite status, and sort by newest, oldest or channel. Newest refers to when you watched or saved a Short.
- Tap a clip to start there, **Play all** to start with the first match, or **Shuffle** for a random order. Swipe up to advance and down to revisit earlier clips in this session. The last clip stays on screen. No recommendations are appended.
- Tap **Select** and choose individual clips or **Select all** for the visible results. Add or remove favorites, or remove entries from local history. Changing the search or filter clears the selection.
- **Clear local Shorts history** appears when all entries are shown. **Undo** reverses the most recent edit while the sheet remains open. Removing history leaves favorites intact.

History holds up to 100 distinct Shorts when local recording is enabled. These edits leave YouTube history and likes unchanged. Browser storage can be cleared or evicted. If another tab changes the list, reopen the library before editing.

## Mini-player controls (1.46)

Minimize a video, then tap **…** between play and close. The same button shows a spinner while loading. Swipe the control sheet down to return to browsing.

- The progress bar follows the active video or audio track, including when you minimize while paused or change queued videos.
- The sheet shows the title, channel, playback time and estimated time left at the current speed. Scrub or use the jump buttons to move by your double-tap interval (10 seconds if disabled). Pick a chapter when available. Live streams omit these seek controls.
- Check **Up next**, open **Queue**, or skip to the next or previous video without expanding. The queue takes precedence over recommendations.
- If playback fails, tap **Retry** on the mini-player to reload the stream from its checkpoint. Open the sheet for the error message.
- **Start Picture in Picture** appears on supported video players. iOS controls availability and may decline the request. The in-app mini-player stays inside iTube.

## Shared links in 1.45

Paste a YouTube video URL into **Search** to open it at the shared time. Standard watch, short, live and embed links are recognized, including privacy-enhanced YouTube embeds. Seconds, `1m12s`, `1:12` and `1:02:03` work. An explicit zero starts at the beginning even if you have a saved position.

- Paste a message containing links and tap **Review links**. Search keeps text containing HTTP or HTTPS links out of search suggestions and history. Review extracts supported links locally. Previews can request thumbnails and public details by ID.
- For multiple videos, uncheck any you want to leave out before queueing. The first occurrence sets the initial position and timing. You can change both before queueing.
- Open **Timing and sharing**, set a start and optional stop for a recorded video, then tap **Apply timing**. Clear both to resume normally. The player pauses once at the section end. Shorts support a start only.
- **Copy iTube link** creates a link for this installation with the video ID and applied times. It drops surrounding text and tracking parameters. Opening the link asks whether to play or queue a regular video. iOS may open it in a browser tab. You can also paste it into the installed app.

## Continue watching in 1.44

Open **Continue watching → View all** in History, You or an enabled Home shelf. The list includes unfinished videos already loaded for that view and profile. It does not fetch your complete YouTube history. Home still respects hidden channels and videos.

- Check the time left at your saved channel or video speed. Unknown durations show progress instead. For known lengths, the shelf omits checkpoints before ten seconds, inside the last ten seconds or at least 98% complete.
- Search by title or channel. Sort by recent activity, shortest time left or percentage watched. Set a limit from 5 to 60 minutes per video. Unknown durations drop out when a limit is active.
- Check whether a position comes from this device or history. Tap the thumbnail to resume normally, **Back 30s** to replay the lead-in or **Start over** to play from the beginning. Explicit jumps use the displayed checkpoint and history percentages are approximate.
- **Queue matches** appends the filtered videos in order without interrupting playback. Existing queue entries keep their positions and timestamps.

## Captions in 1.43

Open **Playback settings → Caption preferences**. Turn on captions to see the tracks the player actually selected. When a preferred language is missing, iTube tries a regional variant first. You can keep a second language selected even on videos that lack it. The status shows when a second track is unavailable.

- Select **Swap caption languages** to exchange two active languages. The primary track uses the native player. The second line needs readable cues from the stream and may disappear in system fullscreen or Picture in Picture.
- Try **Large print** for white on black, or **Clear view** for outlined yellow text without a box. The sample shows the requested style. Adjust the color, edge, size and background individually. iPhone system settings and native playback may override the sample.
- **Second line position** automatically moves the second language down when you put the primary captions at the top. Choose an explicit position to avoid covering on-screen text.
- **Reset style** restores automatic styling and placement without turning off captions or changing languages. Styles follow your profile or the current channel when channel preferences are enabled. Local backups include these choices.

## Replay controls in 1.42

On a recorded video, open **Playback settings → Quick replay**. Pick the last 10 or 30 seconds, or **Repeat video** to start over and loop the whole video. Near the start, replay uses the available portion. Wait until at least one second has played.

- The blue strip on the timeline marks the selected range. You can also use **Set start A** and **Set end B** or repeat a chapter.
- Choose 2, 3 or 5 total passes to restart at A and continue normally after the last pass. **Forever** repeats until you tap **Stop loop**. The counter resets when you change the range or pass limit.
- Under **Adjust section**, move either endpoint by half a second or shift both by five seconds. **Preview end** seeks to the final two seconds. **Restart section** returns to A. Both preserve the current pass and pause state.
- SponsorBlock offers a manual skip when an automatic skip would cross the selected end before the video finishes. Other skips still apply.

Ranges stay in the current player. Seeking and event timing depend on the stream and browser. If iOS interrupts playback, tap play to resume.

## Playback speed in 1.41

Open the player gear and scroll to **Playback speed**.

- Use **−** and **+** for 0.05× steps. The label shows where the speed came from. Tap **Automatic** after a manual choice to return to the applicable show, channel or video preset. Remembering a channel also updates its saved rate when you adjust it. Live streams start at 1× and leave saved channel preferences alone.
- When the browser reports a different rate, the current rate appears separately. For recorded video, compare remaining time and estimated finish with normal playback.
- Under **Favorites and timing**, save up to five speeds per profile. Pick a favorite to apply it or remove it. Favorites are included in local backups.
- Enter the minutes you have left. **Fit at** rounds up to the nearest 0.05× step between 1× and 2×. The player tells you when even 2× cannot fit. Pauses, buffering, skips and chapter overrides can change the estimate.
- **Preserve pitch** is on by default for each video. Turn it off to let pitch follow speed. This switch appears on browsers that expose [pitch control](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preservesPitch). Actual output depends on the device and playback path.

## What's new in 1.40

Open **Playback settings → More timer options**. The original Sleep timer presets remain available.

- **Duration** accepts 1–720 minutes. Reuse the last duration saved for this profile on this device. While a timed stop is active, check the countdown and local finish time, adjust by five minutes or cancel.
- **Local time** uses the next occurrence of the chosen time on your device. Check the weekday before confirming. The deadline stays fixed after you set it.
- **Timestamp** pauses at a later video position such as `32:15` or `1:10:00`. Seeking past it also pauses. **Chapter** lets you stop after a specific remaining chapter, including the last. These stops apply to the current regular video. They require a known duration or available chapter markers respectively.
- Countdown and clock stops continue while paused and across queued videos until the player closes. A delayed stream or end event should no longer restart playback or advance the queue after expiry.

An iPhone Home Screen app cannot guarantee an exact background pause. [WebKit can throttle timers](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/). iTube checks the deadline on media updates, visibility changes and page restoration. A fresh launch does not restore an active timer.

## What's new in 1.39

Open **You → Moments** to revisit timestamps saved from playback, chapters or transcripts.

- Search across title, channel, note, collection and displayed time. Combine words with a collection filter. **By video** groups matching bookmarks in time order.
- Tap **⋯ → Edit moment** to change the note, collection or timestamp. Use `m:ss` or `h:mm:ss`. An edit cannot overwrite another moment at the same second. **Share** offers a video link without your note or collection.
- Filter first, then tap **Select**. Pick individual moments or **Select matches**. Enter a collection name to move them, or leave it empty to clear their assignment. **Remove selected** deletes bookmarks. **Undo last change** restores the previous list until another edit or closing the drawer.
- **Add to queue** uses the first selected timestamp per video in the displayed order. Existing queue entries keep their place. Upcoming videos are omitted. These are local start times because [YouTube ignores playlist item start times](https://developers.google.com/youtube/v3/docs/playlistItems#contentDetails.startAt).

Moments are profile-specific. Include important notes in a local backup because [WebKit can evict stored site data](https://webkit.org/blog/14403/updates-to-storage-policy/).

## What's new in 1.38

Tap the chapter name above the timeline to open **Chapters**.

- Follow the highlighted chapter, its progress and remaining media time. Other rows show start times and durations when known.
- Tap **Find chapter** to search titles or enter a timestamp such as `1:32` or `1:02:30`. Tap **Jump to** to seek precisely. Tapping the matching chapter instead starts at its beginning.
- Use the arrows to move to the previous or next chapter in playback order, even during a search.
- Open **⋯** on a chapter to repeat its range, save its start as a private moment with an editable note, or share its start time. Saving and sharing leave your playhead in place. Choose **Stop repeating** to stay where you are, or jump to another chapter to leave the loop.

Chapters depend on available markers, [timestamps in the description](https://developers.google.com/youtube/v3/docs/videos#snippet.description) or transcript suggestions. Exact jumps require a known duration. Live streams omit range repeat and exact jumps. Saved moments use the current profile on this device. [WebKit can clear local data under storage pressure](https://webkit.org/blog/14403/updates-to-storage-policy/).

## What's new in 1.37

Open **Queue → Plan queue** with at least two waiting videos.

- Search by title or channel. Filter by watch progress, Shorts, remaining time or unknown length. Select individual videos or all matches. Selections stay checked when you change filters.
- Pick a time budget and tap **Select what fits** to replace the selection. This walks matches in order and skips videos that exceed the remaining time, live streams, upcoming videos and unknown lengths. Estimates include saved speeds, positions and linked start times. Playback stalls and skips can change actual timing.
- Move the selection to either end or remove it. Moving preserves relative order. Planning alone never interrupts playback or sets a stop timer.
- Sort the entire queue by remaining duration with unknowns last, or alternate channels when possible. Undo the latest reorder, shuffle or removal before the queue changes again or the sheet closes.

Planning is local to your current profile. No YouTube playlist changes are made. Keep a backup of important queues because [WebKit can evict site data](https://webkit.org/blog/14403/updates-to-storage-policy/).

## What's new in 1.36

### Find something to watch

- **Home** shows Continue watching by default if you haven't customized the shelves. Existing shelf choices stay intact. Guests can return to the same scroll position in a cached All feed on this device for up to a day. Clearing site data, an expired snapshot or changed card heights can affect restoration.
- **Discover** filters loaded recommendations to unwatched videos by creators outside your recent history, saves and available local activity. When YouTube supplies no topic chips, repeated words in the first 60 titles become local filters. The Mixes and Community filters appear when the feed contains those cards. Live keeps its own guide.
- **Home → Shorts** offers Following and Discover alongside your Home clips. Following checks up to four pages of subscription uploads. Guests get clips from locally followed channels on Home and a check of up to six followed channels. Reaching the end of Following keeps you in that feed. Discover asks YouTube for a Shorts sequence. Swipe left on a Short to visit its creator. Tap a sound title when available to search Shorts by that title. Matches can include other recordings. Open playback settings for related clips, longer videos, break reminders and daily limits.
- **Channels** remember the order you select for loaded videos. Open Episode series to watch numbered episodes in sequence. Look for Community and Podcasts when YouTube provides the corresponding tabs. Channel preferences still control language, audio playback, favorite status, alerts and hiding uploads.
- **Search** suggests recent titles and saved terms alongside YouTube suggestions. Language filtering uses audio metadata where available and otherwise estimates German or English from title words. Unknown titles can be omitted. Other filters include Last hour and This year. Reopen a saved search to see new matches among its first 60 results. Expand **Library & new results** for matching saves, history, indexed transcript timestamps and comments you loaded during this session. Comment excerpts stay in memory for up to 12 discussions. Use the search inside a discussion to jump within its threads.

### Listen to a show

1. Open a playlist and tap **Follow as podcast**. This saves the show on the current profile without subscribing to its channel. Any playable playlist can be used, including ones YouTube hasn't classified as podcasts.
2. Open **You → Podcasts**. iTube checks for episodes while the section is open. Each show keeps up to 30 episode entries from the returned page. Refresh shows to check again. Episode media still needs a connection.
3. Pick an episode or tap **Listen to unfinished episodes** to build an audio queue from up to five unfinished episodes per show. iTube uses published ages where available and asks before replacing an existing queue. At 97% an episode counts as completed. Change playback speed inside the show. Podcast listening keeps its own local position, separate from regular video progress. Signed-in playback can still update YouTube history.

### Playback and platform limits

Automatic quality on hls.js starts on a low rendition for a cold start and can rise with available bandwidth and player size. Native HLS leaves adaptation to the browser. Direct files keep the selected rendition until you switch. Reconnecting with a stalled initial media request can trigger a fresh attempt after six seconds without metadata. Healthy buffered playback continues.

Installed iPhone apps have [separate website data](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) and [best-effort storage](https://webkit.org/blog/14403/updates-to-storage-policy/). [Media playback policies](https://webkit.org/blog/6784/new-video-policies-for-ios/) can require a tap for audible playback. Silence skipping speeds up quiet passages only when a readable audio copy is available. iTube leaves playback untouched when capture is missing or muted. The [Web Audio specification](https://www.w3.org/TR/webaudio-1.0/#MediaElementAudioSourceNode-security) restricts cross-origin analysis.

YouTube's [playlist API](https://developers.google.com/youtube/v3/docs/playlists) includes podcast status and its [search API](https://developers.google.com/youtube/v3/docs/search/list) supports language relevance. iTube uses YouTube.js with the data available to the current session. It does not need a Data API key or a media proxy.

## What's new in 1.35

- **Playback.** With feed previews off, iTube can prepare one likely selection after scrolling stops. In addition to stream lookups and native HLS preparation, an eligible direct video file can load early if its declared size is at most 2 MiB. Separate audio starts on selection. This limit applies to the video file, not to HLS or playing previews. **Limit preload data** keeps speculative preparation to lookups on Safari by default. **Battery saver** disables it. Prepared streams still expire.
- **Navigation.** Going back now restores the visible card when earlier rows change height. Touching the feed stops automatic adjustments. A new touch interrupts the thumbnail animation, and rotating cancels an unfinished back swipe.
- **Seeking.** The preview shows the target and how far you are moving. Drag up for fine control and farther up for tenths. To cancel, drag down away from the bar or near the top edge of the player until **Release to cancel** appears. Move back to the bar to continue instead. Preview images depend on YouTube storyboards.
- **Shorts.** Reverse your swipe before lifting your finger to cancel it. A new flick interrupts the previous animation. On suitable connections, fast swipes request the next batch of recommendations earlier. Reverse navigation prioritizes the previous clip.
- **Discussion.** Hold comment text or use **⋯** to copy text or a link. When signed in, choose **Translate with YouTube** to send that comment and its video and comment IDs to YouTube for translation into the interface language. **Show original** restores the original text. Availability depends on YouTube. Top and Newest retain separate positions and loaded threads for the current discussion. Reply and comment inputs follow changes to the keyboard area.
- **Discovery.** With **Local recommendations** on, ranked views spread out familiar topics and creators within a page. Videos at least 90% complete move down, including local progress. **Something new** skips opened and partially watched videos. **Look deeper on refresh** can continue past pages of finished videos.
- **Interface.** Updated German labels and explanations, touch targets, comment actions and the subscription inbox. The screen checks cover phone widths from 320 to 430 CSS pixels.

### Installed iPhone app

[Home Screen apps](https://webkit.org/blog/17333/) run outside a normal browser tab. [WebKit media policies](https://webkit.org/blog/6784/new-video-policies-for-ios/) can still require a tap for audible playback. iTube does not start detached players to force a preload. The app uses [visual viewport measurements](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) for the keyboard and handles [browser gesture cancellation](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/touch-action). If iOS takes over a gesture, the preview may close without applying it.

## What's new in 1.34

- **Home.** Enable **Look deeper on refresh** to check up to four additional pages when a manual refresh keeps returning familiar videos. This uses more data. With **Local recommendations** enabled, you can also hide repeatedly ignored videos on **All**. Turn off **Mobile Home layout** to keep YouTube’s order.
- **Shorts.** Swipe back to revisit a recent Short at its previous position within the same session. Tap the title to expand the description and reach the comments. Double-tap to like.
- **Library.** Choose **Select videos** to queue or save several loaded videos at once. Organize saved videos into collections with thumbnail covers, or filter a custom feed by videos, Shorts or unfinished items. YouTube removals require confirmation and are limited to eligible entries.
- **Language.** Open **Settings → Appearance and gestures → Interface language** to follow the device or select German or English. Changing the interface reloads the app. Video audio preferences stay separate. YouTube content and some messages may retain their original wording.
- **Playback.** Automatic stream selection considers repeated slow starts for each network profile. Diagnostics show DNS, connection and first-byte timings for the first observable video CDN request. Missing values can mean the browser or CDN [withheld timing information](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Timing-Allow-Origin). A prepared stream can still need a tap under [iPhone playback rules](https://webkit.org/blog/6784/new-video-policies-for-ios/).

### Sync two devices

Ask your host to [enable WebDAV](install.md) first. Use **Settings → Privacy and storage → Encrypted backup & WebDAV**. Choose a long passphrase, then **Sync manually via WebDAV**. Enter the same dedicated file URL and passphrase on each device. Use a separate file for each account and keep it separate from backup exports. Keep an independent backup before merging profiles.

Pause playback and keep iTube open. Tap **Sync changes** on the first device, then on the second. Confirm incoming changes to reload. Sync the first device again to receive changes made on the second. Settings, bookmarks, queue and recent playback positions are merged. Newer timestamps win for playback positions. If both copies changed the same setting or reordered the queue, choose which copy to keep and sync again. An unchanged copy needs no upload. Each write replaces the entire encrypted file using a conditional request.

The app does not schedule background transfers. [Background Sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) has limited browser support. Treat the [installed iPhone app and Safari](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/) as separate clients. [Browser storage can be evicted](https://webkit.org/blog/14403/updates-to-storage-policy/), which can also clear the local merge history.

## What's new in 1.33

### Faster controls and playback

Subscriptions, playlist membership and recommendation feedback update immediately. A rejected change rolls back. Public comments and replies show a sending status and keep the draft if confirmation fails. If the connection drops, check YouTube before submitting again. The server may have received the first request.

iTube reuses in-flight lookups and inline previews, prepares likely selections earlier when previews are off and can connect to separate picture and audio hosts. Data Saver, low battery signals and your preparation settings limit speculative work. Playback still goes directly to the media host.

Open **Settings → Diagnostics → Playback by release** after closing a few videos. Median and P95 summarize up to 100 first-frame measurements for the current version on this device. P95 is the time by which 95% of these starts produced a frame. A small sample is sensitive to individual slow starts. The local sample contains milliseconds only, with no titles or video IDs. Each profile keeps up to 500 playback positions. Older entries without timestamps may be discarded first.

### Shorts and discussion

- Under **Appearance and gestures**, turn on **Hold to pause Shorts**. Release to continue. An interrupted gesture leaves the Short paused. With this setting off, holding uses your speed preference. Scrubbing releases adjacent preloads, then rebuilds them after seeking. Swipes follow your finger and favor the current direction. Shorts can loop when automatic advance and end-of-video sleep are off.
- Reopen **Comments** to return to your position and expanded replies. iTube remembers up to six videos in memory for five minutes. Very large threads may reload. Nested conversations expand up to four levels where YouTube provides reply links. Creator hearts and pins appear when supplied. The quoted text above a reply is context for you and stays out of the public reply.
- In **Find comments → Timestamps**, select a time to jump there. The first twelve matches can show storyboard previews when available.

### Channels and listening

Open **Channel preferences** for audio language, audio-only starts, favorites, upload alerts and feed visibility. These choices apply locally. Alerts appear in Subscriptions. Related channels and collaborators need explicit channel links. **Newest** and **Oldest** estimate order from English relative dates on loaded uploads. Unknown ages come last. Search a channel and tap **Search next 4 pages** to extend the results. Stopping lets the current request finish.

Save episodes from channels set to start in audio only. Open **Queue** to append unfinished saved episodes from those channels without duplicates. Choose the listening action to play the queue as audio. Tap the chapter name in the listening player to navigate. **Sleep timer → End of chapter** stops at the next boundary or the end of the video. Under **Listening preferences**, set how much to rewind after a minute paused. A deliberate seek takes precedence.

### Standalone iPhone limits

An installed app has [separate storage from Safari](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/). Local state is subject to [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/). [Inline playback and autoplay](https://webkit.org/blog/6784/new-video-policies-for-ios/) can still require a tap. iTube keeps native HLS where available and detects [Media Session controls](https://developer.mozilla.org/en-US/docs/Web/API/MediaSession/setActionHandler) individually. iOS controls what appears on the lock screen. If the browser reports an audio interruption and later reports an active session, iTube can try to resume previously playing audio in the foreground. An intentional pause takes priority. Suspension can delay timers or require you to press Play.

## What's new in 1.32

### Find your next video

- **Home → For you** now gives recurring interests more weight and moves completed videos and repeated impressions down. Open a recommendation explanation to see which signals applied. **Settings → Feed and previews → Local recommendations** remains opt-in. The Discovery slider adjusts how much space unfamiliar creators get. **All** retains your usual layout.
- **Subscriptions → Upload inbox** shows unread counts and individual read controls. Use the channel strip and **Mark … read** to clear one channel, or select a group in the upload filter. **Since last visit** shows the newest uploads before a previously loaded entry. The first visit establishes a baseline. Only loaded results count. If no previous entry appears, all loaded results are candidates. **Episode series** appears when titles from one creator contain matching prefixes and consecutive episode numbers. It orders those episodes from oldest to newest.
- Search YouTube, combine filters such as **This week** and **Subtitles**, then tap **Save search**. Open **Saved searches & discoveries** on the empty search screen to rerun a query with fresh results or revisit videos and channels. Up to 30 searches and 15 recent result cards stay in the current profile.
- Tap **Search library** on results to include the current YouTube results alongside history, subscriptions, loaded playlists, collections, moments and indexed transcript lines. A transcript match opens at its timestamp. Editing this local query does not submit it to YouTube. Use **Search channel** on a channel page to narrow loaded uploads.

### Watch and read in two languages

Open **Playback settings → Caption preferences**, choose the primary language and set **Second caption language**. Choose **Remember captions for this channel** for a channel override. A second readable subtitle track appears above the picture's midpoint. Use **Show transcript → Transcript language** to follow or search another version when YouTube offers a language menu. No text goes to an external translation service.

Original audio selection recognizes more localized track labels. An explicit track choice still takes precedence. iTube prefers explicit original titles where supplied. A localized title alone cannot identify the original. Some iPhone streams expose only one track, or offer captions only in the system player. The app overlay stays inside iTube.

### Watch in landscape

Swipe left across the middle of the landscape player for the next queued video or recommendation. Swipe right for the previous video. If there is no target, the recommendations drawer opens. When zoomed, dragging still pans the picture. Swipe up to open **More videos** and filter by title or channel. When autoplay is off and the queue is empty, the end screen offers replay and related videos. Tap the video title to expand a long description, follow mentions or jump to timestamps and chapters.

### Prepare for a lost connection

1. While online, tap the video title and **Save for offline reading**. This saves the title, channel, up to 10,000 characters of description, available chapters and a small thumbnail when accessible.
2. Open **Show transcript** and tap **Save transcript offline** to add the displayed language. Saving another language replaces that transcript.
3. Launch the installed app offline and open **Offline library**. Browse local collections, read saved text and queue regular videos for the next connection. The app merges these additions into this profile's local queue without duplicating videos. It never schedules a change to your YouTube account.
4. Open **Settings → Privacy and storage → Offline library** to remove individual copies and check usage. The 1.2 million character cap is separate from the browser's site-wide estimate. Reading copies belong to this browser profile and are outside backup exports. Clearing local data removes them.

Video and audio still stream directly and need a connection. iTube checkpoints playback when connectivity drops. On iPhone, open the installed app online before taking it offline. [WebKit storage](https://webkit.org/blog/14403/updates-to-storage-policy/) can be evicted. Queue reconciliation runs on the next connected launch, including an offline screen that reconnects while open. [Background Sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) is not required.

### Check startup performance

**Settings → Diagnostics → Playback by release** separates stream lookup, media metadata and first frame where the browser reports all three in order. A [video frame callback](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback) measures submission to the compositor. The playing event remains a separate fallback. Slow starts can bring next-video preparation forward within the existing connection, power and preload limits. [iPhone playback policies](https://webkit.org/blog/6784/new-video-policies-for-ios/) still apply.

## What's new in 1.31

### Send playback to another device

1. Open **Playback settings → Queue → Transfer between devices**. Choose the current position or the entire queue, which includes the playing video first.
2. Scan the QR with a camera, or copy the link. To open it inside an installed iTube app, go to **You → Queue → Transfer between devices** and paste the link or choose a QR photo. A system camera may open a browser tab. Photos are decoded on the device.
3. Review the incoming queue. Play and replace, or append missing entries. For each video you can choose a different local position. When a regular video's YouTube progress differs from local progress by over 30 seconds, look below the player to switch to YouTube's position.

Both devices must use the same site. The URL fragment includes video IDs, clip types and start times. Treat the link and image as private. No account or media URL is transferred. Use the link for long queues. Browsers and messaging apps may limit very long URLs. Incoming items without cached metadata show IDs until playback resolves them.

### Protect a backup

Open **Settings → Privacy and storage → Encrypted backup & WebDAV**. Choose a unique passphrase of at least 12 characters. Export the encrypted file and keep the passphrase separately. Open it on the target profile to review the same groups as a plain backup. Confirming replaces included groups. The separate **Export backup** button still produces readable JSON. Sign-in, learned interests, transcripts, playback positions and recent Shorts are excluded.

[Optional WebDAV](install.md#optional-webdav-backups) exchanges encrypted snapshots on demand. Download and review before replacing an existing remote file. Concurrent changes stop an upload if the server supports conditional requests. There is no background job or automatic merging.

### Discover and organize

- **For you** can group recommendations under recurring words from titles you watch or like. Expand **Why this video?** to raise or lower the creator's priority locally. Under **Learned interests & repetition**, forget a topic or creator, adjust the creator target per six cards and hide ignored videos after repeated appearances. These controls affect ranked views. **Rediscover** checks recent subscription uploads outside the learned creators. Guests see followed channels from the loaded feed.
- **You → Shorts library** separates favorites and the last 100 played clips. Turning off **Prefer new Shorts** clears and disables local clip history. During a Short, open the gear to favorite it, find related regular videos when available, or choose a break reminder and daily limit. The limit pauses playback locally and can be changed at any time. Counts are approximate and use the device's calendar day.
- Tap **Live** on Home to include the first page of subscription uploads and see upcoming broadcasts. Tap a countdown to export a calendar reminder. Open the time behind the live edge for 30-second, one-minute or five-minute jumps within the DVR window. The displayed distance is relative to the latest playable point in the stream. **Chat replay** follows the video clock when YouTube provides replay data. Live and replay chat are read-only.

### Navigate a long video

Open **Show transcript → Passages & transcript library**. Index selected transcripts locally for **You → Transcripts** search. Up to 12 videos and 2,500 available lines per video fit within a shared storage limit. Choose a start, tap another line, then save or loop the passage. Moments can be grouped by collection name. When there are no chapters, suggestions use pauses and time intervals with opening words as labels. They last for this player session.

In playback settings, set A and B to repeat a range and copy a section link. The recipient's playback pauses once at the end. Use **Chapter preferences** for chapter-specific speeds or to skip to the next chapter. Skipping the final chapter is unavailable.

### Touch and accessibility

Hold a card for its preview and menu. Swipe a feed or history card left for options or right for save controls. Swipe a queue row left to remove or right to move up. In the editable playlist order view, swipe left to move down or right to move up. These playlist changes affect YouTube. Buttons remain available. **Appearance and gestures → Reduce transparency** makes navigation and sheets opaque. Reduced motion follows the device preference.

## Personalize Home

Turn on **Settings → Feed and previews → Local recommendations** to get five extra views of the regular videos YouTube sends. **All** keeps your existing Home layout. **For you** uses recent watch time, quick exits, ratings and dismissals. Try **Something new** for unseen videos outside recent creators, **Quick watch** for up to ten minutes or **Long-form** for at least twenty. Move **Discovery** toward new creators or familiar channels. Expand the explanation below a card to see what influenced its position.

Ranking happens separately for each page so loading more videos keeps earlier cards in place. The profile stores up to 250 recent activity records and 400 impressions locally. Turning learning off retains them. **Reset local recommendations** deletes them and turns learning off. These records are excluded from settings backups.

## Build a listening queue and collections

- Open **Subscriptions → Custom feeds & activity** to see how much of each channel's loaded uploads you've watched. Save a smart playlist with words to include or exclude, duration bounds and an unplayed filter. Results reflect the loaded items, so load more uploads to extend the search.
- Under **You**, use **Collections** to organize local items into nested folders. Select multiple videos to change their membership together. Rules and folders stay local unless you export them.
- Use **Listen to queue** to play the existing queue as audio with artwork, a scrubber and 15-second back and 30-second forward controls. In **Playback → Listening preferences** choose a resume rewind or start a recognized channel in audio mode. A direct audio stream is required. Lock-screen actions and silence skipping depend on browser support.

## Player and larger screens

- In **Playback → Player controls & shortcuts**, set a separate forward double-tap interval or show frame buttons. Stepping pauses and seeks by an estimated frame interval. Variable frame rates and browser seek precision can affect the result. Chapter images depend on available storyboards.
- On larger screens, use the sidebar, hover to preview eligible videos, resize the player or select **Theater**. Press **K** to play or pause, **J/L** to move ten seconds, **←/→** for five, **0–9** for tenths of the video, **comma/period** to step, **M** to mute, **F** for fullscreen, **T** for theater and **Shift+N** for next.
- When preparation is allowed, iTube can prepare the next native stream near the end of playback. The browser decides whether to preload video. Local playback statistics distinguish prepared and cold starts.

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
6. Swipe down on the video or tap the down arrow to keep watching in the mini-player. Tap the gear for playback speed, sponsor settings and local diagnostics. The player sends watch progress after ten seconds, periodically and on pause. If the signed-in TV lookup returns incomplete tracking details or a bad request, iTube can try a signed-in visionOS metadata lookup. Repeated failures slow down retries for that video. iTube continues saving your local position and uses the latest position when sync resumes. Playback streams remain anonymous. Account actions depend on YouTube accepting the session.

### Library and Home

In **Settings → Feed and previews → Home recommendations**, hide mixes, live streams, Shorts or videos from the previous Home refresh. These options apply to **All** on Home. Dedicated filters remain available. The previous list lives in memory and repeat filtering keeps the selection when every video repeats.

- In **Settings → Privacy and storage → Local backup**, choose **Export backup**. Save the unencrypted JSON file somewhere private. It contains this profile’s local bookmarks, moments and notes, viewing totals, filters, channel choices and supported preferences. It excludes credentials, reporting consent, searches, watch history, queues and playback sessions. On iPhone, export from the installed app if that’s where you watch. [Home Screen apps keep separate site data](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/).
- To move a library, open the destination profile first. Choose **Restore backup**, select a trusted file up to 5 MB, review the counts and confirm **Replace and reload**. Each included group replaces that group in the current profile. Missing groups stay unchanged. Export the destination first if you want to keep a copy. Restoring makes no YouTube account changes.
- Tap **Search → Search library** to match words in titles, channel names and moment notes. Tap a moment to play at its timestamp. The library field filters locally. The main YouTube search field still contacts YouTube. **Include recent YouTube library** uses loaded pages or requests recent history, subscriptions and Watch later in sequence. It doesn’t scan your entire account.
- In **Settings → Feed and previews → Home shelves**, enable shelves in the order you want them. Continue watching uses local resume points. Recent uploads and Favorite channels share subscription results. Set favorites in **Subscriptions → Organize channels**. Guests see public Home videos, followed channels and local saved videos instead of account lists. Each shelf shows up to ten regular videos. Empty shelves stay hidden.
- **Prefer new Shorts** starts on and remembers up to 200 played IDs per profile. New shelves put recent repeats last. Swiping forward favors fresh results and can fall back to repeats. Title and channel filters apply when that information is available. YouTube sometimes supplies only a video ID. Turning the option off clears the list.

### Speed and startup

- In **Playback settings → Automatic speeds**, choose separate rates for Shorts, videos under 30 minutes and longer videos. Each starts at 1×. Channel defaults and manual changes take priority. Live streams ignore automatic presets.
- **Skip silence** is opt-in per video. It accelerates detected quiet gaps to 3× after about 0.4 seconds of quiet and returns to your playback speed when sound resumes. It needs an audible signal first. Very quiet speech can be misclassified. Analysis runs locally on supported foreground streams with Battery saver off. It uses [a captured copy of the media](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/captureStream). Native HLS on Safari is excluded because [WebKit can report silence during audible playback](https://bugs.webkit.org/show_bug.cgi?id=306493).
- With **Prepare playback** on, iTube can check native HLS support during a quiet moment after launch. This synchronous browser check can still take time. It starts no playback or download. [iOS playback policies](https://webkit.org/blog/6784/new-video-policies-for-ios/) still apply. Battery saver disables this preparation.

### Personal tools

These preferences, notes and viewing totals stay in this browser’s local storage, separately for guest mode and each iTube profile. They are readable on this device. Clearing local data or [WebKit storage eviction](https://webkit.org/blog/14403/updates-to-storage-policy/) can remove them.

- **Settings → Feed and previews → Home and subscriptions** hides videos at least 90% watched and filters titles by case-insensitive phrases. Choose **Mute channel in feeds** from a video menu. Remove a phrase or unmute a channel in the same settings. Matching uses the title and channel information supplied in the feed. Search and channel pages remain available.
- **Playback settings → Save moment** fixes the timestamp when you open the note editor. Add an optional private note and save. **You → Moments** reopens the video there. Saving the same second again updates its note.
- **You → Smart playlists** builds lists when opened. Unfinished combines recent history with local resume points. Unwatched and Favorites use subscription uploads, with favorites from **Subscriptions → Organize channels**. Guests see followed channels from public Home pages instead. Load more to include older uploads. Play all and Shuffle use the currently loaded matches. These lists exclude live streams, upcoming videos and Shorts.
- **You → Viewing statistics** shows seven days of watch time, top channels and estimated time saved by SponsorBlock. It counts player progress at the effective speed, excludes feed previews and subtracts undone skips. Gaps in browser playback events can cause undercounting. Tracking starts on by default and stores up to 30 active days of local totals, with up to 40 channel names per day. You can turn it off and clear totals independently. This adds no server reporting.

### Playback and comments

- Tap the elapsed time in a regular video to switch to time remaining at the current speed. Open playback settings to repeat the current chapter, or choose **Set start A**, seek at least a second forward and choose **Set end B**. **Stop loop** returns to normal playback. Loop points apply only to the current player. [Media events](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/timeupdate_event) and browser scheduling can affect precision.
- Use the magnifier in Comments to find text or authors. **Creator replies** shows replies identified by YouTube as coming from the channel owner. Expand threads first to load their replies. **Timestamps** orders time references by video position. Tap one to seek or open the player from the feed. The search stays local.
- **Settings → Playback and data → Battery saver** suspends speculative playback lookups, muted feed playback and ambient lighting without changing the saved preferences. It works manually, including on [Safari without battery status access](https://caniuse.com/battery-status).
- Playback diagnostics show format check time as part of stream lookup. **Settings → Diagnostics → Playback by release** splits measured starts into selection to stream URL and URL to first frame. The latter includes any retries after the first URL. The two-second counter requires an actual frame callback. These extra counters remain local.

### Open a shared video

Tap the clipboard beside **Search** to paste a YouTube link, including a link in a copied message. On iPhone, confirm **Paste** if asked. If reading the clipboard is unavailable, touch and hold the field to paste manually. Choose **Play now** or **Add to queue**. Both keep the link’s start time. Shorts open in the Shorts player when played immediately and play once as regular videos in the queue.

iTube reads the clipboard only when you tap the button. It checks the first 4,096 characters on your device. **Queue all** adds distinct videos in the displayed order, defaulting to the first timestamp for duplicates. A playlist link opens its own page, where you can choose Play all or Shuffle. A watch link with a playlist parameter opens the individual video.

Previews request thumbnails by video ID. For up to ten video links, iTube looks for a cached title and channel, then asks YouTube through the anonymous relay for missing details. You can play or queue immediately. Surrounding text and tracking parameters stay on the device.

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
- Open **Show transcript** from the description or playback settings. The current cue is highlighted. Scroll manually to pause following, or search and tap a line to seek. **Follow playback** clears the search and returns to the current cue. **Save current line** opens an editable private moment at the start of that cue. iTube uses [readable text tracks](https://developer.mozilla.org/en-US/docs/Web/API/TextTrack/cues) and requests YouTube’s transcript when the panel opens without readable cues in a named language. Some streams expose only buffered cues or no transcript. **Caption preferences** remembers visibility, language, size, background and position. Try **Above controls** or **Top** for editable horizontal WebVTT cues. Native players and some HLS tracks may keep their own placement. [Cue styling](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/::cue) depends on browser and system player support.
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
- Pinch a regular video to zoom up to 8× around your fingers. The picture snaps to fill near the screen ratio. For a letterboxed video, open the player gear and choose **Zoom to fill**. Drag to pan. Pinch back to 1× or choose **Reset video zoom** from the same menu to restore the original framing. The inline player keeps its zoom, controls and playhead when rotating. Swipe up in phone landscape to see related videos.
- In playback settings, **Sleep timer** has presets for 5–60 minutes and can pause after a custom duration or at the end of the current video, before the next queued video. A timed countdown continues across queued videos until the player closes. If iOS suspends the app, the deadline is checked again on return.
- Starting in 1.37.1, if Safari rejects a native HLS video source with media error 4, iTube can request a fresh stream once even after a frozen resume. Playback resumes from the saved position when metadata loads. If the replacement also fails, use **Retry**.
- Safari chooses native HLS quality automatically. Settings show the current resolution when reported. For direct files, Auto selects up to 720p when available and Higher quality targets 1080p. A quality change reloads the files at the current position. On this path, adjacent Shorts prepare only their links. Where hls.js exposes levels, select **Data Saver** (up to 480p when available), **Higher quality** (highest available resolution), a specific resolution or **Auto**. iTube remembers this choice for Wi-Fi and cellular separately when the browser reports the connection type. Other connections use the Default profile. Missing resolutions fall back to Auto for that video. [iPhone Safari lacks Network Information support](https://caniuse.com/netinfo) and its native HLS player controls quality.
- Hold a playing Short for 2× speed and release to resume the previous speed. Tap a Short to pause or play. The icon flashes briefly. On browsers supporting CSS dynamic range limits, Shorts use standard range to keep overlay contrast consistent.

### Playback and startup

Rotate a phone while watching a regular video for landscape controls. Tap the title for the description or **More videos** for recommendations. Swipe up to reveal a horizontal row of recommendations over the playing video. Filter by creator, related videos, recommendations, recent uploads or watch history when available. Swipe down or tap × to dismiss. Recently uploaded uses recognizable English or German upload ages of up to a week in the current recommendations. An active queue takes the place of recommendations. Use the inward arrows to return to the inline layout without interrupting playback.

- **Keep playing when locked** is on by default for regular videos. Turn it off in **Settings → Playback and data** or the player gear menu. The choice is saved per profile. On supported browsers, iTube requests a [playback audio session](https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type) while the video player is mounted. The video stream still uses data and other apps’ audio may pause. If audible video pauses within 850 ms before or after the app becomes hidden, iTube can try once to continue on the same video. Pausing in iTube, using the system pause command or reaching the sleep timer cancels the retry. A browser pause without a corresponding command can look like a lock. The 850 ms window limits eligibility. iTube requests playback as soon as both events arrive, before saving progress for the pause. It restores the playback category if it has reverted to automatic when foreground playback starts. Browsers cannot reliably distinguish locking the phone from switching apps. [iOS restricts video under lock](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/audio/ios/MediaSessionManagerIOS.mm#L80-L82) and may suspend the app or require a gesture. In that case, press Play on the lock screen or reopen iTube.
- Open the gear and tap **Listen in background** when an original or unlabelled direct AAC/MP4 track is available. The player switches to audio at the current position. If the audio stream stalls during startup or seeking, iTube retries with a fresh stream once and returns to video if that fails. Use **Return to video** to switch back. Lock-screen play, pause, seeking and previous/next track depend on Media Session support. If system Play fails or the playback clock stalls for five seconds, iTube tries one fresh stream at the saved position. If the browser denies Play or iOS suspends the app, reopen iTube and tap Play.
- Tap **Picture in Picture** in the video controls or **Start Picture in Picture** in Playback settings where supported. If the system refuses, iTube offers **Listen in background** when a direct audio track is available. [Home Screen web apps may lack PiP](https://bugs.webkit.org/show_bug.cgi?id=303885) even on devices where Safari offers it. Open the site in Safari if needed. The in-app mini-player works independently.
- Choose **Play next** or **Add to queue** from a video menu. Open the queue to move, remove or clear entries. Use **Undo removal** before another queue change or closing the sheet. The finish estimate assumes you start now and uses start times, resume points, saved channel speeds and automatic speeds for each video. It excludes the current player, skips and buffering. Unknown durations and repeating queues show no finish time. Signed-in users can choose **Save queue as playlist** for up to 100 videos. Confirm a name to create a private YouTube playlist in queue order. YouTube stores the videos without start times. The queue stays intact. Guest queues and repeat settings persist on this device. Remove finished videos in one tap. Queued videos take precedence over autoplay, which prefers unwatched regular recommendations and skips live streams and scheduled uploads. Shorts stay in their own swipe sequence.
- **Settings → Playback and data → Prepare playback** is on by default and uses extra data. When inline playback is off, iTube can still prepare one likely selection with an anonymous stream lookup. Both modes favor fully visible thumbnails near the center and use scroll direction to break close ties. Automatic regular video lookups skip reported 3G and Data Saver quality. Enabled inline previews can still play. When a Shorts shelf settles near the center, iTube prepares one visible tile if no video preview is active. During Shorts playback it prepares the previous and next clips, including poster images. When data settings allow, each neighbor gets a muted video element. Where available, the decoded frame appears under your finger during a swipe in either direction. On cellular or 3G connections reported by the browser, or with Data Saver quality, preparation is limited to metadata. **Limit preload data** defaults to on in Safari. When a browser exposes battery charge, iTube pauses speculative loading at 20% or less while unplugged. Otherwise, queued and autoplay videos get an anonymous stream lookup in the last 20 seconds of wall time at the current speed after 70% has played. Shorts request a buffer without starting playback, then hand that element to the player when you swipe. [Preload is a browser hint](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/preload), so Safari may only retrieve metadata. Preparation stops on pause, buffering or backgrounding. Near the end of a shelf, it can fetch more personalized Shorts using the signed-in session. Preparation does not write watch history. It skips hidden pages, offline mode and browser-reported Save-Data or 2G connections. The separate anonymous playback client is reused for up to 90 seconds to avoid repeated session setup. Up to five stream lookups stay in memory for at most 90 seconds and are discarded on detected network changes.
- Search suggests completions after two characters and a short pause. Partial queries go through the relay to YouTube without OAuth credentials. Submit normally if suggestions are unavailable.
- The service worker caches public startup files. On launch, iTube requests fresh HTML with a cached fallback for slow connections. Updates activate without reloading open players. iTube checks when it opens, resumes or spends five minutes in the foreground. An update can install after 30 seconds of inactivity on Home if the feed and scroll position fit in the encrypted snapshots and both save successfully. Playback, unmuted previews, dialogs, hidden pages and temporary sign-ins defer automatic installation. Muted feed previews may restart. Tap **Reload for iTube** on the feed or dismiss it and use **Settings → Check for updates** later. The version appears in both Settings and Playback diagnostics. Updates preserve local data and sign-in. When upgrading from an older cache-first release, one additional relaunch may be needed. Fresh feeds and playback require a network connection.

## Playback in feeds

**Settings → Feed and previews → Playback in feeds** enables muted previews on Home and search results. The initial setting follows your playback preparation preference (on by default). Previews use mobile data as well as Wi-Fi. Save-Data and 2G signals disable them where the browser provides those signals.

By default, after scrolling stops for 540 ms, one regular video with at least 70% of its thumbnail visible can play. The top of the list favors the first eligible card. Farther down the list, the card closest to the center wins. Shorts and live streams are excluded. Leaving the page, opening a sheet or using the mini-player stops preview playback.

Use the overlay to pause, unmute, seek or switch captions when the stream provides them. Tap the picture or title to open the full player at the preview position. When the playing video transfers with a decoded frame, the live player moves into place. Other cards use the poster. [WebKit’s autoplay rules](https://webkit.org/blog/6784/new-video-policies-for-ios/) still apply. iTube reuses the active video element and its HLS session when available. [Safari may still require a tap for sound](https://developer.apple.com/documentation/webkit/delivering-video-content-for-safari). Preview playback uses the anonymous stream lookup and direct CDN connection. Preview watch history is off by default. Enable it in Settings to add a preview to YouTube history after ten seconds of visible playback, excluding seeks, with progress updates every 30 seconds. Previews never write local resume positions. Signing out clears this preference. If autoplay is blocked or the stream fails, the thumbnail stays tappable.

## Navigation and motion

- With persistent sign-in, iTube restores up to eight recent screens, their scroll offsets and feed filters. It stores up to 120 cards each for up to five recent lists, plus a small Home preview, for up to 24 hours. Visible Home checks for fresh recommendations after 15 minutes. While you scroll or watch a preview, new results wait quietly. Tap Home again or pull to refresh to load them. The queue is saved separately. These snapshots are encrypted locally with the login key and cleared on sign-out. Continuation tokens and playback URLs stay out of the snapshots. A relaunch returns to the feed behind the player. Inline previews can start muted there.
- Swipe right from the left edge to preview the previous screen. Release partway to cancel or swipe through to go back. In an installed app you can start a feed swipe within the left fifth of the screen (up to 84 pixels). The preview includes channel names, durations and progress where available. Switching apps cancels the gesture. Native system gestures can take priority. Shorts keep their own Back button and vertical paging. An edge swipe on a regular video minimizes it. Close the mini-player to shrink back into the original card when visible.
- Cards expand into the player, sheets and the player respond to drag speed, and loading lists show placeholders. Reduce Motion disables these animations.
- **Playback settings → Ambient mode** is enabled by default for regular video. A small display-only canvas crossfades between video samples from the bottom third of the picture about twice per second while visible and playing. Adjust **Glow intensity** in Playback settings. The poster supplies a fallback. Sampling stops in the background, under Reduce Motion and in the mini-player. No frames are exported.
- [WebKit storage policy](https://webkit.org/blog/14403/updates-to-storage-policy/) allows data eviction. The [Home Screen app and Safari use separate website storage](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/), so each instance restores its own history.

### Player gestures

- Drag the timeline to preview thumbnails when YouTube provides them. Pull up for the five-frame strip and higher for **Extra fine** seeking in tenths of a second. Release to seek. Rotating cancels an uncommitted seek.
- In Playback settings, set speed from 0.5× to 2× in 0.05× steps. **Remember for this channel** saves the preference locally for up to 200 channel IDs. The switch is available for recorded videos when YouTube supplies a channel ID. Clear local data to remove the preferences.
- Shorts give the next clip priority over the previous one. If the next clip is still loading after a swipe, the player briefly keeps the preview under its controls.
- If the connection drops, the player can use already buffered media. Reconnecting allows a fresh recovery attempt. When a browser does not report network switches, iTube checks whether playback is progressing after a stall. Offline downloads are not supported.

With auto-advance enabled, tap **Auto** on the Short to return to looping. When swiping rapidly through Shorts, iTube prioritizes the direction of travel and delays preparing the opposite neighbor. Safari can still postpone loading.

The player prefers the original audio track for videos and Shorts. Open the gear and select **Audio track** to switch for the current video. The selector appears when the stream exposes multiple tracks. If the original cannot be identified, the stream default stays selected.

To save a channel’s language, choose the track and enable **Remember audio language for this channel**. An unavailable language falls back to the original when identifiable. For captions, expand **Caption preferences** and enable **Remember captions for this channel** before making changes. Enable **Remember quality for this channel** before selecting a resolution on streams with manual quality controls. Safari manages native HLS quality. These optional preferences stay on this device and are separated by profile, with room for 200 channels. Turn off a switch to forget its override.

- Double-tap the left or right side to seek. Additional taps extend the jump. Settings offers 5–60 seconds or Off. Hold the video for temporary 2× playback. Swipe up to request fullscreen.
- Drag the mini-player to move it. Pinch or double-tap to resize it. Drag it to an edge to tuck it away, tap the edge arrow to bring it back, or tap the video to expand.
- Tap the chapter name above the timeline to jump between sections. iTube reads YouTube chapter markers and falls back to timestamps in descriptions. Safari controls native fullscreen, where inline gestures and overlays may be unavailable.

### Comments

Use **Find comments** to match words across authors and text in any order. Search covers only loaded comments and replies. Creator replies have a badge. Expand **More replies** to jump back to the parent or collapse a thread.

Select the preview below the player or the comment icon on a card. You can sort by Top or Newest when provided, expand replies, copy links and tap timestamps during playback. The comment field submits a public top-level comment only when you tap Post. Use the thumbs to rate a comment, or Reply to draft a response and Post public reply to send it. If the comment list omits rating controls, iTube checks the selected comment’s detail view. When YouTube returns no clear confirmation, iTube reads the rating again without repeating the write. If the result is still uncertain, use **Check on YouTube** before trying again. Optional reports distinguish lookup, availability, rejection and confirmation failures without including comment text or IDs.

### Community features

[DeArrow](https://dearrow.ajay.app/) titles are enabled by default. Choose Titles, Thumbnails, Both or Off in **Settings → SponsorBlock and DeArrow**. The video menu and description let you compare with the original. When no suitable community choice exists the original remains visible. Replacement images are opt-in because the thumbnail service receives the full video ID and timestamp.

Under [SponsorBlock](https://sponsor.ajay.app/), expand **Categories & highlights** in **Settings → SponsorBlock and DeArrow** or Playback. Custom mode defaults to automatically skipping sponsors, self-promotion, interaction reminders, intros and outros. Configure Auto, Ask or Off separately by category. Ask for all prompts for enabled categories. Undo replays an automatically skipped segment. Colored markers identify segments, and a highlight button jumps to the community-selected moment when available.

For lookups, both community APIs receive a four-character SHA-256 prefix of the video ID and the requesting IP. Matching happens locally without sending Google credentials. Disable both to stop these requests.

Open **Playback → Segments & most replayed** to inspect colored segments, jump to a replay peak when supplied by YouTube, skip manually or change channel rules. Voting and submitting a segment require separate confirmation. These actions send the full video ID and a persistent random contributor ID for this profile directly to SponsorBlock. Votes send the segment ID and vote in the request URL. Submissions include category, timing and video duration. The contributor ID stays out of backups. Acceptance does not guarantee publication.

## Returning to playback

When the app returns to the foreground, iTube checks whether playback advances. A failed or frozen stream gets one fresh lookup. For on-demand video the player tries to restore the position. A paused video stays paused. If the browser requires a gesture, tap Play.

A playback wait of eight seconds, a startup timeout of 30 seconds or a transient media failure can trigger a fresh stream lookup. A rejected media request can trigger up to two retries. The retry budget resets after 20 seconds of progress. When offline, the player waits for reconnection. A network change checks for progress before interrupting an active stream.

Anonymous session setup and player lookups retry once after a connection failure, HTTP 408, a server error or four seconds without response headers. The second attempt waits up to nine seconds. Account writes are never retried by this mechanism. If native on-demand video stalls after starting, iTube keeps the player attached while looking for a replacement. If playback resumes or you pause, the replacement is discarded. If the lookup fails or takes over 4.5 seconds, iTube tries the previous in-memory stream once at the saved position, provided it has no media error and is outside its expiry window. **Retry** after a playback error restores the current video position even if Safari has reset its playback clock.

## Playback diagnostics

**Settings → Diagnostics → Playback by release** separates average video and Shorts first-frame times and shows the number of samples. These rows use only [compositor callbacks](https://developer.mozilla.org/en-US/docs/Web/API/HTMLVideoElement/requestVideoFrameCallback). They appear after you leave playback. The overall startup average also includes playing-event estimates when a frame callback was unavailable.

The player gear shows time from selection to the first video frame (or the playing event when frame timing is unavailable), stream lookup and video details latency, and buffering count, duration and frequency. The lookup duration includes session setup and may precede selection for prepared streams. Frequency appears after ten seconds of playback.

**Settings → Diagnostics → Playback by release** keeps aggregate measurements for the last five versions on the device, starting with 1.9.0. Close the player to include a session. Version 1.21 adds failed starts, explicit CDN 403 counts and the percentage of automatic retries that reached playback. Browsers can hide HTTP status codes. Version 1.12 adds the average time from selection to the player’s first animation frame, Shorts startup time and recovery counts. These additional measurements stay on device. Average startup is measured from selection. Prepared counts include stream cache hits and player reuse. Image hits count iTube’s own image choices during playback. Dropped frame counts depend on browser support. Clear local data to erase these totals. These additional measurements stay on your device.

**Settings → Privacy and storage → Share playback performance** is off by default and independent of error reports. When enabled before opening a video and still enabled on leaving, the client can send one summary per 30 seconds to `POST /diagnostics`. This includes the app version, preparation flag, timing method, startup and stream lookup times, wait count, total wait time, rounded frequency, player reuse, failure count and image cache hit percentage (when available). Failure counts cover video details, stream resolution, timeouts, HLS and media network failures including failed starts. Summaries also count CDN refusals, retries and successful recoveries. A failed start has no startup time. The image measurement covers iTube’s own avatar and thumbnail caches. Times are rounded to 100 ms. The server logs these as `itube.performance` with the same consent and request limits as error reports. No video or account identifiers are included.

## Optional error reports

**Settings → Privacy and storage → Share error reports** is off by default. This device preference survives reopening and resets on sign-out or clearing local data. Turning it off clears pending reports and stops future delivery. While enabled, iTube keeps the latest unsent report per error code on this device. It retries after temporary errors, on reconnect, on return and at startup. Reports expire after 24 hours and are discarded on the next queue check. A lost acknowledgement can cause duplicate delivery. Expiry times stay local.

After opt-in, the browser sends predefined [error codes](../error-codes.json), app version, standalone mode, online status and page visibility to same-origin `POST /diagnostics`. Media errors can also include playback engine, resume status, paused and seeking flags, media error code and browser readiness and network states. Reports omit raw exceptions, stacks, links, video and account identifiers, credentials and playback positions. Requests omit cookies and referrers. As with other requests, the transport and reverse proxy can still see connection metadata such as IP addresses.

With error sharing enabled, regular videos also report up to 24 [background playback events](../background-steps.json) per transition, including successful transitions. These show the order of pauses, audio session changes and resume attempts. The browser reports the page becoming hidden for both screen lock and app switching. The server also accepts three optional integer offsets in milliseconds, relative to the hidden event handler. A negative `pauseMs` means the pause arrived first. `attemptMs` marks the automatic Play request and `playingMs` marks the subsequent playing event. Missing observations or delays beyond 60 seconds are null. These measure browser events, not audible output or physical button presses. The latest sequence is saved locally until return or player teardown. After an interrupted session, startup may deliver a partial sequence without a final step. The same 24-hour expiry applies.

The server accepts JSON up to 1 KiB with `X-iTube: 1` and explicit consent. It writes accepted reports to standard output as `itube.client_error` or `itube.background` events. Log retention is controlled by the operator. Clients throttle identical error codes for 30 seconds. Each server process accepts up to 60 reports per minute. Reports are unauthenticated, so treat them as untrusted observations.

## Home feed comparison

Home starts with TV. Use Settings → Diagnostics → Compare Home feeds to try mobile and desktop web with the same account. Desktop web is diagnostic only. [YouTube.js documents OAuth support only for TV](https://ytjs.dev/guide/authentication), so either web client may be unavailable. Ordinary refreshes skip this comparison. Mobile web must confirm sign-in, offer pagination, return at least as many regular videos, and improve at least one of Shorts count, topic count or other supported cards without reducing the others. This measures coverage, not recommendation quality. Inconclusive comparisons keep TV. If a later mobile refresh fails, Home falls back to TV. Login and playback stay unchanged.

The decision applies on the next refresh. Counts, overlap and the selected client stay in memory for the active session. No additional feed data is sent to diagnostics.


## Playback recovery

The player opens with the feed image while the stream resolves. Drag the timeline up for fine control and neighboring storyboard frames where available. In fine mode a full-width drag moves at most one minute. While playing in the foreground, iTube also checks for a frozen playback clock without a buffering event. Recovery uses the same retry limit and saved position as a stream error.
