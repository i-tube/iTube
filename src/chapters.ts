export type Chapter = { time: number; title: string };
export function clock(seconds: number) {
  const value = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(value / 3600),
    minutes = Math.floor(value / 60) % 60;
  return (
    (hours ? hours + ":" + String(minutes).padStart(2, "0") : minutes) +
    ":" +
    String(value % 60).padStart(2, "0")
  );
}
export function chapters(
  data: unknown,
  id: string,
  description: string,
): Chapter[] {
  const markers = new Map<number, string>();
  function add(time: number, title: string) {
    if (
      Number.isFinite(time) &&
      time >= 0 &&
      title.trim() &&
      !markers.has(time)
    )
      markers.set(time, title.trim());
  }
  function visit(n: any) {
    if (!n || typeof n !== "object") return;
    if (n.externalVideoId && n.externalVideoId !== id) return;
    if (n.markerType === "MARKER_TYPE_CHAPTERS" && Array.isArray(n.markers)) {
      for (const m of n.markers)
        add(
          Number(m.startMillis) / 1000,
          m.title?.simpleText ||
            m.title?.runs?.map((t: any) => t.text).join("") ||
            "",
        );
      return;
    }
    const chapter = n.chapterRenderer;
    if (chapter)
      add(
        Number(chapter.timeRangeStartMillis) / 1000,
        chapter.title?.simpleText ||
          chapter.title?.runs?.map((t: any) => t.text).join("") ||
          "",
      );
    Object.values(n).forEach(visit);
  }
  visit(data);
  if (!markers.size) {
    for (const line of description.split(/\r?\n/)) {
      const match = line.match(
        /^\s*(?:[-•*▶⏱️]+\s*)?\[?(?:(\d{1,3}):)?(\d{1,3}):([0-5]\d)\]?\s*(?:[-–—•|:]\s*)?(.+)$/u,
      );
      if (!match || (match[1] && Number(match[2]) >= 60)) continue;
      add(
        Number(match[1] || 0) * 3600 + Number(match[2]) * 60 + Number(match[3]),
        match[4],
      );
    }
    if (markers.size < 2) return [];
  }
  return Array.from(markers, ([time, title]) => ({ time, title })).sort(
    (a, b) => a.time - b.time,
  );
}

export type Heat = { time: number; value: number };
export function heatmap(data: any) {
  const points: Heat[] = [];
  function visit(v: any) {
    if (!v || typeof v !== "object" || points.length >= 500) return;
    const node = v.heatMarkerRenderer ?? v.heatMarker ?? v;
    const value =
      node.heatMarkerIntensityScoreNormalized ?? node.intensityScoreNormalized;
    const time = Number(node.timeRangeStartMillis ?? node.startMillis) / 1000;
    if (
      Number.isFinite(time) &&
      time >= 0 &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 1
    ) {
      points.push({ time, value });
      return;
    }
    for (const child of Object.values(v)) visit(child);
  }
  visit(data);
  return points.sort((a, b) => a.time - b.time);
}

export function timestamp(text: string) {
  if (!/^(?:\d{1,3}:)?\d{1,3}:[0-5]\d$/.test(text)) return;
  const parts = text.split(":").map(Number);
  if (parts.length === 3 && parts[1] >= 60) return;
  return parts.reduce((total, x) => total * 60 + x, 0);
}
