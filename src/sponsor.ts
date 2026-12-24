export type SkipMode = "Auto" | "Ask" | "Off";
export const categories = {
  sponsor: ["Sponsor", "#00d47b"],
  selfpromo: ["Self-promotion", "#f0cf43"],
  interaction: ["Like & subscribe reminders", "#d26eff"],
  intro: ["Intro", "#58dfff"],
  outro: ["Outro", "#509aff"],
  preview: ["Preview", "#fab64a"],
  hook: ["Hook", "#f880ad"],
  filler: ["Filler", "#d4996e"],
  music_offtopic: ["Non-music sections", "#ff725c"],
} as const;
export type Category = keyof typeof categories;
export type Rules = Record<Category, SkipMode> & { highlight: boolean };
export const defaults: Rules = {
  sponsor: "Auto",
  selfpromo: "Auto",
  interaction: "Auto",
  intro: "Auto",
  outro: "Auto",
  preview: "Off",
  hook: "Off",
  filler: "Off",
  music_offtopic: "Off",
  highlight: true,
};
export type Segment = {
  start: number;
  end: number;
  category: Category;
  auto: boolean;
  uuid?: string;
};
export type Marks = { raw?: Segment[]; parts: Segment[]; highlight?: number };
type Match = {
  videoID: string;
  segments: {
    UUID?: string;
    category: string;
    actionType: string;
    segment: number[];
  }[];
};
export async function prefix(id: string) {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id)),
  );
  return [...digest.slice(0, 2)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function sponsors(
  id: string,
  signal: AbortSignal,
  mode: SkipMode,
  rules: Rules,
): Promise<Marks> {
  const params = new URLSearchParams();
  const none = { parts: [] };
  if (mode === "Off") return none;
  for (const key of Object.keys(categories) as Category[])
    if (rules[key] !== "Off") params.append("category", key);
  if (rules.highlight) params.append("category", "poi_highlight");
  if (!params.has("category")) return none;
  params.append("actionType", "skip");
  if (rules.highlight) params.append("actionType", "poi");
  const result = await fetch(
    "https://sponsor.ajay.app/api/skipSegments/" +
      (await prefix(id)) +
      "?" +
      params,
    {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    },
  );
  if (result.status === 404) return none;
  if (!result.ok) throw Error();
  const records: Match[] = await result.json();
  const parts: Segment[] = [];
  let highlight: number | undefined;
  for (const p of records.find((r) => r.videoID === id)?.segments || []) {
    if (!Array.isArray(p.segment)) continue;
    const [start, end] = p.segment;
    if (!Number.isFinite(start) || start < 0) continue;
    if (
      p.category === "poi_highlight" &&
      rules.highlight &&
      p.actionType === "poi"
    ) {
      highlight = start;
      continue;
    }
    if (
      !Object.hasOwn(categories, p.category) ||
      p.actionType !== "skip" ||
      !Number.isFinite(end) ||
      end <= start
    )
      continue;
    const category = p.category as Category;
    if (rules[category] !== "Off")
      parts.push({
        category,
        uuid: p.UUID,
        start,
        end,
        auto: mode === "Auto" && rules[category] === "Auto",
      });
  }
  // Keep ask-only sections distinct from automatic skips even when they overlap.
  const merged: Segment[] = [];
  for (const p of parts.sort((a, b) => a.start - b.start)) {
    const prior = merged.find(
      (m) => m.category === p.category && m.end >= p.start,
    );
    if (prior) prior.end = Math.max(p.end, prior.end);
    else merged.push({ ...p });
  }
  return {
    raw: parts,
    parts: merged.sort(
      (a, b) => Number(b.auto) - Number(a.auto) || a.start - b.start,
    ),
    highlight,
  };
}
