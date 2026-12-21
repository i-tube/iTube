import { useEffect, useState } from "react";
import { version } from "../package.json";

// Read the server's release independently of the installed shell. A resumed
// Home Screen app can keep the same document even after a worker upgrade.
export function useUpdates() {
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
    document.addEventListener("visibilitychange", resume);
    navigator.serviceWorker?.addEventListener("controllerchange", changed);
    return () => {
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
  // An explicit tap is required, so updates never interrupt a playing video.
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
