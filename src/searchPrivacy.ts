import { profileKey } from "./profileStorage";

export function searchPrefs() {
  try {
    const raw = JSON.parse(
      localStorage.getItem(profileKey("searchPrefs")) || "{}",
    );
    return {
      paused: raw?.paused === true,
      mode: raw?.mode === "local" || raw?.mode === "off" ? raw.mode : "online",
    };
  } catch {
    return { paused: true, mode: "off" };
  }
}

// Keep browser Back working, but only restore queries retained by this profile.
export function retainedTerms() {
  try {
    if (searchPrefs().paused) return new Set<string>();
    const terms = JSON.parse(
      localStorage.getItem(profileKey("search")) || "[]",
    );
    return new Set<string>(Array.isArray(terms) ? terms : []);
  } catch {
    return new Set<string>();
  }
}
export const foldTerm = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();
export function withProtocol(text: string) {
  return text.replace(
    /(^|[\s<("'“])((?:(?:www|music|m)\.)?youtube\.com\/|youtu\.be\/|(?:www\.)?youtube-nocookie\.com\/)/gi,
    "$1https://$2",
  );
}
