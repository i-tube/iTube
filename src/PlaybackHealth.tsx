import { FrameCheck, type Result } from "./FrameCheck";
import { useState } from "react";
import { tr } from "./locale";

// One snapshot per read. Native HLS ranges can change between property reads.
export function bufferWindow(media: HTMLMediaElement) {
  try {
    return inspectRanges(media);
  } catch {
    // The media source may be detached during a retry.
    return { ahead: 0, bridge: undefined };
  }
}
function inspectRanges(media: HTMLMediaElement) {
  const at = media.currentTime,
    ranges = media.buffered;
  let ahead = 0,
    edge = -Infinity;
  for (let i = 0; i < ranges.length; i++) {
    const start = ranges.start(i),
      end = ranges.end(i);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end <= start ||
      start < edge
    )
      return { ahead: 0, bridge: undefined };
    if (start <= at) {
      ahead = Math.max(0, end - at);
      edge = end;
    } else {
      if (
        Math.abs(edge - at) <= 0.08 &&
        start - edge <= 0.3 &&
        start - at <= 0.3 &&
        end - start >= 1 &&
        start + 1 < media.duration
      )
        return { ahead, bridge: start + 0.02 };
      break;
    }
  }
  return { ahead, bridge: undefined };
}
type EventName =
  | "System Play"
  | "System Pause"
  | "In-app Play"
  | "In-app Pause"
  | "Playback confirmed"
  | "Recovery confirmed"
  | "Play stalled"
  | "Pause failed"
  | "Play blocked"
  | "Play failed"
  | "Audio drift"
  | "Audio interrupted"
  | "Playing"
  | "Waiting"
  | "Stalled"
  | "Pause"
  | "Seek"
  | "Recovery"
  | "Gap crossed"
  | "Progress resumed"
  | "Offline"
  | "Online"
  | "Media error"
  | "Clock stopped"
  | "Background"
  | "Foreground";
type Frames = { frames: number; dropped: number };
type Sample = { at: number; buffer: number; ready: number; quality?: Frames };
const issueNames: EventName[] = [
  "Waiting",
  "Stalled",
  "Recovery",
  "Gap crossed",
  "Offline",
  "Media error",
  "Clock stopped",
  "Play stalled",
  "Pause failed",
  "Play blocked",
  "Play failed",
  "Audio drift",
  "Audio interrupted",
];
type Reading = Sample & { name: EventName };
type Incident = {
  number: number;
  ms: number;
  trigger: EventName | "Manual snapshot";
  buffer: number;
  ready: number;
  hidden: boolean;
  paused: boolean;
  seeking: boolean;
  offline: boolean;
  prior: Reading[];
  samples: Sample[];
  follow: Reading[];
  repairs: number;
  outcome?: "Clock advanced" | "Pause" | "Seek" | "Background" | "Superseded";
  elapsed?: number;
};
export function playbackHealth() {
  const origin = performance.now();
  const samples: Sample[] = [];
  const events: Reading[] = [];
  const incidents: Incident[] = [];
  let serial = 0;
  const now = () => Math.round(performance.now() - origin);
  let pending: Incident | undefined;
  function finish(outcome: Incident["outcome"]) {
    if (!pending) return;
    pending.outcome = outcome;
    pending.elapsed = now() - pending.ms;
    pending = undefined;
  }
  function mark(media: HTMLMediaElement, trigger: Incident["trigger"]) {
    const { buffer, ready } = capture(media);
    const item: Incident = {
      number: ++serial,
      ms: now(),
      trigger,
      buffer,
      ready,
      hidden: document.hidden,
      paused: media.paused,
      seeking: media.seeking,
      offline: !navigator.onLine,
      prior: events.slice(-5),
      samples: samples.slice(-5),
      follow: [],
      repairs: trigger === "Recovery" ? 1 : 0,
    };
    incidents.push(item);
    if (incidents.length > 6) incidents.shift();
    if (trigger !== "Manual snapshot") pending = item;
    else if (pending && !incidents.includes(pending)) pending = undefined;
  }
  function capture(media: HTMLMediaElement, ahead = bufferWindow(media).ahead) {
    return {
      at: Math.floor((performance.now() - origin) / 1000),
      buffer: Math.round(ahead * 10) / 10,
      ready: media.readyState,
    };
  }
  return {
    checks: [] as Result[],
    samples,
    events,
    incidents,
    bookmark(media: HTMLMediaElement) {
      mark(media, "Manual snapshot");
    },
    progress() {
      finish("Clock advanced");
    },
    clear() {
      incidents.length = 0;
      pending = undefined;
    },
    sample(media: HTMLMediaElement, ahead: number, delta?: Frames) {
      const point: Sample = capture(media, ahead);
      const prior =
        samples.at(-1)?.at === point.at ? samples.pop()?.quality : undefined;
      if (prior || delta?.frames)
        point.quality = {
          frames: (prior?.frames || 0) + (delta?.frames || 0),
          dropped: (prior?.dropped || 0) + (delta?.dropped || 0),
        };
      samples.push(point);
      if (samples.length > 30) samples.shift();
    },
    event(media: HTMLMediaElement, name: EventName) {
      const point = capture(media);
      const prev = events.at(-1);
      if (prev?.name === name && prev.at === point.at) return;
      if (pending && issueNames.includes(name) && now() - pending.ms > 30000)
        finish("Superseded");
      if (pending) {
        pending.follow = [...pending.follow, { ...point, name }].slice(-6);
        if (name === "Recovery") pending.repairs++;
        if (name === "Pause" || name === "Seek" || name === "Background")
          finish(name);
        else if (
          name === "Playback confirmed" ||
          name === "Recovery confirmed" ||
          name === "Progress resumed"
        )
          finish("Clock advanced");
      }
      if (!pending && issueNames.includes(name)) mark(media, name);
      events.push({ ...point, name });
      if (events.length > 24) events.shift();
    },
  };
}
export function PlaybackHealth({
  log,
  version,
  media,
}: {
  log: ReturnType<typeof playbackHealth>;
  version: string;
  media: () => HTMLMediaElement | null;
}) {
  const [message, set] = useState("");
  const [fallback, show] = useState("");
  const [held, hold] =
    useState<Pick<typeof log, "events" | "samples" | "incidents">>();
  const [choice, choose] = useState<number>(0);
  const [revision, refresh] = useState(0);
  const [issues, filter] = useState(false);
  const data = held ?? log;
  const recent = data.incidents.slice().reverse();
  const selected = recent.find((i) => i.number === choice) ?? recent[0];
  const events = data.events.filter(
    (e) => !issues || issueNames.includes(e.name),
  );
  const measured = data.samples.filter((s) => s.quality);
  const frames = measured.reduce((n, s) => n + s.quality!.frames, 0);
  const dropped = measured.reduce((n, s) => n + s.quality!.dropped, 0);
  const low = data.samples.filter((s) => s.buffer < 1).length;
  async function copy(incident?: Incident) {
    const report = JSON.stringify(
      incident
        ? { version, incident }
        : {
            version,
            events: data.events,
            samples: data.samples,
          },
    );
    try {
      await navigator.clipboard.writeText(report);
      set("Report copied");
      show("");
    } catch {
      show(report);
      set("Select and copy the report below");
    }
  }
  return (
    <details className="healthLog">
      <summary>{tr("Playback timeline")}</summary>
      <div className="healthTools">
        <button
          aria-pressed={!!held}
          onClick={() => {
            choose(0);
            hold(
              held
                ? undefined
                : {
                    samples: log.samples.slice(),
                    events: log.events.slice(),
                    incidents: log.incidents.map((i) => ({ ...i })),
                  },
            );
            show("");
            set("");
          }}
        >
          {tr(held ? "Resume updates" : "Freeze readings")}
        </button>
        <button aria-pressed={issues} onClick={() => filter(!issues)}>
          {tr("Issues only")}
        </button>
      </div>
      <FrameCheck media={media} history={log.checks} version={version} ahead={(m)=>bufferWindow(m).ahead} />
      <details className="incidentLog">
        <summary>
          {tr("Interruptions")} · {recent.length}
        </summary>
        <div className="healthTools">
          <button
            disabled={!!held}
            onClick={() => {
              const el = media();
              if (el) {
                log.bookmark(el);
                choose(0);
                refresh(revision + 1);
                set("");
                show("");
              }
            }}
          >
            {tr("Mark now")}
          </button>
          <button
            disabled={!!held || !recent.length}
            onClick={() => {
              log.clear();
              refresh(revision + 1);
              choose(0);
              set("");
              show("");
            }}
          >
            {tr("Clear interruptions")}
          </button>
        </div>
        {selected ? (
          <>
            <select
              aria-label={tr("Recorded interruption")}
              value={selected.number}
              onChange={(e) => {
                choose(Number(e.target.value));
                show("");
                set("");
              }}
            >
              {recent.map((item) => (
                <option key={item.number} value={item.number}>
                  +{(item.ms / 1000).toFixed(2)}s · {tr(item.trigger)}
                </option>
              ))}
            </select>
            <small>
              {[
                tr(selected.hidden ? "Background" : "Foreground"),
                tr(selected.paused ? "Paused" : "Play requested"),
                selected.seeking && tr("Seeking"),
                selected.offline && tr("Offline"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <small>
              {tr("Buffer at onset")} · {selected.buffer}s · {tr("Ready state")}{" "}
              {selected.ready}/4
            </small>
            {selected.trigger !== "Manual snapshot" && (
              <small>
                {tr(selected.outcome ?? "Progress unconfirmed")}
                {selected.elapsed !== undefined &&
                  " · " + selected.elapsed + " ms"}{" "}
                · {tr("Recovery attempts")} {selected.repairs}
              </small>
            )}
            <small>
              {tr("Before")} ·{" "}
              {selected.prior.map((e) => tr(e.name)).join(" → ") || "—"}
            </small>
            {!!selected.follow.length && (
              <small>
                {tr("After")} ·{" "}
                {selected.follow.map((e) => tr(e.name)).join(" → ")}
              </small>
            )}
            <button onClick={() => copy(selected)}>
              {tr("Copy interruption")}
            </button>
          </>
        ) : (
          <small>{tr("No interruptions recorded.")}</small>
        )}
      </details>
      <small>
        {tr("Samples below 1 s of buffer")} · {low} / {data.samples.length}
      </small>
      <small>
        {tr("Recent frame drops")} ·{" "}
        {frames
          ? dropped +
            " / " +
            frames +
            " (" +
            ((100 * dropped) / frames).toFixed(1) +
            "%)"
          : tr("No frame data")}
      </small>
      <small>{tr("Buffer ahead · latest samples, capped at 30 s")}</small>
      <div className="healthBars" aria-hidden="true">
        {data.samples.map((p) => (
          <i
            key={p.at}
            data-drops={!!p.quality?.dropped}
            style={{
              height: Math.max(3, Math.min(100, (p.buffer * 100) / 30)) + "%",
            }}
          />
        ))}
      </div>
      {dropped > 0 && (
        <small>{tr("Orange bars mark samples with dropped frames.")}</small>
      )}
      {issues && !events.length && (
        <small>{tr("No issues in recent events.")}</small>
      )}
      <small>{tr("Elapsed · event · buffer ahead")}</small>
      <ol>
        {events
          .slice()
          .reverse()
          .map(({ name, at, buffer }, i) => (
            <li key={i}>
              <span>+{at}s</span>
              <strong>{tr(name)}</strong>
              <span>{buffer}s</span>
            </li>
          ))}
      </ol>
      <small>
        {tr("Only in this player. No links, titles or account details.")}
      </small>
      <button onClick={() => copy()}>{tr("Copy playback report")}</button>
      <small role="status">{tr(message)}</small>
      {fallback && (
        <textarea
          aria-label={tr("Playback report")}
          readOnly
          value={fallback}
          onFocus={(e) => e.target.select()}
        />
      )}
    </details>
  );
}
