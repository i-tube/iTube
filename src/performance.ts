import { imageStats } from "./imageStats";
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

// Optional browser counters must never interrupt playback or cleanup.
export function quality(el: HTMLVideoElement) {
  try {
    const q = el.getVideoPlaybackQuality?.();
    if (
      q &&
      Number.isSafeInteger(q.totalVideoFrames) &&
      Number.isSafeInteger(q.droppedVideoFrames) &&
      q.droppedVideoFrames >= 0 &&
      q.totalVideoFrames >= q.droppedVideoFrames
    )
      return q;
  } catch {
    /* Some engines expose the method without usable counters. */
  }
}

// One instance per selected video, across stream retries and audio switches.
export class PlaybackMetrics {
  private readonly optedIn = sharesPerformance();
  private waitingSince?: number;
  private totalWait = 0;
  stalls = 0;
  played = 0;
  firstFrame?: number;
  metadataMs?: number;
  firstPlay?: number;
  apiMs?: number;
  streamReadyMs?: number;
  resolved() {
    this.streamReadyMs ??= Math.max(
      0,
      Math.round(performance.now() - this.selectedAt),
    );
  }
  detailsMs?: number;
  prepared = false;
  reused?: "preview" | "short";
  frames = 0;
  dropped = 0;
  private frameBase?: VideoPlaybackQuality;
  startFrames(el: HTMLVideoElement) {
    this.frameBase = quality(el);
  }
  sampleFrames(el: HTMLVideoElement) {
    const q = quality(el);
    if (!q) return;
    const before = this.frameBase;
    this.frameBase = q;
    const reset =
      !before ||
      before.totalVideoFrames > q.totalVideoFrames ||
      before.droppedVideoFrames > q.droppedVideoFrames;
    const frames = q.totalVideoFrames - (reset ? 0 : before.totalVideoFrames);
    const dropped =
      q.droppedVideoFrames - (reset ? 0 : before.droppedVideoFrames);
    if (dropped > frames) return;
    this.frames += frames;
    this.dropped += dropped;
    return { frames, dropped };
  }
  private baseline = { ...imageStats };
  private done = false;
  mountMs?: number;
  denials = 0;
  recovered = 0;
  private retrying = false;
  retry() {
    this.retrying = true;
    this.recoveries++;
  }
  recoveries = 0;
  failures = 0;
  startError = false;
  mounted() {
    this.mountMs ??= Math.max(
      0,
      Math.round(performance.now() - this.selectedAt),
    );
  }
  constructor(
    readonly selectedAt: number,
    readonly short: boolean,
  ) {}
  frame() {
    this.firstFrame ??= Math.round(performance.now() - this.selectedAt);
  }
  playing() {
    if (this.retrying) {
      this.recovered++;
      this.retrying = false;
    }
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
    if (this.done) return;
    this.done = true;
    this.stopWaiting();
    if (this.firstPlay !== undefined || this.startError)
      record(this, this.baseline);
    if (
      !this.optedIn ||
      !sharesPerformance() ||
      performance.now() - lastReport < 30000 ||
      (this.firstPlay === undefined && !this.startError)
    )
      return;
    lastReport = performance.now();
    const { hits, images } = imageCounts(this.baseline);
    const body = {
      denials: Math.min(999, this.denials),
      recoveries: Math.min(999, this.recoveries),
      recovered: Math.min(999, this.recovered),
      failures: Math.min(999, Math.max(Number(this.startError), this.failures)),
      imageHitPercent: images ? Math.round((100 * hits) / images) : null,
      reused: !!this.reused,
      consent: true,
      version,
      code: "performance",
      prepared: this.prepared,
      timing:
        this.firstPlay === undefined
          ? "failed"
          : this.firstFrame === undefined
            ? "playing"
            : "frame",
      startMs:
        this.firstPlay === undefined
          ? null
          : bucket(this.firstFrame ?? this.firstPlay),
      apiMs: this.apiMs === undefined ? null : bucket(this.apiMs),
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

// Bounded local counters only. No account, title, video ID or event timeline.
const key = "itube:releaseStats";
function empty() {
  return {
    version,
    coldStarts: 0,
    coldMs: 0,
    preparedStarts: 0,
    preparedMs: 0,
    plays: 0,
    mount: 0,
    mounts: 0,
    failures: 0,
    recoveries: 0,
    denials: 0,
    recovered: 0,
    failedStarts: 0,
    shorts: 0,
    shortStart: 0,
    videoFrames: 0,
    videoFrameMs: 0,
    slow: 0,
    measured: 0,
    streamMs: 0,
    renderMs: 0,
    metadata: 0,
    decode: 0,
    splitFrames: 0,
    shortFrames: 0,
    shortFrameMs: 0,
    start: 0,
    prepared: 0,
    reused: 0,
    frames: 0,
    dropped: 0,
    stalls: 0,
    wait: 0,
    seconds: 0,
    hits: 0,
    images: 0,
  };
}
export function releases(): ReturnType<typeof empty>[] {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    return rows
      .map((r: any) => ({
        coldStarts: 0,
        coldMs: 0,
        preparedStarts: 0,
        preparedMs: 0,
        mount: 0,
        mounts: 0,
        failures: 0,
        recoveries: 0,
        denials: 0,
        recovered: 0,
        failedStarts: 0,
        shorts: 0,
        shortStart: 0,
        videoFrames: 0,
        videoFrameMs: 0,
        slow: 0,
        measured: 0,
        streamMs: 0,
        renderMs: 0,
        metadata: 0,
        decode: 0,
        splitFrames: 0,
        shortFrames: 0,
        shortFrameMs: 0,
        ...r,
      }))
      .filter(
        (row: any) =>
          typeof row?.version === "string" &&
          Object.keys(empty()).every(
            (k) => k === "version" || Number.isFinite(row[k]),
          ),
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}
function timings(): number[] {
  try {
    const row = JSON.parse(localStorage.getItem("itube:startup") || "null");
    return row?.version === version && Array.isArray(row.values)
      ? row.values.filter(Number.isFinite).slice(-100)
      : [];
  } catch {
    return [];
  }
}
export function startupSummary() {
  const a = timings().sort((x, y) => x - y);
  return a.length
    ? "First frame · median " +
        a[Math.ceil(a.length * 0.5) - 1] +
        " ms · P95 " +
        a[Math.ceil(a.length * 0.95) - 1] +
        " ms · " +
        a.length +
        " starts this version"
    : "";
}
function record(m: PlaybackMetrics, base: typeof imageStats) {
  const rows = releases();
  const row = rows.find((r) => r.version === version) ?? empty();
  row.denials += m.denials;
  row.recovered += m.recovered;
  row.failures += m.failures;
  row.recoveries += m.recoveries;
  if (m.firstPlay === undefined) row.failedStarts++;
  else {
    row.plays++;
    if (m.mountMs !== undefined) {
      row.mount += m.mountMs;
      row.mounts++;
    }
    if (m.short) {
      row.shorts++;
      row.shortStart += m.firstFrame ?? m.firstPlay!;
    }
    // Keep actual compositor callbacks separate from playing-event estimates.
    if (m.firstFrame !== undefined) {
      try {
        localStorage.setItem(
          "itube:startup",
          JSON.stringify({
            version,
            values: [...timings().slice(-99), m.firstFrame],
          }),
        );
      } catch {}
      if (m.streamReadyMs !== undefined) {
        if (
          m.metadataMs !== undefined &&
          m.metadataMs >= m.streamReadyMs &&
          m.metadataMs <= m.firstFrame
        ) {
          row.splitFrames++;
          row.metadata += m.metadataMs - m.streamReadyMs;
          row.decode += m.firstFrame - m.metadataMs;
        }
        row.measured++;
        row.streamMs += m.streamReadyMs;
        row.renderMs += Math.max(0, m.firstFrame - m.streamReadyMs);
        if (m.firstFrame >= 2000) row.slow++;
      }
      if (m.short) {
        row.shortFrames++;
        row.shortFrameMs += m.firstFrame;
      } else {
        row.videoFrames++;
        row.videoFrameMs += m.firstFrame;
      }
    }
    const latency = m.firstFrame ?? m.firstPlay!;
    if (m.prepared) {
      row.preparedStarts++;
      row.preparedMs += latency;
    } else {
      row.coldStarts++;
      row.coldMs += latency;
    }
    row.start += latency;
    row.prepared += Number(m.prepared);
    row.reused += Number(!!m.reused);
    row.frames += m.frames;
    row.dropped += m.dropped;
    row.stalls += m.stalls;
    row.wait += Math.round(m.waitMs);
    row.seconds += m.played;
  }
  const { hits, images } = imageCounts(base);
  row.hits += hits;
  row.images += images;
  try {
    localStorage.setItem(
      key,
      JSON.stringify(
        [row, ...rows.filter((r) => r.version !== version)].slice(0, 5),
      ),
    );
  } catch {}
}

function imageCounts(base: typeof imageStats) {
  const hits =
    imageStats.avatarHits +
    imageStats.thumbnailHits -
    base.avatarHits -
    base.thumbnailHits;

  const images =
    hits +
    imageStats.avatarMisses +
    imageStats.thumbnailMisses -
    base.avatarMisses -
    base.thumbnailMisses;
  return { hits, images };
}
