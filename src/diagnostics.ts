import { version } from "../package.json";
import type codes from "../error-codes.json";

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
  else localStorage.removeItem(key);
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
    const body = {
      consent: true,
      version,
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
  } catch {
    /* Reporting must not cause another error. */
  }
}
