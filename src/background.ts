import {
  reportingEnabled,
  saveBackground,
  type BackgroundStep,
} from "./diagnostics";

// Keep the event order, never the media position, exception or wall time.
// Hidden covers switching apps as well as locking the device.
export function backgroundTrace(
  video: HTMLMediaElement,
  engine: () => string,
  signal: AbortSignal,
) {
  let sequence: BackgroundStep[] | undefined;
  let pageHidden = false;
  let pausedAt = 0,
    baseline = 0,
    advanced = false;
  const session = (
    navigator as Navigator & {
      audioSession?: Partial<EventTarget> & { state?: string };
    }
  ).audioSession;
  function state(): BackgroundStep {
    if (!session) return "unsupported";
    const value = session.state;
    return value === "active" || value === "inactive" || value === "interrupted"
      ? value
      : "state_unknown";
  }
  function clear() {
    sequence = undefined;
    pausedAt = 0;
    pageHidden = false;
  }
  function add(...events: BackgroundStep[]) {
    if (!sequence || sequence.length > 22) return;
    if (!reportingEnabled()) return clear();
    for (const event of events) {
      if (sequence.length < 22) sequence.push(event);
      else sequence[22] = "truncated";
    }
    saveBackground(video, engine(), sequence, false);
  }
  function begin(reason: BackgroundStep) {
    if (sequence || !reportingEnabled()) return;
    sequence = pageHidden ? ["pagehide"] : [];
    if (pausedAt && Date.now() - pausedAt <= 2000)
      sequence.push("pause_before_hide");
    pausedAt = 0;
    baseline = video.currentTime;
    advanced = false;
    add("hidden", state(), reason);
  }
  function pagehide() {
    if (sequence) add("pagehide");
    else pageHidden = true;
  }
  function finish(detached = false) {
    pageHidden = false;
    if (!sequence) return;
    progress();
    if (!sequence) return;
    sequence.push(
      detached
        ? "detached"
        : video.paused
          ? "returned_paused"
          : "returned_running",
    );
    saveBackground(video, engine(), sequence, true);
    clear();
  }
  function progress() {
    if (
      sequence &&
      !advanced &&
      !video.seeking &&
      video.currentTime > baseline
    ) {
      advanced = true;
      add("advanced");
    }
  }
  function pause(reason: BackgroundStep) {
    if (!sequence) pausedAt = Date.now();
    if (sequence) add("pause", state(), reason);
  }
  function playing() {
    pausedAt = 0;
    add("playing");
  }
  function remotePlay() {
    baseline = video.currentTime;
    advanced = false;
    add("remote_play");
  }
  session?.addEventListener?.(
    "statechange",
    () => {
      if (sequence) add(state());
    },
    { signal },
  );
  window.addEventListener("itube-reporting-off", clear, { signal });
  return { pagehide, begin, add, pause, playing, progress, remotePlay, finish };
}
