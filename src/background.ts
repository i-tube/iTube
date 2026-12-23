import {
  reportingEnabled,
  saveBackground,
  type BackgroundStep,
  type LockTiming,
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
  let pausedAt: number | undefined;
  let hiddenAt = 0,
    pending = false,
    auto = false;
  function empty(): LockTiming {
    return { pauseMs: null, attemptMs: null, playingMs: null };
  }
  let timing = empty();
  function offset(at = performance.now()) {
    const ms = Math.round(at - hiddenAt);
    return ms <= 60000 ? ms : null;
  }
  let baseline = 0,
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
    pausedAt = undefined;
    pageHidden = false;
  }
  function add(...events: BackgroundStep[]) {
    if (!sequence || sequence.length > 22) return;
    if (!reportingEnabled()) return clear();
    for (const event of events) {
      if (sequence.length < 22) sequence.push(event);
      else sequence[22] = "truncated";
    }
    // Keep storage and serialization off the synchronous play() path.
    if (!pending) {
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (sequence) saveBackground(video, engine(), sequence, false, timing);
      });
    }
  }
  function begin(reason: BackgroundStep, at: number) {
    if (sequence || !reportingEnabled()) return;
    sequence = pageHidden ? ["pagehide"] : [];
    hiddenAt = at;
    timing = empty();
    auto = false;
    if (pausedAt !== undefined && hiddenAt - pausedAt <= 2000) {
      timing.pauseMs = Math.round(pausedAt - hiddenAt);
      sequence.push("pause_before_hide");
    }
    pausedAt = undefined;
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
    saveBackground(video, engine(), sequence, true, timing);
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
  function pause(reason: BackgroundStep, at: number) {
    if (!sequence) pausedAt = at;
    else {
      if (timing.attemptMs === null && timing.pauseMs === null)
        timing.pauseMs = offset(at);
      add("pause", state(), reason);
    }
  }
  function attempt() {
    if (!sequence || sequence.length > 22 || timing.pauseMs === null) return;
    timing.attemptMs = offset();
    auto = timing.attemptMs !== null;
  }
  function cancelAttempt() {
    auto = false;
  }
  function playing() {
    pausedAt = undefined;
    if (sequence && auto && sequence.length < 22) timing.playingMs = offset();
    auto = false;
    add("playing");
  }
  function remotePlay() {
    auto = false;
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
  return {
    attempt,
    cancelAttempt,
    pagehide,
    begin,
    add,
    pause,
    playing,
    progress,
    remotePlay,
    finish,
  };
}
