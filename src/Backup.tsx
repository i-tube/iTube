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
const schema = z.strictObject({ format: z.literal("iTube-1"), data: settings });
const max = 5 * 1024 * 1024;
function raw(k: string) {
  return k.startsWith("quality:");
}
function snapshot() {
  const data: Record<string, unknown> = {};
  for (const k of Object.keys(settings.shape)) {
    const v = localStorage.getItem(profileKey(k));
    if (v !== null) data[k] = raw(k) ? v : JSON.parse(v);
  }
  if (!Object.keys(data).length) throw Error();
  const blob = new Blob(
    [JSON.stringify(schema.parse({ format: "iTube-1", data }))],
    { type: "application/json" },
  );
  if (blob.size > max) throw Error();
  return blob;
}
function download() {
  const blob = snapshot();
  const a = document.createElement("a");
  a.download = "itube-" + new Date().toISOString().slice(0, 10) + ".json";
  a.href = URL.createObjectURL(blob);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function apply(data: z.infer<typeof settings>) {
  const before = new Map<string, string | null>();
  try {
    for (const [k, v] of Object.entries(data)) {
      const key = profileKey(k);
      before.set(key, localStorage.getItem(key));
      localStorage.setItem(key, raw(k) ? String(v) : JSON.stringify(v));
    }
  } catch (e) {
    for (const [key] of before) localStorage.removeItem(key);
    for (const [key, v] of before) if (v !== null) localStorage.setItem(key, v);
    throw e;
  }
  location.reload();
}
export default function Backup() {
  const [pending, set] = useState<z.infer<typeof settings>>();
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
      if (seq === request.current) set(data);
    } catch {
      if (seq === request.current)
        fail(tr("Choose a valid iTube backup up to 5 MB. No changes made."));
    }
  }
  return (
    <>
      <h3 data-setting="backup">{tr("Local backup")}</h3>
      <Vault
        sync={syncProfile(settings, video)}
        snapshot={snapshot}
        receive={select}
      />
      <section>
        <p>
          {tr(
            "Save this profile’s preferences, bookmarks, moments, filters and viewing totals. The file is unencrypted. Sign-in, watch history and diagnostic permissions stay out.",
          )}
        </p>
        <button
          onClick={() => {
            try {
              download();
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
            <p>
              {tr("Replace the included groups in this profile and reload?")}{" "}
              {pending.saved?.length ?? 0}
              {tr(" bookmarks ·")} {pending.moments?.length ?? 0}
              {tr(" moments ·")} {Object.keys(pending).length}
              {tr(" groups. Export your current data first.")}
            </p>
            {pending.chapterSequences && (
              <p>
                {tr("Saved sequences")} · {pending.chapterSequences.length}
              </p>
            )}
            <button
              onClick={() => {
                try {
                  if (owner !== profilePrefix()) throw Error();
                  apply(pending);
                } catch {
                  fail(tr("Restore failed. Check available storage."));
                }
              }}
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
