import { useLayoutEffect, useState } from "react";
import { read, store } from "./library";
import { sharedVideo } from "./Search";

export function incoming() {
  const hash = new URLSearchParams(location.hash.slice(1)),
    query = new URLSearchParams(location.search);
  for (const input of [
    hash.get("share"),
    query.get("share"),
    query.get("text"),
  ]) {
    for (const word of input?.slice(0, 4096).split(/\s+/) ?? []) {
      const video = sharedVideo(word);
      if (video) {
        const params = new URL(word).searchParams;
        const match = /^(?:(\d+)h)?(?:(\d+)m)?(\d+)s?$/.exec(
          params.get("t") || params.get("start") || "",
        );
        const time = match
          ? Number(match[1] || 0) * 3600 +
            Number(match[2] || 0) * 60 +
            Number(match[3])
          : 0;
        return { video, time: time > 0 && time <= 604800 ? time : undefined };
      }
    }
  }
}
const defaults = {
  theme: "light dark",
  compact: false,
  historyFirst: false,
  hold: 2,
};
export function useAppearance() {
  const [prefs, set] = useState(() => read("appearance", defaults));
  useLayoutEffect(() => {
    document.documentElement.style.colorScheme = prefs.theme;
    document.documentElement.classList.toggle("denseFeed", prefs.compact);
    return () => {
      document.documentElement.style.colorScheme = "";
      document.documentElement.classList.remove("denseFeed");
    };
  }, [prefs]);
  function change(p: Partial<typeof defaults>) {
    const next = { ...prefs, ...p };
    store("appearance", next);
    set(next);
  }
  return {
    historyFirst: prefs.historyFirst,
    controls: (
      <>
        <details>
          <summary>Appearance and gestures</summary>
          <label className="row">
            Theme
            <select
              aria-label="Theme"
              value={prefs.theme}
              onChange={(e) => change({ theme: e.target.value })}
            >
              <option value="light dark">System</option>
              <option value="dark">Dark</option>
              <option value="light">Light</option>
            </select>
          </label>
          <label className="row">
            Compact feed
            <input
              type="checkbox"
              checked={prefs.compact}
              onChange={(e) => change({ compact: e.target.checked })}
            />
          </label>
          <label className="row">
            Show History before Shorts
            <input
              type="checkbox"
              checked={prefs.historyFirst}
              onChange={(e) => change({ historyFirst: e.target.checked })}
            />
          </label>
          <label className="row">
            Hold to speed up
            <select
              value={prefs.hold}
              onChange={(e) => change({ hold: Number(e.target.value) })}
            >
              {[0, 1.5, 2, 2.5].map((x) => (
                <option key={x} value={x}>
                  {x ? x + "×" : "Off"}
                </option>
              ))}
            </select>
          </label>
        </details>
        <details>
          <summary>Open links from iPhone</summary>
          <p>
            Create an Apple Shortcut that accepts URLs in the Share Sheet. URL
            Encode the input, append it to the address below in a URL action,
            then Open URLs. iOS may open Safari. You can also paste links in
            iTube Search.
          </p>
          <code style={{ userSelect: "text" }}>{location.origin}/#share=</code>
        </details>
      </>
    ),
  };
}
