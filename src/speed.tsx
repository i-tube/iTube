import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { read, store } from "./library";

type Rates = Record<string, number>;
function saved(channel: string) {
  const value = read<Rates>("channelSpeeds", {})[channel];
  return Number.isFinite(value) && value >= 0.5 && value <= 2
    ? value
    : undefined;
}
export function useSpeed(
  media: RefObject<HTMLMediaElement | null>,
  channel: string,
) {
  const key = /^UC[\w-]{22}$/.test(channel) ? channel : "";
  const [value, set] = useState(() => saved(key) ?? 1);
  const [remember, enable] = useState(() => saved(key) !== undefined);
  const manual = useRef(false);
  const speed = useRef(value);
  // Watch metadata can arrive after the stream or after a manual selection.
  useLayoutEffect(() => {
    const rate = saved(key);
    enable(rate !== undefined);
    if (!manual.current) {
      speed.current = rate ?? 1;
      set(speed.current);
      media.current!.defaultPlaybackRate = media.current!.playbackRate =
        speed.current;
    }
  }, [key, media]);
  function persist(rate?: number) {
    if (!key) return;
    const values = read<Rates>("channelSpeeds", {});
    delete values[key];
    if (rate !== undefined) values[key] = rate;
    store(
      "channelSpeeds",
      Object.fromEntries(Object.entries(values).slice(-200)),
    );
  }
  function change(n: number) {
    manual.current = true;
    set(n);
    speed.current = n;
    media.current!.defaultPlaybackRate = media.current!.playbackRate = n;
    if (remember) persist(n);
  }
  return {
    speed,
    controls: (
      <section className="speedControls">
        <label htmlFor="playSpeed" className="row">
          Playback speed <strong>{value}×</strong>
        </label>
        <input
          id="playSpeed"
          type="range"
          min="0.5"
          max="2"
          step="0.05"
          value={value}
          aria-valuetext={value + "×"}
          onChange={(e) => change(Number(e.target.value))}
        />
        <div>
          {[0.5, 1, 1.25, 1.5, 2].map((n) => (
            <button
              key={n}
              aria-pressed={n === value}
              onClick={() => change(n)}
            >
              {n}×
            </button>
          ))}
        </div>
        {key && (
          <label className="row">
            Remember for this channel
            <input
              type="checkbox"
              role="switch"
              checked={remember}
              onChange={(e) => {
                enable(e.target.checked);
                persist(e.target.checked ? value : undefined);
              }}
            />
          </label>
        )}
      </section>
    ),
  };
}
