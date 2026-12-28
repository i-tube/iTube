import { useState } from "react";
import { tr } from "./locale";

// One snapshot per read. Native HLS ranges can change between property reads.
export function bufferWindow(media: HTMLMediaElement) {
  const at = media.currentTime,
    ranges = media.buffered;
  let ahead = 0,
    edge = -Infinity;
  for (let i = 0; i < ranges.length; i++) {
    const start = ranges.start(i),
      end = ranges.end(i);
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
type Sample = { at: number; buffer: number; ready: number };
export function playbackHealth() {
  const origin = performance.now();
  const samples: Sample[] = [];
  const events: (Sample & { name: EventName })[] = [];
  function capture(media: HTMLMediaElement, ahead = bufferWindow(media).ahead) {
    return {
      at: Math.floor((performance.now() - origin) / 1000),
      buffer: Math.round(ahead * 10) / 10,
      ready: media.readyState,
    };
  }
  return {
    samples,
    events,
    sample(media: HTMLMediaElement, ahead: number) {
      const point = capture(media, ahead);
      if (samples.at(-1)?.at === point.at) samples.pop();
      samples.push(point);
      if (samples.length > 30) samples.shift();
    },
    event(media: HTMLMediaElement, name: EventName) {
      const point = capture(media);
      const prev = events.at(-1);
      if (prev?.name === name && prev.at === point.at) return;
      events.push({ ...point, name });
      if (events.length > 24) events.shift();
    },
  };
}
export function PlaybackHealth({
  log,
  version,
}: {
  log: ReturnType<typeof playbackHealth>;
  version: string;
}) {
  const [message, set] = useState("");
  const [fallback, show] = useState("");
  async function copy() {
    const report = JSON.stringify({
      version,
      events: log.events,
      samples: log.samples,
    });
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
      <small>{tr("Buffer ahead · latest samples, capped at 30 s")}</small>
      <div className="healthBars" aria-hidden="true">
        {log.samples.map((p) => (
          <i
            key={p.at}
            style={{
              height: Math.max(3, Math.min(100, (p.buffer * 100) / 30)) + "%",
            }}
          />
        ))}
      </div>
      <small>{tr("Elapsed · event · buffer ahead")}</small>
      <ol>
        {log.events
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
      <button onClick={copy}>{tr("Copy playback report")}</button>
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
