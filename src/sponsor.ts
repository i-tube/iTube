export type SkipMode = "Auto" | "Ask" | "Off";
export type Segment = { start: number; end: number };
type Match = {
  videoID: string;
  segments: { category: string; actionType: string; segment: number[] }[];
};
// Match locally within the prefix bucket. Never send the video ID or YouTube credentials.
export async function sponsors(
  id: string,
  signal: AbortSignal,
): Promise<Segment[]> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id)),
  );
  const prefix = [...digest.slice(0, 2)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  const result = await fetch(
    "https://sponsor.ajay.app/api/skipSegments/" + prefix + "?category=sponsor",
    {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    },
  );
  if (result.status === 404) return [];
  if (!result.ok) throw Error();
  const records: Match[] = await result.json();
  const parts = records.find((r) => r.videoID === id)?.segments || [];
  const merged: Segment[] = [];
  for (const part of parts
    .filter(
      (p) =>
        p.category === "sponsor" &&
        p.actionType === "skip" &&
        Array.isArray(p.segment),
    )
    .sort((a, b) => a.segment[0] - b.segment[0])) {
    const [start, end] = part.segment;
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end <= start
    )
      continue;
    const last = merged.at(-1);
    if (last && start <= last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}
