import { tr } from "./locale";
import { language } from "./locale";
import { Copy } from "lucide-react";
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
    const link = fromSharedText(input);
    if (link) return link;
  }
}

export function fromSharedText(input: string | null) {
  for (const token of input?.slice(0, 4096).split(/\s+/) ?? []) {
    const word = token.replace(/^[<("'“]+|[>"'”.,!?)]+$/g, "");
    const video = sharedVideo(word);
    if (video) {
      const url = new URL(word);
      const params = url.searchParams;
      const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(
        params.get("t") ||
          params.get("start") ||
          new URLSearchParams(url.hash.slice(1)).get("t") ||
          "",
      );
      const time = match
        ? Number(match[1] || 0) * 3600 +
          Number(match[2] || 0) * 60 +
          Number(match[3] || 0)
        : 0;
      const end = Number(params.get("end"));
      if (Number.isFinite(end) && end > time && end <= 604800)
        video.sectionEnd = end;
      return { video, time: time > 0 && time <= 604800 ? time : undefined };
    }
  }
}
const defaults = {
  theme: "light dark",
  compact: false,
  solid: false,
  historyFirst: false,
  hold: 2,
  pauseShort: false,
};
export function useAppearance() {
  const [prefs, set] = useState(() => read("appearance", defaults));
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("solidUI", !!prefs.solid);
    document.documentElement.style.colorScheme = prefs.theme;
    document.documentElement.classList.toggle("denseFeed", prefs.compact);
    return () => {
      document.documentElement.style.colorScheme = "";
      document.documentElement.classList.remove("denseFeed", "solidUI");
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
        <section>
          <label className="row">
            {tr("Interface language")}
            <select
              aria-label={tr("Interface language")}
              value={language()}
              onChange={(e) => {
                localStorage.setItem("itube:language", e.target.value);
                location.reload();
              }}
            >
              <option value="system">{tr("System")}</option>
              <option value="en">{tr("English")}</option>
              <option value="de">{tr("Deutsch")}</option>
            </select>
          </label>
          <label className="row">
            {tr("Theme")}
            <select
              aria-label={tr("Theme")}
              value={prefs.theme}
              onChange={(e) => change({ theme: e.target.value })}
            >
              <option value="light dark">{tr("System")}</option>
              <option value="dark">{tr("Dark")}</option>
              <option value="light">{tr("Light")}</option>
            </select>
          </label>
          <label className="row">
            {tr("Compact feed")}
            <input
              type="checkbox"
              role="switch"
              checked={prefs.compact}
              onChange={(e) => change({ compact: e.target.checked })}
            />
          </label>
          <label className="row">
            {tr("Reduce transparency")}
            <input
              type="checkbox"
              role="switch"
              checked={!!prefs.solid}
              onChange={(e) => change({ solid: e.target.checked })}
            />
          </label>
          <label className="row">
            {tr("Show History before Shorts")}
            <input
              type="checkbox"
              role="switch"
              checked={prefs.historyFirst}
              onChange={(e) => change({ historyFirst: e.target.checked })}
            />
          </label>
          <label className="row">
            {tr("Hold to pause Shorts")}
            <input
              type="checkbox"
              role="switch"
              checked={!!prefs.pauseShort}
              onChange={(e) => change({ pauseShort: e.target.checked })}
            />
          </label>
          <label className="row">
            {tr("Hold to speed up")}
            <select
              value={prefs.hold}
              onChange={(e) => change({ hold: Number(e.target.value) })}
            >
              {[0, 1.5, 2, 2.5].map((x) => (
                <option key={x} value={x}>
                  {x ? x + "×" : tr("Off")}
                </option>
              ))}
            </select>
          </label>
        </section>
      </>
    ),
    links: <ShortcutGuide />,
  };
}
function ShortcutGuide() {
  const prefix = location.origin + "/#share=";
  const [message, set] = useState("");
  return (
    <>
      <h3>{tr("Apple Shortcuts")}</h3>
      <section>
        <ol>
          <li>
            {tr("Create a shortcut that accepts URLs from the Share Sheet.")}
          </li>
          <li>
            {tr("Add ")}
            <b>{tr("URL Encode")}</b>
            {tr(" with Shortcut Input.")}
          </li>
          <li>
            {tr("Add ")}
            <b>{tr("URL")}</b>
            {tr(". Paste the prefix below and append the encoded input.")}
          </li>
          <li>
            {tr("Finish with ")}
            <b>{tr("Open URLs")}</b>.
          </li>
        </ol>
        <code>{prefix}</code>
        <button
          className="copyPrefix"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(prefix);
              set("Copied");
            } catch {
              set("Press and hold the address to copy it.");
            }
          }}
        >
          <Copy size={18} />
          {tr("Copy prefix")}
        </button>
        {message && <small role="status">{tr(message)}</small>}
      </section>
      <small className="shortcutNote">
        {tr(
          "iOS may open Safari. To stay in iTube, paste a YouTube link into Search.",
        )}
      </small>
    </>
  );
}

export function LockPlayback({
  enabled,
  change,
}: {
  enabled: boolean;
  change: (on: boolean) => void;
}) {
  return (
    <>
      <label className="row">
        {tr("Keep playing when locked")}
        <input
          type="checkbox"
          role="switch"
          checked={enabled}
          onChange={(e) => change(e.target.checked)}
        />
      </label>
      <small>
        {"audioSession" in navigator
          ? tr(
              "Keeps the video stream and requests background audio. Uses video data and may pause other apps. iOS can still suspend playback.",
            )
          : tr(
              "This browser manages background playback automatically and doesn’t support audio session requests.",
            )}
      </small>
    </>
  );
}
