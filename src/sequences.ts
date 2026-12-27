import { z } from "zod";
import { profileKey } from "./profileStorage";
import type { Plan } from "./ChapterPlan";

const text = z.string().max(512);
const time = z.number().nonnegative().max(1e8);
const part = z
  .object({ title: text, time, end: time })
  .refine((c) => c.end - c.time >= 1);
const sequence = z
  .object({
    name: z.string().trim().min(1).max(64),
    video: z.object({
      id: z.string().regex(/^[\w-]{11}$/),
      title: text,
      by: text,
    }),
    parts: z.array(part).min(1).max(200),
    rounds: z.number().refine((n) => [1, 2, 3, 5].includes(n)),
    pause: z.boolean(),
    index: z.number().int().nonnegative(),
    round: z.number().int().positive(),
    position: time,
  })
  .refine((s) => {
    const c = s.parts[s.index];
    return (
      c &&
      s.round <= s.rounds &&
      s.position >= c.time &&
      s.position < c.end &&
      new Set(s.parts.map((p) => p.time)).size === s.parts.length
    );
  });
export type SavedSequence = z.infer<typeof sequence>;
export const keyOf = (s: SavedSequence) =>
  s.video.id + ":" + s.name.toLowerCase();
export const sequences = z
  .array(sequence)
  .max(100)
  .refine((rows) => new Set(rows.map(keyOf)).size === rows.length);
function load() {
  return sequences.parse(
    JSON.parse(localStorage.getItem(profileKey("chapterSequences")) ?? "[]"),
  );
}
export function readSequences() {
  try {
    return load();
  } catch {
    return [];
  }
}
// Re-read before updating to preserve saves from other open views.
export function changeSequence(before?: SavedSequence, after?: SavedSequence) {
  const key = profileKey("chapterSequences");
  try {
    const all = load();
    if (
      before &&
      !all.some((s) => JSON.stringify(s) === JSON.stringify(before))
    )
      return "Reopen the library and try again.";
    const rest = before ? all.filter((s) => keyOf(s) !== keyOf(before)) : all;
    if (after && rest.some((s) => keyOf(s) === keyOf(after)))
      return "Choose another sequence name.";
    if (after && rest.length >= 100)
      return "Remove a sequence before saving another.";
    if (after && after.parts.length > 200) return "Select up to 200 chapters.";
    const json = JSON.stringify(
      sequences.parse(after ? [after, ...rest] : rest),
    );
    localStorage.setItem(key, json);
    if (localStorage.getItem(key) === json) return "";
  } catch {}
  return "Could not update sequences. Check device storage.";
}
export function reconcile(saved: SavedSequence, parts: Plan["parts"]) {
  // Only offer playback on an exact match. A unique title can help
  // rebuild a changed sequence, but requires review before playing.
  const matches = saved.parts.map((old) => {
    const same = parts.filter((c) => c.title === old.title);
    return (
      same.find((c) => c.time === old.time) ??
      (same.length === 1 ? same[0] : undefined)
    );
  });
  const exact = matches.every(
    (c, i) =>
      c &&
      c.time === saved.parts[i].time &&
      Math.abs(c.end - saved.parts[i].end) < 1 &&
      (i !== saved.index || saved.position < c.end),
  );
  const times = [...new Set(matches.flatMap((c) => (c ? [c.time] : [])))];
  return { times, exact, missing: saved.parts.length - times.length };
}

// Keep the library choice through the player handoff without writing it to storage.
let choice: { owner: string; key: string } | undefined;
export function preferSequence(key: string) {
  choice = { owner: profileKey("chapterSequences"), key };
}
export function preferredSequence() {
  return choice?.owner === profileKey("chapterSequences") ? choice.key : "";
}
