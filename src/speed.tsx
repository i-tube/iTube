import { clock } from "./chapters";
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
function valid(n: number) {
  return Number.isFinite(n) && n >= 0.5 && n <= 2;
}
function favorites() {
  const values = read<number[]>("speedFavorites", []);
  return Array.isArray(values)
    ? [...new Set(values.filter(valid))].slice(0, 5)
    : [];
}

function RateInfo({
  media,
  value,
  live,
  change,
}: {
  media: RefObject<HTMLMediaElement | null>;
  value: number;
  live: boolean;
  change: (n: number) => void;
}) {
  const [sample, sampleRate] = useState({
    remaining: 0,
    actual: value,
    now: Date.now(),
  });
  const [budget, input] = useState("");
  const [pins, setPins] = useState(favorites);
  const [error, warn] = useState("");
  useLayoutEffect(() => {
    const el = media.current!;
    let second = -1;
    function sync() {
      second = Math.floor(el.currentTime);
      sampleRate({
        remaining: Math.max(0, el.duration - el.currentTime),
        actual: el.playbackRate,
        now: Date.now(),
      });
    }
    const ctrl = new AbortController();
    for (const event of [
      "ratechange",
      "durationchange",
      "seeked",
      "playing",
      "pause",
    ])
      el.addEventListener(event, sync, { signal: ctrl.signal });
    el.addEventListener(
      "timeupdate",
      () => {
        if (Math.floor(el.currentTime) !== second) sync();
      },
      { signal: ctrl.signal },
    );
    sync();
    return () => ctrl.abort();
  }, [media, value]);
  const { actual, remaining, now } = sample;
  const estimate = remaining / actual;
  const fit = Math.max(1, Math.ceil((remaining / (+budget * 60)) * 20) / 20);
  const pinned = pins.includes(value);
  function pin() {
    const next = pinned
      ? pins.filter((n) => n !== value)
      : [...pins, value].sort((a, b) => a - b);
    store("speedFavorites", next);
    const saved = favorites();
    setPins(saved);
    warn(
      JSON.stringify(next) === JSON.stringify(saved)
        ? ""
        : "Couldn’t save favorites",
    );
  }
  return (
    <aside className="rateInfo">
      {actual !== value && (
        <small role="status">
          {tr("Current playback rate")} · {Number(actual.toFixed(2))}×
        </small>
      )}
      {!live && Number.isFinite(estimate) && estimate > 0 && (
        <>
          <small>
            {clock(Math.ceil(estimate))} {tr("left")} · {tr("Finish around")}{" "}
            {new Date(now + estimate * 1000).toLocaleTimeString(
              document.documentElement.lang,
              { hour: "2-digit", minute: "2-digit" },
            )}
          </small>
          {Math.abs(remaining - estimate) >= 1 && (
            <small>
              {clock(Math.round(Math.abs(remaining - estimate)))}{" "}
              {tr(estimate < remaining ? "faster than 1×" : "longer than 1×")}
            </small>
          )}
        </>
      )}
      {!!pins.length && (
        <div className="ratePins">
          {pins.map((n) => (
            <button
              key={n}
              aria-label={tr("Use favorite") + " " + n + "×"}
              aria-pressed={n === value}
              onClick={() => change(n)}
            >
              {n}×
            </button>
          ))}
        </div>
      )}
      <details className="presetOptions">
        <summary>{tr("Favorites and timing")}</summary>
        <button disabled={!pinned && pins.length >= 5} onClick={pin}>
          {tr(pinned ? "Remove favorite" : "Save favorite")} · {value}×
        </button>
        <small>
          {tr(
            "Save up to five speeds per profile. Select a favorite before removing it.",
          )}
        </small>
        {error && <small role="alert">{tr(error)}</small>}
        {!live && Number.isFinite(remaining) && remaining > 0 && (
          <>
            <label>
              {tr("Minutes available")}
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1440}
                value={budget}
                onChange={(e) => input(e.target.value)}
              />
            </label>
            {!!budget &&
              (/^\d+$/.test(budget) && +budget > 0 && +budget <= 1440 ? (
                fit <= 2 ? (
                  <button onClick={() => change(fit)}>
                    {tr("Fit at")} {fit}×
                  </button>
                ) : (
                  <small role="status">{tr("Even 2× needs more time")}</small>
                )
              ) : (
                <small>{tr("Enter 1–1440 minutes")}</small>
              ))}
            <small>
              {tr(
                "Estimates assume continuous playback at one speed. Skips, repeats and chapter speeds can change the finish time.",
              )}
            </small>
          </>
        )}
      </details>
    </aside>
  );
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
  const preset = valid(presets?.[kind]) ? presets[kind] : 1;
  const quiet = useQuiet(media, canAnalyze && !live && !short);
  const key = !live && /^UC[\w-]{22}$/.test(channel) ? channel : "";
  const [manual, setManual] = useState<number>();
  const [channelRate, rememberRate] = useState(() => saved(key));
  const remember = channelRate !== undefined;
  const automatic = live ? 1 : (showSpeed ?? channelRate ?? preset);
  const value = manual ?? automatic;
  const speed = useRef(value);
  const [pitch, keepPitch] = useState(true);
  const [pitchSupport, support] = useState(false);
  const [rejected, reject] = useState(false);
  useLayoutEffect(() => {
    rememberRate(saved(key));
  }, [key]);
  useLayoutEffect(() => {
    const el = media.current!;
    support("preservesPitch" in el);
    if ("preservesPitch" in el) {
      el.preservesPitch = pitch;
      el.dispatchEvent(new Event("itube-pitch"));
    }
  }, [pitch, media]);
  function apply(rate: number) {
    const el = media.current!;
    try {
      if (el.playbackRate !== rate) el.playbackRate = rate;
      if (el.defaultPlaybackRate !== rate) el.defaultPlaybackRate = rate;
      speed.current = rate;
      reject(false);
      return true;
    } catch {
      speed.current = el.playbackRate || 1;
      reject(true);
      return false;
    }
  }
  useLayoutEffect(() => {
    apply(value);
  }, [value, media]);
  function persist(rate?: number) {
    if (!key) return;
    const values = read<Rates>("channelSpeeds", {});
    delete values[key];
    if (rate !== undefined) values[key] = rate;
    store(
      "channelSpeeds",
      Object.fromEntries(Object.entries(values).slice(-200)),
    );
    rememberRate(saved(key));
  }
  function change(n: number) {
    if (!valid(n) || !apply(n)) return;
    setManual(n);
    if (remember) persist(n);
  }
  const reason =
    manual !== undefined
      ? "Manual speed"
      : live
        ? "Live default"
        : showSpeed !== undefined
          ? "Podcast speed"
          : remember
            ? "Channel speed"
            : short
              ? "Shorts preset"
              : kind === "long"
                ? "Long video preset"
                : "Video preset";
  return {
    speed,
    controls: (
      <section className="speedControls">
        <label htmlFor="playSpeed" className="row">
          {tr("Playback speed ")}
          <strong>{value}×</strong>
        </label>
        <div className="rateFine">
          <button
            aria-label={tr("Decrease speed")}
            disabled={value <= 0.5}
            onClick={() =>
              change(Math.max(0.5, Math.round((value - 0.05) * 100) / 100))
            }
          >
            −
          </button>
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
          <button
            aria-label={tr("Increase speed")}
            disabled={value >= 2}
            onClick={() =>
              change(Math.min(2, Math.round((value + 0.05) * 100) / 100))
            }
          >
            +
          </button>
        </div>
        <div className="rateSource">
          <small>{tr(reason)}</small>
          {manual !== undefined && (
            <button onClick={() => setManual(undefined)}>
              {tr("Automatic")} · {automatic}×
            </button>
          )}
        </div>
        {rejected && (
          <small role="alert">{tr("Playback speed unavailable")}</small>
        )}
        <RateInfo media={media} value={value} live={live} change={change} />
        <div className="rateQuick">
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
                persist(e.target.checked ? value : undefined);
              }}
            />
          </label>
        )}
        {pitchSupport && (
          <label className="row">
            {tr("Preserve pitch")}
            <input
              type="checkbox"
              role="switch"
              checked={pitch}
              onChange={(e) => keepPitch(e.target.checked)}
            />
          </label>
        )}
        <details className="presetOptions">
          <summary>{tr("Automatic speeds")}</summary>
          {(["regular", "long", "short"] as const).map((k, i) => (
            <label className="row" key={k}>
              {tr(
                ["Videos under 30 min", "Videos 30 min or longer", "Shorts"][i],
              )}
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
