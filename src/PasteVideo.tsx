import { ClipboardPaste, ListPlus, Play } from "lucide-react";
import { useRef, useState } from "react";
import type { Video } from "./browser";
import { clock } from "./chapters";
import { Sheet, Thumbnail } from "./library";
import { cache } from "./navigation";
import { fromSharedText } from "./Preferences";

type Action = (video: Video, time?: number) => void;
type Paste =
  | NonNullable<ReturnType<typeof fromSharedText>>
  | "manual"
  | "invalid";

function preview(text: string): Paste {
  const link = fromSharedText(text);
  if (!link) return "invalid";
  // A copied title may contain private message text. Only reuse titles
  // already loaded by this profile, never a search or a clipboard label.
  for (const page of cache.values()) {
    const item = page.items.find(
      (v) => v.id === link.video.id && !!v.short === !!link.video.short,
    );
    if (item?.title)
      return { ...link, video: { ...item, short: link.video.short } };
  }
  link.video.title = link.video.short ? "YouTube Short" : "YouTube video";
  return link;
}

export function usePasteVideo(play: Action, enqueue: Action) {
  const [paste, set] = useState<Paste>();
  const pending = useRef(false);
  async function readClipboard(event: React.MouseEvent<HTMLButtonElement>) {
    if (pending.current) return;
    const button = event.currentTarget;
    pending.current = true;
    try {
      // WebKit requires this call directly in the user's tap handler.
      const text = await navigator.clipboard.readText();
      if (button.isConnected) set(preview(text));
    } catch {
      if (button.isConnected) set("manual");
    } finally {
      pending.current = false;
    }
  }
  const link = typeof paste === "object" ? paste : undefined;
  function choose(action: Action) {
    if (!link) return;
    set(undefined);
    action(link.video, link.time);
  }
  return {
    active: !!paste,
    button: (
      <button
        aria-label="Paste YouTube link"
        title="Paste YouTube link"
        onClick={readClipboard}
      >
        <ClipboardPaste size={22} />
      </button>
    ),
    sheet: paste && (
      <Sheet title="Paste YouTube link" close={() => set(undefined)}>
        <div className="pasteVideo">
          {link ? (
            <>
              <div className="pastePreview">
                <div className="thumb">
                  <Thumbnail
                    id={link.video.id}
                    short={link.video.short}
                    priority
                  />
                </div>
                <div>
                  <strong>{link.video.title}</strong>
                  <small>
                    {link.time
                      ? "Start at " + clock(link.time)
                      : "youtu.be/" + link.video.id}
                  </small>
                </div>
              </div>
              <div className="pasteChoices">
                <button onClick={() => choose(play)}>
                  <Play size={18} fill="currentColor" />
                  Play now
                </button>
                <button onClick={() => choose(enqueue)}>
                  <ListPlus size={21} />
                  Add to queue
                </button>
              </div>
              {link.video.short && (
                <small>Queued Shorts play once in the regular player.</small>
              )}
            </>
          ) : (
            <>
              <p role="status">
                {paste === "manual"
                  ? "Clipboard unavailable. Touch and hold the field to paste a link."
                  : "No YouTube link found. Paste a video, Short or live link below."}
              </p>
              <input
                type="url"
                aria-label="YouTube link"
                placeholder="Paste YouTube link"
                value=""
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                onPaste={(e) => {
                  e.preventDefault();
                  set(preview(e.clipboardData.getData("text/plain")));
                }}
                onChange={(e) => set(preview(e.currentTarget.value))}
              />
            </>
          )}
        </div>
      </Sheet>
    ),
  };
}
