import pkg from "../package.json" with { type: "json" };
import { codes, validReport } from "../reports.mjs";

import type steps from "../background-steps.json";
export type BackgroundStep = keyof typeof steps;
const queueCodes = [...Object.keys(codes), "background"];
let recording = false;
type Code = keyof typeof codes;
const key = "itube:reportErrors";
const last = new Map<Code, number>();
export function reportingEnabled() {
  try {
    return localStorage.getItem(key) === "true";
  } catch {
    return false;
  }
}
export function setReporting(enabled: boolean) {
  if (enabled) localStorage.setItem(key, "true");
  else {
    localStorage.removeItem(key);
    stop();
    for (const code of queueCodes) localStorage.removeItem(prefix + code);
  }
  last.clear();
}

// Accept only categorical values. Never serialize an exception, URL, track,
// user input, account metadata, wall-clock timestamp or playback position.
export function reportError(
  code: Code,
  media?: HTMLMediaElement,
  resuming = false,
  engine = "",
) {
  if (!reportingEnabled()) return;
  try {
    const now = Date.now();
    if (now - (last.get(code) ?? 0) < 30000) return;
    last.set(code, now);
    saveReport(code, media, resuming, engine);
  } catch {
    /* Reporting must not cause another error. */
  }
}

// Keep one bounded draft through suspension. A new process has no active
// recording, so its startup flush can deliver even an incomplete sequence.
export type LockTiming = {
  pauseMs: number | null;
  attemptMs: number | null;
  playingMs: number | null;
};
export function saveBackground(
  media: HTMLMediaElement,
  engine: string,
  sequence: BackgroundStep[],
  final: boolean,
  timing: LockTiming,
) {
  recording = !final && reportingEnabled();
  saveReport("background", media, false, engine, sequence, timing);
}
function saveReport(
  code: Code | "background",
  media: HTMLMediaElement | undefined,
  resuming: boolean,
  engine: string,
  sequence?: BackgroundStep[],
  timing?: LockTiming,
) {
  if (!reportingEnabled()) return;
  try {
    const body = {
      ...(sequence ? { steps: [...sequence], ...timing } : {}),
      consent: true,
      version: pkg.version,
      code,
      standalone:
        matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
      online: navigator.onLine,
      hidden: document.hidden,
      ...(media
        ? {
            engine:
              engine === "hls.js"
                ? "hls"
                : engine === "Direct tracks"
                  ? "paired"
                  : engine.startsWith("Direct ")
                    ? "file"
                    : engine === "Audio only"
                      ? "audio"
                      : "native",
            resuming,
            paused: media.paused,
            seeking: media.seeking,
            ready: media.readyState,
            network: media.networkState,
            mediaError: media.error?.code ?? 0,
          }
        : {}),
    };
    if (!validReport(body)) return;
    try {
      localStorage.setItem(
        prefix + code,
        JSON.stringify({ expires: Date.now() + 86400000, body }),
      );
    } catch {
      // Storage full: keep best-effort delivery without evicting user data.
      if (sequence && recording) return;
      void post(body).catch(() => {});
      return;
    }
    if (!sequence || !recording) void flush();
  } catch {
    /* Reporting must not cause another error. */
  }
}

// One pending report per code. Timestamps are local expiry data only.
const prefix = "itube:pendingError:";
let sending: AbortController | undefined;
let reconnected = false;
let retryTimer = 0;
let delay = 15000;
function stop() {
  window.dispatchEvent(new Event("itube-reporting-off"));
  recording = false;
  reconnected = false;
  clearTimeout(retryTimer);
  sending?.abort();
  delay = 15000;
}
function post(body: unknown, signal?: AbortSignal) {
  return fetch("/diagnostics", {
    method: "POST",
    headers: { "X-iTube": "1", "Content-Type": "application/json" },
    credentials: "omit",
    mode: "same-origin",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    keepalive: true,
    body: JSON.stringify(body),
    signal,
  });
}
async function flush() {
  if (sending || !reportingEnabled()) return;
  clearTimeout(retryTimer);
  const controller = new AbortController();
  sending = controller;
  let completed = false;
  try {
    for (const code of queueCodes) {
      if (controller.signal.aborted || !reportingEnabled()) return;
      if (recording && code === "background") continue;
      const name = prefix + code;
      const raw = localStorage.getItem(name);
      if (!raw) continue;
      const entry = parseEntry(raw);
      if (
        entry?.expires > Date.now() &&
        entry.body?.code === code &&
        validReport(entry.body)
      ) {
        if (!navigator.onLine) return;
        const timeout = window.setTimeout(() => controller.abort(), 10000);
        const res = await post(entry.body, controller.signal).finally(() =>
          clearTimeout(timeout),
        );
        if (res.status === 408 || res.status === 429 || res.status >= 500)
          return;
      }
      if (localStorage.getItem(name) === raw) localStorage.removeItem(name);
    }
    // A report may have arrived for a code already visited while a POST
    // was in flight. Drain that entry immediately after a successful pass.
    completed = true;
  } catch {
    // A transport failure leaves the unsent entry in storage.
  } finally {
    sending = undefined;
    const retryNow = reconnected || completed;
    reconnected = false;
    try {
      if (
        reportingEnabled() &&
        queueCodes.some(
          (code) =>
            !(recording && code === "background") &&
            localStorage.getItem(prefix + code),
        )
      ) {
        if (navigator.onLine) {
          retryTimer = window.setTimeout(flush, retryNow ? 0 : delay);
          if (!retryNow) delay = Math.min(300000, delay * 2);
        }
      } else delay = 15000;
    } catch {
      /* Storage may be disabled. */
    }
  }
}
function parseEntry(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    // A reconnect can arrive before an earlier failed POST settles.
    if (sending && reportingEnabled()) reconnected = true;
    else void flush();
  });
  window.addEventListener("pageshow", flush);
  window.addEventListener("storage", (e) => {
    if (e.key === key && !reportingEnabled()) stop();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void flush();
  });
  void flush();
}
