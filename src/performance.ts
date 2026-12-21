import { version } from "../package.json";

const preference = "itube:sharePerformance";
export function sharesPerformance() {
  try {
    return localStorage.getItem(preference) === "true";
  } catch {
    return false;
  }
}
export function setPerformanceSharing(value: boolean) {
  if (value) localStorage.setItem(preference, "true");
  else localStorage.removeItem(preference);
}
let lastReport = -Infinity;
function bucket(ms: number) {
  return Math.max(0, Math.min(600000, Math.round(ms / 100) * 100));
}

// One instance per selected video, across stream retries and audio switches.
export class PlaybackMetrics {
  private readonly optedIn = sharesPerformance();
  private waitingSince?: number;
  private totalWait = 0;
  stalls = 0;
  played = 0;
  firstFrame?: number;
  firstPlay?: number;
  apiMs?: number;
  detailsMs?: number;
  prepared = false;
  constructor(readonly selectedAt: number) {}
  frame() {
    this.firstFrame ??= Math.round(performance.now() - this.selectedAt);
  }
  playing() {
    this.firstPlay ??= Math.round(performance.now() - this.selectedAt);
    this.stopWaiting();
  }
  wait() {
    if (
      this.firstPlay === undefined ||
      this.waitingSince !== undefined ||
      document.hidden
    )
      return;
    this.stalls++;
    this.waitingSince = performance.now();
  }
  stopWaiting() {
    this.totalWait = this.waitMs;
    this.waitingSince = undefined;
  }
  get waitMs() {
    return (
      this.totalWait +
      (this.waitingSince === undefined
        ? 0
        : performance.now() - this.waitingSince)
    );
  }
  get perMinute() {
    return this.played >= 10
      ? ((60 * this.stalls) / this.played).toFixed(1)
      : "—";
  }
  finish() {
    this.stopWaiting();
    if (
      !this.optedIn ||
      !sharesPerformance() ||
      performance.now() - lastReport < 30000 ||
      this.firstPlay === undefined ||
      this.apiMs === undefined
    )
      return;
    lastReport = performance.now();
    const body = {
      consent: true,
      version,
      code: "performance",
      prepared: this.prepared,
      timing: this.firstFrame === undefined ? "playing" : "frame",
      startMs: bucket(this.firstFrame ?? this.firstPlay),
      apiMs: bucket(this.apiMs),
      stalls: Math.min(this.stalls, 999),
      waitMs: bucket(this.totalWait),
      stallsPerMinute:
        this.played < 10
          ? null
          : Math.min(999, Math.round((60 * this.stalls) / this.played)),
    };
    void fetch("/diagnostics", {
      method: "POST",
      headers: { "X-iTube": "1", "Content-Type": "application/json" },
      credentials: "omit",
      mode: "same-origin",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      keepalive: true,
      body: JSON.stringify(body),
    }).catch(() => {});
  }
}
