import { tr } from "./locale";
import { useEffect, useRef, useState, type RefObject } from "react";
type Capturable = HTMLMediaElement & { captureStream?: () => MediaStream };

// Monitor a copy, never route the player's output through Web Audio.
// Cross-origin tracks may be muted even when captureStream is available.
export function useQuiet(
  media: RefObject<HTMLMediaElement | null>,
  eligible: boolean,
) {
  const [active, toggle] = useState(false);
  const [status, tell] = useState("");
  const stop = useRef<() => void>(() => {});
  useEffect(() => {
    toggle(false);
    tell("");
    return () => stop.current();
  }, [media, eligible]);
  function start() {
    const video = media.current as Capturable;
    let audio: AudioContext | undefined,
      stream: MediaStream | undefined,
      timer = 0;
    let closed = false;
    function restore() {
      if (video.playbackRate === 3)
        video.playbackRate = video.defaultPlaybackRate;
    }
    const controller = new AbortController();
    stop.current = () => {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      controller.abort();
      restore();
      stream?.getTracks().forEach((t) => t.stop());
      if (audio) void audio.close().catch(() => {});
    };
    function unavailable() {
      if (closed) return;
      stop.current();
      toggle(false);
      tell(tr("No readable audio for this stream."));
    }
    try {
      stream = video.captureStream!();
      const track = stream.getAudioTracks()[0];
      if (!track || track.muted) return unavailable();
      audio = new AudioContext();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      audio.createMediaStreamSource(new MediaStream([track])).connect(analyser);
      void audio.resume().catch(unavailable);
      const samples = new Float32Array(analyser.fftSize);
      let loud = false,
        quiet = 0,
        checks = 0;
      function reset() {
        restore();
        quiet = 0;
        loud = false;
        checks = 0;
      }
      for (const name of ["pause", "seeking", "waiting", "emptied"])
        video.addEventListener(name, reset, { signal: controller.signal });
      document.addEventListener("visibilitychange", reset, {
        signal: controller.signal,
      });
      timer = window.setInterval(() => {
        if (track.muted || track.readyState === "ended") return unavailable();
        if (
          document.hidden ||
          video.paused ||
          video.muted ||
          video.seeking ||
          video.readyState < 2 ||
          audio?.state !== "running" ||
          (video.playbackRate !== 3 &&
            video.playbackRate !== video.defaultPlaybackRate)
        )
          return reset();
        analyser.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const x of samples) peak = Math.max(peak, Math.abs(x));
        if (peak > 0.005) {
          loud = true;
          quiet = 0;
          restore();
          return;
        }
        if (!loud) {
          if (++checks > 150) unavailable();
          return;
        }
        if (++quiet === 10) video.playbackRate = 3;
        if (quiet >= 100) reset();
      }, 40);
      toggle(true);
      tell("");
    } catch {
      unavailable();
    }
  }
  if (!eligible) return null;
  if (
    typeof (HTMLMediaElement.prototype as Capturable).captureStream !==
      "function" ||
    typeof AudioContext === "undefined"
  )
    return (
      <small>{tr("Silence skipping is unavailable in this browser.")}</small>
    );
  return (
    <>
      <label className="row">
        {tr("Skip silence")}
        <input
          role="switch"
          type="checkbox"
          checked={active}
          onChange={(e) => {
            if (e.target.checked) start();
            else {
              stop.current();
              toggle(false);
            }
          }}
        />
      </label>
      <small>
        {status ||
          "Fast-forward quiet gaps at 3× in this video while visible. Requires readable audio."}
      </small>
    </>
  );
}
