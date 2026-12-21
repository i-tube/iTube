import { useEffect, useState } from "react";
import { cache, saveVisits, saveFeeds } from "./navigation";
import { version } from "../package.json";

// Read the server's release independently of the installed shell. A resumed
// Home Screen app can keep the same document even after a worker upgrade.
export function useUpdates(idleHome: boolean) {
  const [available, setAvailable] = useState("");
  const [status, setStatus] = useState("");
  const [dismissed, dismiss] = useState("");
  useEffect(() => {
    let last = 0;
    function resume() {
      if (document.hidden || Date.now() - last < 60000) return;
      last = Date.now();
      void check(false);
    }
    function changed() {
      void check(false);
    }
    resume();
    const timer = window.setInterval(resume, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", resume);
    navigator.serviceWorker?.addEventListener("controllerchange", changed);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      navigator.serviceWorker?.removeEventListener("controllerchange", changed);
    };
  }, []);
  async function check(manual = true) {
    if (manual) setStatus("Checking…");
    try {
      const response = await fetch("/?check-update", {
        method: "HEAD",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      const release = response.headers.get("X-iTube-Version");
      if (!response.ok || !release || !/^\d+\.\d+\.\d+$/.test(release))
        throw Error();
      const newer = release.localeCompare(version, "en", { numeric: true }) > 0;
      setAvailable(newer ? release : "");
      if (manual || newer) setStatus(newer ? "" : "Up to date");
      return newer ? release : "";
    } catch {
      if (manual) setStatus("Couldn’t check for updates. Try again online.");
    }
  }
  // Wait for a quiet Home feed and durable snapshots. A gesture or change of
  // screen during encryption or network revalidation cancels this attempt.
  useEffect(() => {
    if (!idleHome || !available || dismissed === available) return;
    let timer = 0,
      generation = 0,
      touching = false;
    const controller = new AbortController();
    const opts = { passive: true, signal: controller.signal };
    function safe() {
      const page = cache.get("Home/");
      return (
        !document.hidden &&
        !touching &&
        navigator.onLine &&
        !!page &&
        page.items.length <= 120 &&
        (page.layout?.length || 0) <= 120 &&
        !document.querySelector(
          "dialog[open],.grid[aria-busy=true],.pull.refreshing,.newHome,.watch,.mini,input:focus,textarea:focus,[contenteditable=true]:focus",
        ) &&
        !Array.from(document.querySelectorAll("video,audio")).some(
          (el) => el instanceof HTMLMediaElement && !el.paused && !el.muted,
        )
      );
    }
    function schedule(e?: Event) {
      if (e?.type === "pointerdown") touching = true;
      if (
        ["pointerup", "pointercancel", "visibilitychange"].includes(
          e?.type || "",
        )
      )
        touching = false;
      const attempt = ++generation;
      clearTimeout(timer);
      if (document.hidden || touching) return;
      timer = window.setTimeout(async () => {
        if (!safe()) return schedule();
        const release = await check(false);
        if (attempt !== generation || release !== available || !safe()) return;
        const saved = await Promise.all([saveVisits(), saveFeeds()]);
        if (attempt === generation && saved.every(Boolean) && safe())
          location.replace("/?update=" + encodeURIComponent(release));
      }, 30000);
    }
    for (const event of [
      "pointerdown",
      "pointerup",
      "pointercancel",
      "keydown",
      "scroll",
      "visibilitychange",
      "wheel",
      "online",
    ])
      document.addEventListener(event, schedule, { ...opts, capture: true });
    schedule();
    return () => {
      generation++;
      clearTimeout(timer);
      controller.abort();
    };
  }, [available, dismissed, idleHome]);
  // Explicit installation remains available outside the automatic window.
  async function install() {
    // Don't navigate to an uncached URL if connectivity has since dropped.
    const next = await check();
    if (next) location.replace("/?update=" + encodeURIComponent(next));
    else dismiss(available);
  }
  return {
    available,
    status,
    check,
    install,
    prompt: available && dismissed !== available,
    dismiss: () => dismiss(available),
  };
}
