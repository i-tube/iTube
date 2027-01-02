import { sequences } from "./sequences";
import { tr } from "./locale";
import { syncProfile } from "./sync";
import { Vault } from "./Vault";
import { useRef, useState } from "react";
import { z } from "zod";
import { defaults } from "./sponsor";
import { profileKey, profilePrefix } from "./profileStorage";

const text = z.string().max(4096),
  id = z.string().regex(/^[\w-]{11}$/),
  n = z.number().nonnegative(),
  flag = z.boolean();
const channel = z.string().regex(/^UC[\w-]{22}$/);
const video = z.object({
  id,
  title: text,
  by: text.default(""),
  stats: text.default(""),
  duration: text.default(""),
  channel: text.default(""),
  progress: n.default(0),
  queueStart: n.optional(),
  sectionEnd: n.optional(),
  short: flag.optional(),
  live: flag.optional(),
  upcoming: n.optional(),
});
const person = z.object({ id: text, name: text });
const speed = z.number().min(0.5).max(2);
const mode = z.enum(["Auto", "Ask", "Off"]);
const quality = z.string().regex(/^(auto|high|save|\d{2,4})$/);
const captions = z.object({
  language: text,
  second: text.optional(),
  ink: z.enum(["", "white", "yellow", "cyan"]).optional(),
  edge: z.enum(["", "shadow", "outline"]).optional(),
  placement: z.enum(["", "upper", "lower"]).optional(),
  visible: flag.optional(),
  size: z.enum(["", "14px", "18px", "24px"]),
  background: z.enum(["", "#000", "#0009", "transparent"]),
  position: z.enum(["", "top", "raised"]).optional(),
});
const settings = z
  .strictObject({
    saved: z.array(video),
    chapterSequences: sequences,
    clipFavorites: z.array(video),
    creatorLimit: z.literal([0, 1, 2, 3]),
    ignoreCount: z.literal([0, 2, 3, 5]),
    clipLimit: n.max(90),
    clipBreak: n.max(90),
    folders: z.array(
      z.object({ id: text, parent: text, name: text, items: z.array(video) }),
    ),
    customFeeds: z.array(
      z.object({
        name: text,
        include: text,
        exclude: text,
        min: n,
        max: n,
        kind: z.enum(["Any", "Videos", "Shorts", "Continue"]).optional(),
        unplayed: flag,
      }),
    ),
    localRank: flag,
    discoveryBalance: n.max(100),
    listenChannels: z.array(channel),
    pauseRewind: z.literal([0, 5, 10, 15, 30]),
    freshPull: flag,
    smartAll: flag,
    podcastRewind: z.literal([0, 5, 10, 15, 30]),
    forwardStep: z.literal([0, 5, 10, 15, 30, 60]),
    frameControls: flag,
    keyboardControls: flag,
    deskSize: n.min(48).max(72),
    segmentRules: z.record(
      channel,
      z.partialRecord(
        z.enum(Object.keys(defaults).filter((k) => k !== "highlight")),
        mode,
      ),
    ),
    chapterRules: z.record(
      z.string().regex(/^[\w-]{11}:\d+(?:\.\d+)?$/),
      z.literal([0, 0.75, 1, 1.25, 1.5, 1.75, 2]),
    ),
    moments: z.array(
      z.object({ video, time: n, note: text, collection: text.optional() }),
    ),
    viewing: z
      .array(
        z.object({
          date: text,
          seconds: n,
          saved: n,
          channels: z.array(z.tuple([text, n])).max(40),
        }),
      )
      .max(30),
    localFilters: z.object({
      watched: flag,
      mixes: flag.optional(),
      shorts: flag.optional(),
      live: flag.optional(),
      repeats: flag.optional(),
      words: z.array(text),
      muted: z.array(person),
    }),
    subscriptions: z.record(
      text,
      z.object({
        name: text,
        favorite: flag.optional(),
        alerts: flag.optional(),
        group: text.optional(),
      }),
    ),
    following: z.array(person.extend({ id: channel })),
    captions,
    speedFavorites: z.array(speed).max(5),
    channelSpeeds: z.record(channel, speed),
    channelDefaults: z.record(
      channel,
      z.object({
        audio: text.optional(),
        captions: captions.optional(),
        quality: z
          .partialRecord(z.enum(["Wi-Fi", "Cellular", "Default"]), quality)
          .optional(),
      }),
    ),
    "quality:Wi-Fi": quality,
    "quality:Cellular": quality,
    "quality:Default": quality,
    appearance: z.object({
      theme: z.enum(["light dark", "dark", "light"]),
      pauseShort: flag.optional(),
      compact: flag,
      historyFirst: flag,
      solid: flag.optional(),
      hold: z.literal([0, 1.5, 2, 2.5]),
    }),
    skip: mode,
    rules: z.object({
      ...Object.fromEntries(
        Object.keys(defaults)
          .filter((k) => k !== "highlight")
          .map((k) => [k, mode.optional()]),
      ),
      highlight: flag.optional(),
    }),
    sponsorExceptions: z.array(text),
    branding: z.enum(["Titles", "Thumbnails", "Both", "Off"]),
    seek: z.literal([0, 5, 10, 15, 20, 30, 60]),
    ambientLevel: n.max(100),
    ambient: flag,
    autoShorts: flag,
    autoplay: flag,
    measureViewing: flag,
    prepare: flag,
    lookupOnly: flag,
    mobileHome: flag,
    previews: flag,
    previewOptions: z.strictObject({
      home: flag,
      search: flag,
      subscriptions: flag,
      delay: z.literal([300, 540, 1000, 2000]),
      limit: z.literal([0, 5, 10, 20, 30, 60]),
      captions: flag,
      language: z.enum(["auto", "de", "en", "fr", "es", "it", "pt", "ja"]),
    }),
    economy: flag,
    lockPlayback: flag,
    personalize: flag,
    freshShorts: flag,
    homeSections: z
      .array(
        z.enum([
          "Continue watching",
          "Favorite channels",
          "Recent uploads",
          "Watch later",
        ]),
      )
      .max(4)
      .refine((a) => a.length === new Set(a).size),
    speedPresets: z.object({ regular: speed, long: speed, short: speed }),
  })
  .partial();
// Keep local library additions out of WebDAV and sync.
function unique(rows: { id: string }[]) {
  return new Set(rows.map((r) => r.id)).size === rows.length;
}
function canonical(name: string) {
  return name.trim().normalize("NFC").toLowerCase();
}
const queues = z
  .array(
    z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(1).max(70),
      items: z
        .array(
          video
            .extend({
              queueStart: n.max(604800).optional(),
              sectionEnd: n.max(604800).optional(),
              podcast: text.optional(),
            })
            .refine(
              (v) =>
                v.sectionEnd === undefined ||
                v.sectionEnd > (v.queueStart ?? 0),
            ),
        )
        .min(1)
        .refine(unique),
    }),
  )
  .refine(
    (rows) =>
      unique(rows) &&
      new Set(rows.map((r) => canonical(r.name))).size === rows.length,
  );
const mixes = z
  .array(
    z.object({
      id: z.string().regex(/^RD[\w-]{1,98}$/),
      title: text,
      cover: id,
      seed: id.optional(),
    }),
  )
  .refine(unique);
const clips = z
  .array(
    z.object({
      id: z.string().uuid(),
      name: z.string().trim().min(1).max(70),
      items: z
        .array(
          video
            .pick({
              id: true,
              title: true,
              by: true,
              channel: true,
              stats: true,
              duration: true,
              progress: true,
            })
            .extend({ short: z.literal(true) }),
        )
        .min(1)
        .refine(unique),
    }),
  )
  .refine(
    (rows) =>
      unique(rows) &&
      new Set(rows.map((r) => canonical(r.name))).size === rows.length,
  );
const local = settings.extend({
  clipLists: clips.optional(),
  savedQueues: queues.optional(),
  savedMixes: mixes.optional(),
  compactMix: flag.optional(),
});
const schema = z.strictObject({ format: z.literal("iTube-1"), data: local });
type Data = z.infer<typeof local>;
const groups = {
  clipLists: "Shorts lists",
  savedQueues: "Saved queues",
  savedMixes: "Saved Mixes",
  other: "Other profile data",
};
type Group = keyof typeof groups;
const all = Object.keys(groups) as Group[];
function group(k: string): Group {
  return k === "clipLists" || k === "savedQueues" || k === "savedMixes"
    ? k
    : "other";
}
function choices(
  enabled: Group[],
  change: (v: Group[]) => void,
  available = all,
) {
  return available.map((g) => (
    <label key={g} className="row">
      <span>{tr(groups[g])}</span>
      <input
        type="checkbox"
        checked={enabled.includes(g)}
        onChange={(e) =>
          change(
            e.target.checked ? [...enabled, g] : enabled.filter((v) => v !== g),
          )
        }
      />
    </label>
  ));
}
const listKeys = ["clipLists", "savedQueues", "savedMixes"] as const;
function localLists() {
  return Object.fromEntries(
    listKeys.map((k) => [k, localStorage.getItem(profileKey(k))]),
  );
}
function describeLists(data: Data) {
  return listKeys.flatMap((k) =>
    (data[k] ?? []).map((r) => ({
      key: k + ":" + r.id,
      group: k,
      id: r.id,
      label: "name" in r ? r.name : r.title,
      items: "items" in r ? r.items.map((v) => v.title || v.id) : [],
    })),
  );
}
function preview(raw: ReturnType<typeof localLists>) {
  const result: Data = {};
  for (const k of listKeys)
    try {
      Object.assign(
        result,
        local.parse({ [k]: JSON.parse(raw[k] ?? "[]") }),
      );
    } catch {
      /* An invalid group can still be replaced with a validated backup. */
    }
  return describeLists(result);
}
type Rows = ReturnType<typeof describeLists>;
function listChoices(
  rows: Rows,
  excluded: string[],
  change: (ids: string[]) => void,
  existing?: Rows,
) {
  return (
    <div className="backupRows">
      {rows.map((row) => {
        const conflict = existing?.some(
          (x) =>
            x.group === row.group &&
            (x.id === row.id ||
              (x.group !== "savedMixes" &&
                canonical(x.label) === canonical(row.label))),
        );
        return (
          <div key={row.key}>
            <label>
              <input
                type="checkbox"
                checked={!excluded.includes(row.key)}
                onChange={(e) =>
                  change(
                    e.target.checked
                      ? excluded.filter((k) => k !== row.key)
                      : [...excluded, row.key],
                  )
                }
              />
              <span>{row.label}</span>
            </label>
            <small>
              {tr(groups[row.group])}
              {row.items.length ? " · " + row.items.length : ""}
            </small>
            {conflict && (
              <small>{tr("Already present · skipped when adding")}</small>
            )}
            {row.items.length > 0 && (
              <ol>
                {row.items.map((title, i) => (
                  <li key={i}>{title}</li>
                ))}
              </ol>
            )}
          </div>
        );
      })}
    </div>
  );
}
function subset(data: Data, excluded: string[]) {
  const result = { ...data };
  for (const k of listKeys) {
    const rows = data[k];
    if (!rows?.length) continue;
    const kept = rows.filter((r) => !excluded.includes(k + ":" + r.id));
    if (!kept.length) delete result[k];
    else Object.assign(result, { [k]: kept });
  }
  return result;
}
function mergeLists(data: Data) {
  const result: Data = {};
  for (const k of listKeys) {
    const rows = data[k];
    if (!rows?.length) continue;
    const raw = JSON.parse(localStorage.getItem(profileKey(k)) ?? "[]");
    const existing = local.shape[k].parse(raw) ?? [];
    const ids = new Set(existing.map((r) => r.id));
    const names = new Set(
      existing.map((r) => ("name" in r ? canonical(r.name) : null)),
    );
    const add = rows.filter(
      (r) =>
        !ids.has(r.id) && (!("name" in r) || !names.has(canonical(r.name))),
    );
    if (add.length) Object.assign(result, { [k]: [...raw, ...add] });
  }
  return result;
}
const max = 5 * 1024 * 1024;
function raw(k: string) {
  return k.startsWith("quality:");
}
function snapshot(
  enabled: Group[] = all,
  remote = false,
  excluded: string[] = [],
) {
  const data: Record<string, unknown> = {};
  for (const k of Object.keys(remote ? settings.shape : local.shape)) {
    if (!enabled.includes(group(k))) continue;
    const v = localStorage.getItem(profileKey(k));
    if (v !== null) data[k] = raw(k) ? v : JSON.parse(v);
  }
  if (!Object.keys(data).length) throw Error();
  const selected = subset(local.parse(data), excluded);
  if (!Object.keys(selected).length) throw Error();
  const blob = new Blob(
    [JSON.stringify({ format: "iTube-1", data: selected })],
    { type: "application/json" },
  );
  if (blob.size > max) throw Error();
  return blob;
}
function download(blob: Blob) {
  const a = document.createElement("a");
  a.download = "itube-" + new Date().toISOString().slice(0, 10) + ".json";
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function apply(data: Data) {
  const before = new Map<string, string | null>();
  try {
    for (const [k, v] of Object.entries(data)) {
      const key = profileKey(k);
      const previous = localStorage.getItem(key);
      localStorage.setItem(key, raw(k) ? String(v) : JSON.stringify(v));
      before.set(key, previous);
    }
  } catch (e) {
    for (const [key] of before) localStorage.removeItem(key);
    for (const [key, v] of before) if (v !== null) localStorage.setItem(key, v);
    throw e;
  }
  location.reload();
}
export default function Backup() {
  const [pending, set] = useState<Data>();
  const [out, exportGroups] = useState<Group[]>(all);
  const [included, include] = useState<Group[]>([]);
  const [omit, omitExport] = useState<string[]>([]);
  const [skip, omitImport] = useState<string[]>([]);
  const [source, readSource] = useState<ReturnType<typeof localLists>>();
  const [baseline, capture] = useState<ReturnType<typeof localLists>>({});
  const selected: Data = Object.fromEntries(
    Object.entries(pending || {}).filter(([k]) => included.includes(group(k))),
  );
  const incoming = describeLists(selected);
  const partial = incoming.some((r) => skip.includes(r.key));
  function exportFile() {
    if (owner !== profilePrefix()) throw Error();
    if (
      source &&
      listKeys.some(
        (k) =>
          out.includes(k) && localStorage.getItem(profileKey(k)) !== source[k],
      )
    )
      throw Error();
    return snapshot(out, false, omit);
  }
  function restore(merge: boolean) {
    try {
      if (owner !== profilePrefix()) throw Error();
      if (
        !merge &&
        (partial ||
          listKeys.some(
            (k) =>
              selected[k] &&
              localStorage.getItem(profileKey(k)) !== baseline[k],
          ))
      )
        return fail(tr("Lists changed. Open the backup again."));
      const data = merge ? mergeLists(subset(selected, skip)) : selected;
      if (!Object.keys(data).length) return fail(tr("No new lists to add"));
      apply(data);
    } catch {
      fail(tr("Restore failed. Check available storage."));
    }
  }
  async function share() {
    try {
      if (owner !== profilePrefix()) throw Error();
      const file = new File([exportFile()], "itube.json", {
        type: "application/json",
      });
      if (!navigator.canShare?.({ files: [file] })) throw Error();
      await navigator.share({ files: [file] });
      fail("");
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        fail(tr("File sharing unavailable. Use Export backup."));
    }
  }
  const [error, fail] = useState("");
  const request = useRef(0);
  const [owner] = useState(profilePrefix);
  async function select(file?: File) {
    const seq = ++request.current;
    set(undefined);
    fail("");
    if (!file) return;
    try {
      if (file.size > max) throw Error();
      const { data } = schema.parse(JSON.parse(await file.text()));
      if (!Object.keys(data).length) throw Error();
      if (seq === request.current) {
        capture(localLists());
        omitImport([]);
        include(all);
        set(data);
      }
    } catch {
      if (seq === request.current)
        fail(tr("Choose a valid iTube backup up to 5 MB. No changes made."));
    }
  }
  return (
    <>
      <h3 data-setting="backup">{tr("Local backup")}</h3>
      <details
        className="queueStarts"
        onToggle={(e) => {
          if (e.currentTarget.open)
            try {
              readSource(localLists());
            } catch {
              fail(tr("Could not save on this device."));
            }
        }}
      >
        <summary>{tr("Choose file contents")}</summary>
        {choices(out, exportGroups)}
        <button onClick={() => exportGroups([...listKeys])}>
          {tr("Lists only")}
        </button>
        {source &&
          listChoices(
            preview(source).filter((r) => out.includes(r.group)),
            omit,
            omitExport,
          )}
        <p>
          {tr(
            "Applies to local files only. Saved lists include video titles and IDs.",
          )}
        </p>
      </details>
      <Vault
        sync={syncProfile(settings, video)}
        snapshot={exportFile}
        remoteSnapshot={() => snapshot(all, true)}
        receive={select}
      />
      <section>
        <p>
          {tr(
            "Save this profile’s preferences, bookmarks, moments, filters and viewing totals. The file is unencrypted. Sign-in, watch history and diagnostic permissions stay out.",
          )}
        </p>
        <button
          disabled={!out.length}
          onClick={() => {
            try {
              if (owner !== profilePrefix()) throw Error();
              download(exportFile());
              fail("");
            } catch {
              fail(
                tr(
                  "Nothing to export or incompatible data. Check this profile’s saved items and size.",
                ),
              );
            }
          }}
        >
          {tr("Export backup")}
        </button>
        {typeof navigator.share === "function" && (
          <button disabled={!out.length} onClick={share}>
            {tr("Share unencrypted backup")}
          </button>
        )}
        <label className="row">
          {tr("Restore backup")}
          <input
            type="file"
            accept=".json,application/json"
            style={{ maxWidth: "52%" }}
            onChange={(e) => {
              void select(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {pending && (
          <>
            <fieldset className="restoreGroups">
              <legend>{tr("Choose what to restore")}</legend>
              {choices(
                included,
                include,
                all.filter((g) =>
                  Object.keys(pending).some((k) => group(k) === g),
                ),
              )}
              {(selected.savedQueues ||
                selected.savedMixes ||
                selected.clipLists) && (
                <>
                  <details>
                    <summary>
                      {tr("Preview saved lists")} · {incoming.length}
                    </summary>
                    {listChoices(incoming, skip, omitImport, preview(baseline))}
                  </details>
                  <p>
                    {tr(
                      "Add only missing lists. Existing IDs and names win. Other data stays unchanged.",
                    )}
                  </p>
                  {partial && (
                    <p>{tr("Partial selection can only add lists.")}</p>
                  )}
                  <button
                    disabled={!incoming.some((r) => !skip.includes(r.key))}
                    onClick={() => restore(true)}
                  >
                    {tr("Add missing lists and reload")}
                  </button>
                </>
              )}
            </fieldset>
            <p>
              {tr("Replace the included groups in this profile and reload?")}{" "}
              {selected.saved?.length ?? 0}
              {tr(" bookmarks ·")} {selected.moments?.length ?? 0}
              {tr(" moments ·")} {Object.keys(selected).length}
              {tr(" groups. Export your current data first.")}
            </p>
            {selected.chapterSequences && (
              <p>
                {tr("Saved sequences")} · {selected.chapterSequences.length}
              </p>
            )}
            <button
              disabled={partial || !Object.keys(selected).length}
              onClick={() => restore(false)}
            >
              {tr("Replace and reload")}
            </button>
            <button onClick={() => set(undefined)}>
              {tr("Cancel restore")}
            </button>
          </>
        )}
        {error && <p role="alert">{tr(error)}</p>}
      </section>
    </>
  );
}
