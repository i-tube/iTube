import type { Video } from "./browser";
import { read, type Position } from "./library";
export function estimates(items: Video[]) {
  const presets = read("speedPresets", { regular: 1, long: 1, short: 1 });
  const channels = read<Record<string, number>>("channelSpeeds", {});
  return items.map((v) => {
    const saved = read<Position | null>("pos:" + v.id, null);
    const length =
      saved?.length ||
      (/^([0-9]+:){1,2}[0-9]{2}$/.test(v.duration)
        ? v.duration.split(":").reduce((n, t) => n * 60 + Number(t), 0)
        : 0);
    if (v.live || v.upcoming || !length) {
      return {
        v,
        seconds: 0,
        rate: 0,
        start: 0,
        percent: v.progress,
        local: !!saved,
      };
    }
    const position = saved?.time ?? ((v.progress || 0) * length) / 100;
    const start =
      v.queueStart ?? (position >= 10 && position < length - 10 ? position : 0);
    const speed =
      channels[v.channel] ??
      presets[v.short ? "short" : length >= 1800 ? "long" : "regular"];
    const rate =
      Number.isFinite(speed) && speed >= 0.5 && speed <= 2 ? speed : 1;
    return {
      v,
      seconds: Math.max(0, length - start) / rate,
      rate,
      start,
      percent: saved?.length ? (position * 100) / length : v.progress,
      local: !!saved,
    };
  });
}
