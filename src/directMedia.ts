import { health, formatScore } from "./reliability";
import { qualityPreference } from "./quality";

type Format = {
  itag?: number;
  url?: string;
  mime_type: string;
  has_audio: boolean;
  has_video: boolean;
  bitrate: number;
  content_length?: number;
  width?: number;
  height?: number;
  fps?: number;
  is_original?: boolean;
  is_drc?: boolean;
  language?: string | null;
  audio_track?: { display_name: string; id: string; audio_is_default: boolean };
};
export function cdnUrl(value?: string) {
  if (!value) return;
  try {
    const url = new URL(value);
    if (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      url.hostname.endsWith(".googlevideo.com")
    )
      return url.href;
  } catch {
    /* Ignore malformed optional formats. */
  }
}

// WebKit can synchronously probe the decoder on every canPlayType call.
// Cache the exact MIME and codec string, never a URL or the media element.
const support = new Map<string, CanPlayTypeResult>();
export function supportsMedia(
  probe: HTMLMediaElement,
  type = "application/vnd.apple.mpegurl",
) {
  const known = support.get(type);
  if (known !== undefined) return known;
  const result = probe.canPlayType(type);
  if (support.size >= 128) support.delete(support.keys().next().value!);
  support.set(type, result);
  return result;
}
export function iosPlayback() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

// Signed URLs change on every lookup. Keep only the format identity for
// this playback attempt so retries can exclude a failed track.
function identity(f: Format) {
  return [f.itag, f.mime_type, f.height, f.width, f.audio_track?.id].join("/");
}

export function selectFile(
  formats: Format[],
  manifest?: string,
  channel?: string,
  excluded?: ReadonlySet<string>,
) {
  const probe = document.createElement("video");
  const hls = supportsMedia(probe);
  // Chromium can answer "maybe" yet fail to demux YouTube HLS. Keep
  // Apple's native path for Safari, Home Screen and embedded WebKit.
  const scores = health();
  const ios = iosPlayback();
  const native =
    manifest &&
    (hls === "probably" ||
      (hls &&
        (ios ||
          navigator.vendor === "Apple Computer, Inc." ||
          "webkitSetPresentationMode" in probe)));
  if (native && (ios || formatScore("Native HLS", scores) >= 0)) return;
  const playable = formats.filter(
    (f) => cdnUrl(f.url) && supportsMedia(probe, f.mime_type),
  );
  const audio = playable
    .filter((f) => f.has_audio && !f.has_video)
    .sort(
      (a, b) =>
        Number(!!b.is_original) - Number(!!a.is_original) ||
        Number(!!a.is_drc) - Number(!!b.is_drc) ||
        Number(!!b.audio_track?.audio_is_default) -
          Number(!!a.audio_track?.audio_is_default) ||
        Number(b.mime_type.startsWith("audio/mp4")) -
          Number(a.mime_type.startsWith("audio/mp4")) ||
        b.bitrate - a.bitrate,
    );
  const allTracks = audio.map((f) => ({
    key: identity(f),
    name: f.audio_track?.display_name || f.language || "Audio",
    language: f.language || f.audio_track?.id?.split(".")[0] || "",
    url: f.url!,
  }));
  const tracks = allTracks
    .filter((t) => !excluded?.has(t.key))
    .filter(
      (t, i, all) =>
        all.findIndex((x) => x.language === t.language && x.name === t.name) ===
        i,
    );
  // Never silently substitute a dub when the original track fails.
  const singleLanguage = allTracks.every(
    (t) => t.name === allTracks[0].name && t.language === allTracks[0].language,
  );
  const complete = allTracks.every((t) =>
    tracks.some((x) => x.language === t.language && x.name === t.name),
  );
  // On WebKitGTK/WPE without native HLS, WebM can begin playing
  // progressively where the MP4 pipeline waits for most of a Short.
  const preferWebM =
    !hls && supportsMedia(probe, 'video/webm; codecs="vp9"') === "probably";
  const candidates = playable
    .filter(
      (f) =>
        f.has_video &&
        !excluded?.has(identity(f)) &&
        (f.has_audio ? singleLanguage : complete && tracks.length > 0) &&
        f.height &&
        f.width,
    )
    .map((f) => ({
      key: identity(f),
      height: Math.min(f.height!, f.width!),
      fps: f.fps,
      bytes: f.content_length,
      url: f.url!,
      combined: f.has_audio,
      format:
        (f.has_audio ? "Combined " : "Paired ") +
        (f.mime_type.includes("webm") ? "WebM" : "MP4"),
      preferred: preferWebM
        ? f.mime_type.includes("vp9")
        : f.mime_type.includes("avc1"),
    }))
    .sort(
      (a, b) =>
        a.height - b.height ||
        Math.min(0, formatScore(b.format, scores)) -
          Math.min(0, formatScore(a.format, scores)) ||
        Number(b.combined) - Number(a.combined) ||
        formatScore(b.format, scores) - formatScore(a.format, scores) ||
        Number(b.preferred) - Number(a.preferred),
    );
  // One media element keeps audio and video on the same iOS clock.
  // Never silently replace a chosen language with a single-track dub.
  const pool =
    ios && candidates.some((f) => f.combined)
      ? candidates.filter((f) => f.combined)
      : candidates;
  const variants = pool.filter(
    (f, i, all) => !i || f.height !== all[i - 1].height,
  );
  if (!variants.length) return;
  const pref = qualityPreference(channel);
  const limit =
    pref === "high" ? 1080 : pref === "save" ? 480 : Number(pref) || 720;
  const selected =
    variants.filter((f) => f.height <= limit).at(-1) ?? variants[0];
  if (
    native &&
    formatScore(selected.format, scores) <= formatScore("Native HLS", scores)
  )
    return;
  // Retain one browser-supported alternative at the same resolution.
  // Never trade the selected audio track for a muxed file on retry.
  const alternate = candidates.find(
    (f) =>
      f.height === selected.height &&
      f.combined === selected.combined &&
      f.format !== selected.format &&
      f.url !== selected.url,
  );
  return { variants, selected, tracks, alternate };
}

const companions = new WeakMap<HTMLMediaElement, HTMLAudioElement>();
export const pairedClock = (video: HTMLMediaElement) => companions.get(video);

// Native media elements can read the CDN directly without exposing bytes
// to scripts. The visible video remains the clock and owns all user controls.
export function pairAudio(
  video: HTMLMediaElement,
  url: string,
  signal: AbortSignal,
  fail: (element: HTMLAudioElement) => void,
  issue: (
    code: "audio_paused" | "audio_stall" | "audio_drift" | "audio_blocked",
    audio: HTMLAudioElement,
  ) => void = () => {},
  advancing?: () => void,
  preserveSpeech = false,
) {
  const audio = new Audio();
  if (!signal.aborted) {
    companions.set(video, audio);
    signal.addEventListener(
      "abort",
      () => {
        if (companions.get(video) === audio) companions.delete(video);
      },
      { once: true },
    );
  }
  const opts = { signal };
  let active = false;
  let generation = 0;
  let previousAudio = 0,
    stagnant = 0,
    repairs = 0,
    stable = 0;
  let lastCorrection = -Infinity;
  let aligned = false;
  let requestedTime: number | undefined;
  let pictureRepair: number | undefined;
  function syncPitch() {
    if ("preservesPitch" in video && "preservesPitch" in audio)
      audio.preservesPitch = video.preservesPitch;
  }
  syncPitch();
  video.addEventListener("itube-pitch", syncPitch, opts);
  let lastTime = video.currentTime;
  function volume() {
    audio.muted = video.muted;
    audio.volume = video.volume;
  }
  function pause() {
    generation++;
    active = false;
    aligned = false;
    stagnant = stable = 0;
    audio.pause();
  }
  function sync(force = false) {
    if (signal.aborted || audio.readyState < 1) return;
    // A late metadata event or a restart after waiting must never advance
    // speech to the frame that happens to be visible when audio is ready.
    if (preserveSpeech) {
      if (requestedTime !== undefined) {
        if (Math.abs(audio.currentTime - requestedTime) > 0.01)
          audio.currentTime = requestedTime;
        requestedTime = undefined;
      }
      if (audio.playbackRate !== video.playbackRate)
        audio.playbackRate = video.playbackRate;
      return;
    }
    let drift = video.currentTime - audio.currentTime;
    // Once the companion has actually played in sync, advancing its
    // clock to catch up with the picture would discard unheard words.
    if (!force && aligned && drift > 0.35 && !document.hidden) return;
    // Small clock differences are common with separate media elements.
    // Seeking backwards replays speech and can empty WebKit's audio buffer.
    // Align immediately on explicit starts and seeks, otherwise let two
    // advancing clocks converge without resetting the audio decoder.
    if (
      Math.abs(drift) > (force ? 0.16 : 0.35) &&
      (force || performance.now() - lastCorrection >= 1200)
    ) {
      if (!force) issue("audio_drift", audio);
      audio.currentTime = video.currentTime;
      lastCorrection = performance.now();
      drift = 0;
    }
    const rate = video.playbackRate;
    const correction = Math.abs(drift) > 0.055 ? Math.sign(drift) * 0.04 : 0;
    const target = rate * (1 + correction);
    // Reassigning an unchanged rate can still disturb native playback.
    if (Math.abs(audio.playbackRate - target) > 0.0001)
      audio.playbackRate = target;
  }
  function play() {
    if (
      active ||
      signal.aborted ||
      video.paused ||
      video.seeking ||
      video.ended
    )
      return;
    // After holding runaway audio, wait for the picture to catch up.
    // Restarting it on every frame would chop speech into short bursts.
    if (
      preserveSpeech &&
      requestedTime === undefined &&
      audio.currentTime - video.currentTime > 0.16
    )
      return;
    active = true;
    volume();
    sync(true);
    previousAudio = audio.currentTime;
    const attempt = generation;
    void audio.play().catch((e) => {
      if (
        attempt !== generation ||
        !active ||
        signal.aborted ||
        e.name === "AbortError"
      )
        return;
      if (e.name === "NotAllowedError") {
        issue("audio_blocked", audio);
        video.pause();
      } else fail(audio);
    });
  }
  video.addEventListener(
    "seeking",
    () => {
      // The rewind below is a picture correction, not a scrub or loop.
      if (
        preserveSpeech &&
        (pictureRepair === undefined ||
          Math.abs(video.currentTime - pictureRepair) > 0.1)
      )
        requestedTime = video.currentTime;
      pause();
    },
    opts,
  );
  for (const name of ["pause", "waiting", "ended", "emptied"])
    video.addEventListener(name, pause, opts);
  video.addEventListener("playing", play, opts);
  video.addEventListener(
    "seeked",
    () => {
      pictureRepair = undefined;
      lastTime = video.currentTime;
      if (video.readyState >= 3) play();
    },
    opts,
  );
  video.addEventListener("volumechange", volume, opts);
  video.addEventListener("ratechange", () => sync(), opts);
  video.addEventListener(
    "timeupdate",
    () => {
      // Never pull audio back to a stationary video clock. Measure the
      // companion before correcting drift so a seek cannot mask a stall.
      if (
        active &&
        !video.paused &&
        !video.seeking &&
        video.currentTime > lastTime
      ) {
        const advanced = audio.currentTime > previousAudio;
        const elapsed = Math.min(
          0.5,
          (video.currentTime - lastTime) / video.playbackRate,
        );
        const lag = video.currentTime - audio.currentTime;
        if (
          (aligned || preserveSpeech) &&
          !document.hidden &&
          !audio.seeking &&
          lag > 0.35 &&
          audio.readyState >= 1 &&
          audio.currentTime >= previousAudio
        ) {
          const heard = audio.currentTime;
          issue(
            audio.paused
              ? "audio_paused"
              : advanced
                ? "audio_drift"
                : "audio_stall",
            audio,
          );
          pause();
          // Bound repeated stalls until both tracks have played stably.
          // A seeked event normally restarts the pair. The timeupdate
          // fallback below also covers WebKit's missing playing event.
          lastTime = heard;
          if (preserveSpeech) pictureRepair = heard;
          video.currentTime = heard;
          if (++repairs > 2) return fail(audio);
          if (!video.seeking && video.readyState >= 3) play();
          return;
        }
        if (advanced && !audio.seeking && Math.abs(lag) < 0.16) aligned = true;
        if (!document.hidden && (audio.paused || !advanced)) {
          stable = 0;
          stagnant += elapsed;
          if (stagnant >= (audio.paused ? 0.35 : 2)) {
            issue(audio.paused ? "audio_paused" : "audio_stall", audio);
            pause();
            if (++repairs <= 2) play();
            else fail(audio);
          }
        } else if (advanced && !audio.seeking) {
          stagnant = 0;
          stable += elapsed;
          if (
            stable >= 1 &&
            Math.abs(video.currentTime - audio.currentTime) < 0.25
          )
            advancing?.();
          if (stable >= 10) repairs = 0;
          sync();
        }
        previousAudio = audio.currentTime;
      }
      // WebKit can resume its clock at HAVE_CURRENT_DATA after seeking
      // without another playing event. Never infer progress from a seek.
      else if (!active && video.currentTime > lastTime && video.readyState >= 2)
        play();
      lastTime = video.currentTime;
    },
    opts,
  );
  audio.addEventListener(
    "timeupdate",
    () => {
      // A frozen video may emit no events at all. Hold the companion until
      // the video moves again instead of replaying the same syllable.
      if (
        active &&
        !document.hidden &&
        !video.seeking &&
        !audio.seeking &&
        audio.currentTime - video.currentTime >
          Math.max(0.7, video.playbackRate * 0.7)
      ) {
        issue("audio_drift", audio);
        lastTime = video.currentTime;
        pause();
      }
    },
    opts,
  );
  audio.addEventListener("loadedmetadata", () => sync(true), opts);
  audio.addEventListener("error", () => fail(audio), opts);
  signal.addEventListener(
    "abort",
    () => {
      pause();
      audio.removeAttribute("src");
      audio.load();
    },
    { once: true },
  );
  function select(src: string) {
    pause();
    volume();
    repairs = 0;
    if (preserveSpeech) requestedTime = video.currentTime;
    audio.preload = "auto";
    audio.src = src;
    if (video.readyState >= 3) play();
  }
  select(url);
  return select;
}
