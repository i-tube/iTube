import { tr } from "./locale";
import { z } from "zod";
import { profileKey, profilePrefix, profileState } from "./profileStorage";
import { saveSnapshot, snapshot } from "./session";
import type { Video } from "./browser";

const encode = new TextEncoder();
async function hash(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", encode.encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
type Data = Record<string, unknown>;
const serial = (value: unknown) => JSON.stringify(value) ?? "";
async function fingerprints(data: Data) {
  return Object.fromEntries(
    await Promise.all(
      Object.entries(data).map(
        async ([k, v]) => [k, await hash(serial(v))] as const,
      ),
    ),
  );
}
// Three-way merge per setting and per position. A missing field after a
// successful sync is a deletion. Preserve queue order as one atomic list.
export async function combine(
  local: Data,
  remote: Data,
  base: Record<string, string>,
  prefer: string,
) {
  const [a, b] = await Promise.all([fingerprints(local), fingerprints(remote)]);
  const merged: Data = Object.create(null);
  let conflicts = 0;
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
    let next = local[key];
    if (a[key] === base[key]) next = remote[key];
    else if (b[key] !== base[key] && a[key] !== b[key]) {
      if (
        key.startsWith("pos:") &&
        local[key] &&
        remote[key] &&
        (local[key] as any).updated !== (remote[key] as any).updated
      ) {
        next =
          Number((local[key] as any).updated || 0) >
          Number((remote[key] as any).updated || 0)
            ? local[key]
            : remote[key];
      } else if (
        ["saved", "moments", "clipFavorites", "resume", "queue"].includes(
          key,
        ) &&
        !base[key] &&
        Array.isArray(local[key]) &&
        Array.isArray(remote[key])
      ) {
        const rows = [...local[key], ...remote[key]];
        const unique = new Map();
        for (const v of rows) {
          const id = v.id || serial(v);
          if (!unique.has(id)) unique.set(id, v);
        }
        next = [...unique.values()].slice(
          0,
          key === "resume" ? 12 : unique.size,
        );
      } else {
        conflicts++;
        if (prefer === "server") next = remote[key];
      }
    }
    if (next !== undefined) merged[key] = next;
  }
  return { merged, conflicts };
}
const pos = z.object({
  time: z.number().nonnegative(),
  length: z.number().positive(),
  updated: z.number().nonnegative().optional(),
});
const same = (a: Data, b: Data) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.keys(a).every((k) => serial(a[k]) === serial(b[k]));
export function syncProfile(settings: z.ZodObject, video: z.ZodType<Video>) {
  const group = z.strictObject({
    settings,
    positions: z.record(z.string().regex(/^pos:[\w-]{11}$/), pos),
    queue: z.array(video).max(1000),
    resume: z.array(video).max(12),
  });
  const schema = z.strictObject({
    format: z.literal("iTube-sync-1"),
    profile: z.enum(["guest", "member"]),
    data: group,
  });
  const keys = Object.keys(settings.shape).filter(
    (k) => !["viewing", "following"].includes(k),
  );
  const guest = profileState().profile === "guest",
    prefix = profilePrefix();
  function collect() {
    const read = (k: string) => {
      const s = localStorage.getItem(profileKey(k));
      return s === null
        ? undefined
        : k.startsWith("quality:")
          ? s
          : JSON.parse(s);
    };
    const data: Data = {};
    for (const k of keys) if (read(k) !== undefined) data[k] = read(k);
    const positions = Object.fromEntries(
      Object.keys(localStorage)
        .filter(
          (k) =>
            k.startsWith(prefix + "pos:") && localStorage.getItem(k) !== "null",
        )
        .map((k) => [k.slice(prefix.length), read(k.slice(prefix.length))]),
    );
    return group.parse({
      settings: data,
      positions,
      queue: guest ? read("guestQueue") || [] : snapshot("queue"),
      resume: snapshot("resume"),
    });
  }
  function flatten(s: z.infer<typeof group>): Data {
    const { queue, resume, positions } = s;
    return {
      ...Object.fromEntries(
        Object.entries(s.settings).filter(([k]) => keys.includes(k)),
      ),
      ...positions,
      queue,
      resume,
    };
  }
  return async (
    url: string,
    raw: File | undefined,
    choice: string,
    send: (b: Blob) => Promise<void>,
  ) => {
    const scope = guest ? "guest" : "member";
    const name = profileKey("syncBase");
    const dest = await hash(url);
    if (profilePrefix() !== prefix) throw Error();
    const initial = flatten(collect());
    const remote = raw ? schema.parse(JSON.parse(await raw.text())) : undefined;
    if (remote && remote.profile !== scope)
      return "Use a separate sync file for guest mode.";
    const old = JSON.parse(localStorage.getItem(name) || "null");
    const base = remote && old?.dest === dest ? old.fields : {};
    const incoming = remote ? flatten(remote.data) : {};
    const { merged, conflicts } = await combine(
      initial,
      incoming,
      base,
      choice,
    );
    if (conflicts && choice === "ask")
      return "Conflicting changes. Choose which copy to keep for conflicting fields and sync again.";
    const positions = Object.fromEntries(
      Object.entries(merged)
        .filter(([k]) => k.startsWith("pos:"))
        .sort(
          ([, a], [, b]) =>
            ((b as any).updated || 0) - ((a as any).updated || 0),
        )
        .slice(0, 500),
    );
    const data = group.parse({
      settings: Object.fromEntries(
        Object.entries(merged).filter(([k]) => keys.includes(k)),
      ),
      positions,
      queue: merged.queue,
      resume: merged.resume,
    });
    const result = flatten(data);
    const upload = !same(result, incoming),
      download = !same(result, initial);
    const current = () =>
      prefix === profilePrefix() &&
      !document.hidden &&
      same(initial, flatten(collect()));
    if (!current())
      return "Playback or settings changed. Pause playback and sync again.";
    if (
      download &&
      !confirm(tr("Merge remote changes into this profile and reload iTube?"))
    )
      return "Sync cancelled.";
    const fields = await fingerprints(result);
    if (upload) {
      const blob = new Blob([
        JSON.stringify({ format: "iTube-sync-1", profile: scope, data }),
      ]);
      if (blob.size > 5242880 || !current()) throw Error();
      await send(blob);
    }
    if (!current()) return "Local changes detected. Sync again to merge.";
    if (download) {
      const undo = new Map<string, string | null>();
      try {
        for (const k of new Set([
          ...Object.keys(initial),
          ...Object.keys(result),
        ])) {
          if (
            k === "resume" ||
            (k === "queue" && !guest) ||
            serial(initial[k]) === serial(result[k])
          )
            continue;
          const key = profileKey(k === "queue" ? "guestQueue" : k);
          undo.set(key, localStorage.getItem(key));
          if (result[k] === undefined) localStorage.removeItem(key);
          else
            localStorage.setItem(
              key,
              k.startsWith("quality:") ? String(result[k]) : serial(result[k]),
            );
        }
        if (!guest)
          for (const slot of ["queue", "resume"] as const) {
            if (serial(initial[slot]) === serial(data[slot])) continue;
            if (prefix !== profilePrefix()) throw Error();
            const saved = await saveSnapshot(slot, data[slot]);
            if (data[slot].length && !saved) throw Error();
          }
      } catch (e) {
        if (prefix === profilePrefix())
          for (const [k, v] of undo)
            v === null
              ? localStorage.removeItem(k)
              : localStorage.setItem(k, v);
        throw e;
      }
    }
    if (prefix !== profilePrefix()) throw Error();
    localStorage.setItem(name, JSON.stringify({ dest, fields }));
    if (download) location.reload();
    return upload || download
      ? "Encrypted changes synced."
      : "Already in sync.";
  };
}
