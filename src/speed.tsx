import { tr } from "./locale";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useQuiet } from "./quiet";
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
  short: boolean,
  live: boolean,
  duration: string,
  canAnalyze: boolean,
  showSpeed?: number,
) {
  const [presets, update] = useState(() =>
    read("speedPresets", { regular: 1, long: 1, short: 1 }),
  );
  const [seconds, setSeconds] = useState(() =>
    /^\d+(:\d+){1,2}$/.test(duration)
      ? duration.split(":").reduce((a, b) => a * 60 + Number(b), 0)
      : 0,
  );
  useLayoutEffect(() => {
    const v = media.current!;
    const measure = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) setSeconds(v.duration);
    };
    measure();
    v.addEventListener("durationchange", measure);
    return () => v.removeEventListener("durationchange", measure);
  }, [media]);
  const kind = short ? "short" : seconds >= 1800 ? "long" : "regular";
  const preset = live ? 1 : (showSpeed ?? presets[kind]);
  const quiet = useQuiet(media, canAnalyze && !live && !short);
  const key = /^UC[\w-]{22}$/.test(channel) ? channel : "";
  const [value, set] = useState(() => showSpeed ?? saved(key) ?? preset);
  const [remember, enable] = useState(() => saved(key) !== undefined);
  const manual = useRef(false);
  const speed = useRef(value);
  // Watch metadata can arrive after the stream or after a manual selection.
  useLayoutEffect(() => {
    const rate = saved(key);
    enable(rate !== undefined);
    if (!manual.current) {
      speed.current = showSpeed ?? rate ?? preset;
      set(speed.current);
      media.current!.defaultPlaybackRate = media.current!.playbackRate =
        speed.current;
    }
  }, [key, media, preset, showSpeed]);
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
          {tr("Playback speed ")}
          <strong>{value}×</strong>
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
            {tr("Remember for this channel")}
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
        <details className="presetOptions">
          <summary>{tr("Automatic speeds")}</summary>
          {(["regular", "long", "short"] as const).map((k, i) => (
            <label className="row" key={k}>
              {["Videos under 30 min", "Videos 30 min or longer", "Shorts"][i]}
              <select
                value={presets[k]}
                onChange={(e) => {
                  const next = { ...presets, [k]: Number(e.target.value) };
                  update(next);
                  store("speedPresets", next);
                }}
              >
                {[0.5, 0.75, 1, 1.1, 1.25, 1.5, 1.75, 2].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
          ))}
          <small>
            {tr(
              "Manual and remembered channel speeds take priority. Live streams ignore presets.",
            )}
          </small>
        </details>
        {quiet}
      </section>
    ),
  };
}
