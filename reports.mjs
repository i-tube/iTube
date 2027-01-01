import steps from "./background-steps.json" with { type: "json" };
import codes from "./error-codes.json" with { type: "json" };
export { codes };
const base = ["consent", "version", "code", "standalone", "online", "hidden"];
const playback = [
  "engine",
  "resuming",
  "paused",
  "seeking",
  "ready",
  "network",
  "mediaError",
];
function validPerformance(data) {
  const keys = [
    "consent",
    "version",
    "code",
    "prepared",
    "timing",
    "startMs",
    "apiMs",
    "stalls",
    "waitMs",
    "stallsPerMinute",
  ];
  const count = (n) => Number.isInteger(n) && n >= 0 && n <= 999;
  const extended = Object.hasOwn(data, "denials");
  if (extended) {
    keys.push("denials", "recoveries", "recovered");
    if (
      ![data.denials, data.recoveries, data.recovered, data.failures].every(
        count,
      ) ||
      data.recovered > data.recoveries
    )
      return false;
  }
  const failed =
    extended &&
    data.timing === "failed" &&
    data.failures > 0 &&
    data.startMs === null;
  // Accept summaries from older tabs during a rolling update.
  if (Object.hasOwn(data, "failures")) {
    keys.push("failures", "imageHitPercent", "reused");
    if (
      !count(data.failures) ||
      typeof data.reused !== "boolean" ||
      !(
        data.imageHitPercent === null ||
        (count(data.imageHitPercent) && data.imageHitPercent <= 100)
      )
    )
      return false;
  }
  return (
    Object.keys(data).length === keys.length &&
    keys.every((k) => Object.hasOwn(data, k)) &&
    typeof data.prepared === "boolean" &&
    (failed || ["playing", "frame"].includes(data.timing)) &&
    [
      failed ? 0 : data.startMs,
      extended && data.apiMs === null ? 0 : data.apiMs,
      data.waitMs,
    ].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 600000 && n % 100 === 0,
    ) &&
    count(data.stalls) &&
    (data.stallsPerMinute === null || count(data.stallsPerMinute))
  );
}
export function validReport(data) {
  if (
    !data ||
    data.consent !== true ||
    typeof data.version !== "string" ||
    !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(data.version) ||
    typeof data.code !== "string" ||
    (data.code !== "background" &&
      data.code !== "performance" &&
      !Object.hasOwn(codes, data.code))
  )
    return false;
  if (data.code === "performance") return validPerformance(data);
  const media = Object.hasOwn(data, "engine");
  const keys = media ? [...base, ...playback] : base;
  if (data.code === "background") {
    if (
      !media ||
      !Array.isArray(data.steps) ||
      data.steps.length < 1 ||
      data.steps.length > 24 ||
      !data.steps.every(
        (step) => typeof step === "string" && Object.hasOwn(steps, step),
      )
    )
      return false;
    keys.push("steps");
    // Previously installed clients do not include relative event times.
    if (Object.hasOwn(data, "pauseMs")) {
      const { pauseMs, attemptMs, playingMs } = data;
      const offset = (value, min) =>
        value === null ||
        (Number.isInteger(value) && value >= min && value <= 60000);
      if (
        !offset(pauseMs, -2000) ||
        !offset(attemptMs, 0) ||
        !offset(playingMs, 0) ||
        (attemptMs !== null &&
          (pauseMs === null ||
            pauseMs > attemptMs ||
            !data.steps.includes("attempt"))) ||
        (playingMs !== null &&
          (attemptMs === null ||
            attemptMs > playingMs ||
            !data.steps.includes("playing")))
      )
        return false;
      keys.push("pauseMs", "attemptMs", "playingMs");
    }
  }
  if (
    Object.keys(data).length !== keys.length ||
    !keys.every((k) => Object.hasOwn(data, k))
  )
    return false;
  const flags = media
    ? ["standalone", "online", "hidden", "resuming", "paused", "seeking"]
    : ["standalone", "online", "hidden"];
  if (!flags.every((k) => typeof data[k] === "boolean")) return false;
  const bounded = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  return (
    !media ||
    (["hls", "native", "audio", "file", "paired"].includes(data.engine) &&
      bounded(data.ready, 4) &&
      bounded(data.network, 3) &&
      bounded(data.mediaError, 4))
  );
}
