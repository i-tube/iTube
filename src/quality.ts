import { profileKey } from "./profileStorage";
import { defaults, saveDefaults } from "./channelDefaults";
import type Hls from "hls.js";

export function qualityOptions(hls: Hls) {
  const levels = hls.levels
    .map((l, i) => ({ height: l.height, i }))
    .filter((l) => l.height > 0)
    .sort((a, b) => a.height - b.height);
  const heights = [...new Set(levels.map((l) => l.height))];
  return {
    heights,
    select(value: string) {
      hls.capLevelToPlayerSize = value === "auto";
      const saver = levels.filter((l) => l.height <= 480).at(-1) ?? levels[0];
      const manual =
        value === "high"
          ? levels.at(-1)
          : levels.find((l) => l.height === Number(value));
      hls.autoLevelCapping = value === "save" && saver ? saver.i : -1;
      hls.nextLevel = manual?.i ?? -1;
    },
  };
}

// effectiveType is a speed estimate, not the physical network.
export function networkProfile() {
  const type = (navigator as Navigator & { connection?: { type?: string } })
    .connection?.type;
  return type === "wifi"
    ? "Wi-Fi"
    : type === "cellular"
      ? "Cellular"
      : "Default";
}
export function qualityPreference(channel?: string) {
  const local = defaults(channel).quality?.[networkProfile()];
  if (local) return local;
  try {
    return (
      localStorage.getItem(profileKey("quality:" + networkProfile())) || "auto"
    );
  } catch {
    return "auto";
  }
}
export function rememberQuality(value: string, channel?: string) {
  const quality = defaults(channel).quality;
  if (channel && quality)
    return saveDefaults(channel, {
      quality: { ...quality, [networkProfile()]: value },
    });
  try {
    localStorage.setItem(profileKey("quality:" + networkProfile()), value);
  } catch {}
}
