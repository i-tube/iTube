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
