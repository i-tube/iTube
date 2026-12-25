import de from "./de.json";
export function language() {
  try {
    return localStorage.getItem("itube:language") || "system";
  } catch {
    return "system";
  }
}
export const german =
  language() === "de" ||
  (language() === "system" && /^de(-|$)/i.test(navigator.language));
document.documentElement.lang = german ? "de" : "en";
export function tr(value: string) {
  if (!german || !value) return value;
  const key = value.trim();
  return Object.hasOwn(de, key)
    ? value.replace(key, () => de[key as keyof typeof de])
    : value;
}
export function localStats(value: string) {
  if (!german || !value) return value;
  const units: Record<string, string> = {
    second: "Sek.",
    minute: "Min.",
    hour: "Std.",
    day: "Tag",
    week: "Woche",
    month: "Monat",
    year: "Jahr",
  };
  return value
    .replace(
      /(\d+) (second|minute|hour|day|week|month|year)s? ago/gi,
      (_, n, k) =>
        "vor " +
        n +
        " " +
        units[k.toLowerCase()] +
        (+n === 1 || units[k.toLowerCase()].endsWith(".")
          ? ""
          : k === "week"
            ? "n"
            : "en"),
    )
    .replace(
      /(\d[\d,]*(?:\.\d+)?)([KMB])? (views?|likes?|subscribers?)/gi,
      (_, n, u, k) =>
        Number(n.replaceAll(",", "")).toLocaleString("de-DE") +
        (u
          ? ({ K: " Tsd.", M: " Mio.", B: " Mrd." } as Record<string, string>)[
              u
            ]
          : "") +
        " " +
        (/view/i.test(k)
          ? n === "1" && !u
            ? "Aufruf"
            : "Aufrufe"
          : /like/i.test(k)
            ? "Likes"
            : "Abonnenten"),
    )
    .replace(
      /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}, \d{4}\b/g,
      (s) => new Date(s).toLocaleDateString("de-DE"),
    );
}
