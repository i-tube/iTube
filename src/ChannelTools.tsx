import { tr } from "./locale";
import { useState } from "react";
import { read, store } from "./library";
import { defaults, saveDefaults, validChannel } from "./channelDefaults";

export function age(stats: string) {
  const match = stats.match(
    /(\d+) (second|minute|hour|day|week|month|year)s? ago/i,
  );
  return match
    ? +match[1] *
        (
          {
            second: 1,
            minute: 60,
            hour: 3600,
            day: 86400,
            week: 604800,
            month: 2629800,
            year: 31557600,
          } as Record<string, number>
        )[match[2].toLowerCase()]
    : undefined;
}
export function ChannelTools({
  id,
  name,
  muted,
  mute,
}: {
  id: string;
  name: string;
  muted: boolean;
  mute: (v: boolean) => void;
}) {
  const [audio, set] = useState(() => defaults(id).audio || "");
  const [listen, choose] = useState(() =>
    read<string[]>("listenChannels", []).includes(id),
  );
  const [choices, update] = useState(() =>
    read<
      Record<string, { name: string; alerts?: boolean; favorite?: boolean }>
    >("subscriptions", {}),
  );
  if (!validChannel(id)) return null;
  const languages = new Intl.DisplayNames([document.documentElement.lang], {
    type: "language",
  });
  return (
    <details className="creatorTools">
      <summary>{tr("Channel preferences")}</summary>
      <label className="row">
        {tr("Audio language")}
        <select
          value={audio}
          onChange={(e) => {
            const value = e.target.value;
            if (saveDefaults(id, { audio: value || undefined })) set(value);
          }}
        >
          <option value="">{tr("Original")}</option>
          {[
            ...new Set(
              [
                "en",
                "de",
                "fr",
                "es",
                "it",
                "pt",
                "ja",
                "ko",
                "hi",
                audio,
              ].filter(Boolean),
            ),
          ].map((l) => (
            <option key={l} value={l}>
              {languages.of(/^[a-z]{2,3}(-[a-z]{2})?$/i.test(l) ? l : "und") ||
                l}
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        {tr("Start in audio only")}
        <input
          type="checkbox"
          checked={listen}
          onChange={(e) => {
            const all = read<string[]>("listenChannels", []).filter(
              (x) => x !== id,
            );
            if (e.target.checked) all.push(id);
            store("listenChannels", all.slice(-200));
            choose(e.target.checked);
          }}
        />
      </label>
      {(["favorite", "alerts"] as const).map((k) => (
        <label key={k} className="row">
          {k === "alerts"
            ? tr("New upload alerts in Subscriptions")
            : tr("Favorite in Subscriptions")}
          <input
            type="checkbox"
            checked={!!choices[id]?.[k]}
            onChange={(e) => {
              const next = {
                ...choices,
                [id]: { ...choices[id], name, [k]: e.target.checked },
              };
              store("subscriptions", next);
              update(next);
            }}
          />
        </label>
      ))}
      <label className="row">
        {tr("Hide on Home and Subscriptions")}
        <input
          type="checkbox"
          checked={muted}
          onChange={(e) => mute(e.target.checked)}
        />
      </label>
      <small>
        {tr(
          "Applies on this device. Alerts appear when you visit Subscriptions. Missing languages fall back to the original track.",
        )}
      </small>
    </details>
  );
}
