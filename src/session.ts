import {
  identify,
  profileKey,
  restoreProfile,
  profileState,
} from "./profileStorage";
import { setPerformanceSharing } from "./performance";
import { setReporting } from "./diagnostics";
import type { Client } from "./browser";

type Grant = NonNullable<Client["session"]["oauth"]["oauth2_tokens"]>;
type RecordData = {
  epoch: string | null;
  key: CryptoKey;
  iv: Uint8Array<ArrayBuffer>;
  encrypted: ArrayBuffer;
};
const legacy = "itube-session";
const generation = "itube-signout";
const started = localStorage.getItem(generation);
let stopped = false;

// The non-exportable key and encrypted grant stay in this browser profile.
// Same-origin scripts can still use the key, so the app must remain trusted.
async function record(
  change?: RecordData | null,
): Promise<RecordData | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("itube-login", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("session");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<RecordData | undefined>((resolve, reject) => {
      const tx = db.transaction(
        "session",
        change === undefined ? "readonly" : "readwrite",
      );
      const store = tx.objectStore("session");
      const request = store.get("youtube");
      if (change === null) store.delete("youtube");
      else if (
        change &&
        !stopped &&
        localStorage.getItem(generation) === started
      )
        store.put(change, "youtube");
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
let restoredProfile = false;
function decode(raw: string) {
  const data = JSON.parse(raw);
  restoredProfile = restoreProfile(data);
  const { profile, legacyOwner, ...grant } = data;
  return grant;
}
export async function bindProfile(user: Client, restore: boolean) {
  if (restore && restoredProfile) return;
  if (!restore) {
    localKey = undefined;
    setReporting(false);
    setPerformanceSharing(false);
  }
  await identify(user, restore);
}
export async function savedGrant(
  preview?: () => void,
): Promise<Grant | undefined> {
  const previous = sessionStorage.getItem(legacy);
  if (previous) return decode(previous);
  const data = await record();
  if (!data || data.epoch !== started) return;
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.iv },
    data.key,
    data.encrypted,
  );
  if (stopped || localStorage.getItem(generation) !== started) return;
  localKey = data.key;
  const grant = decode(new TextDecoder().decode(bytes));
  // Restore the small Home window independently of the much larger page
  // archive. Never paint a personalized preview before verifying its grant.
  const quick = recover(data, ["home", "visits"]);
  const rest = recover(data, ["queue", "resume", "dismissed", "feeds"]);
  await quick;
  if (
    !stopped &&
    snapshot("home").length &&
    (snapshot("visits").at(-1)?.route?.tab ?? "Home") === "Home" &&
    localStorage.getItem(generation) === started
  )
    preview?.();
  await rest;
  if (stopped || localStorage.getItem(generation) !== started) return;
  return grant;
}
export async function remember(yt: Client) {
  const grant = yt.session.oauth.oauth2_tokens;
  if (!grant?.access_token || !grant.refresh_token || !grant.expiry_date)
    throw Error("Missing credentials");
  if (stopped) return;
  const json = JSON.stringify({ ...grant, ...profileState() });
  try {
    const key =
      localKey ??
      (await crypto.subtle.generateKey(
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      ));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(json),
    );
    await record({ epoch: started, key, iv, encrypted });
    localKey = key;
    sessionStorage.removeItem(legacy);
    void navigator.storage?.persist?.().catch(() => {});
  } catch {
    if (!stopped) sessionStorage.setItem(legacy, json);
    return false;
  }
  return true;
}
function exit() {
  stopped = true;
  sessionStorage.removeItem(legacy);
  sessionStorage.removeItem("itube-activation");
  location.replace(location.pathname);
}
window.addEventListener("storage", (e) => {
  if (e.key === generation) exit();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted && localStorage.getItem(generation) !== started) exit();
});
export async function forget() {
  stopped = true;
  try {
    localStorage.removeItem(profileKey("previewHistory"));
  } catch {}
  try {
    await record(null);
  } catch {
    if (!sessionStorage.getItem(legacy)) {
      stopped = false;
      alert(
        "Could not clear the saved sign-in. Clear website data for this site before sharing your device.",
      );
      return;
    }
  }
  clearSnapshots();
  await clearPublicImages();
  setReporting(false);
  setPerformanceSharing(false);
  localStorage.setItem(generation, crypto.randomUUID());
  exit();
}

// A snapshot can only be opened with this installation's current grant key.
// Never persist continuation tokens, URLs for media streams or relay responses.
import type { Video, HomeRow, Page } from "./browser";
export type Route = {
  tab: string;
  arg: string;
  title: string;
  selection?: string;
};
export type Visit = { route: Route; y: number; filter: string };
type Data = {
  dismissed: [string, number][];
  home: Video[];
  queue: Video[];
  resume: Video[];
  visits: Visit[];
  feeds: {
    key: string;
    items: Video[];
    more: boolean;
    channelInfo?: Page["channelInfo"];
    layout?: HomeRow[];
    breaks?: number[];
    fetchedAt?: number;
  }[];
};
type Slot = keyof Data;
const slots = [
  "home",
  "queue",
  "resume",
  "visits",
  "feeds",
  "dismissed",
] as const;
let localKey: CryptoKey | undefined;
const snapshots: Partial<Data> = {};
const revision = {
  resume: 0,
  dismissed: 0,
  home: 0,
  queue: 0,
  visits: 0,
  feeds: 0,
};
export function snapshot<K extends Slot>(slot: K): Data[K] {
  return snapshots[slot] ?? ([] as unknown as Data[K]);
}
function slotName(slot: Slot) {
  return "itube:snapshot:" + slot;
}
export async function clearPublicImages() {
  try {
    await caches.delete("itube-public-images");
  } catch {}
}
export function loadGuestPages() {
  try {
    const { at, items } =
      JSON.parse(localStorage.getItem(profileKey("pages")) || "null") || {};
    if (Date.now() - at < 86400000 && Array.isArray(items)) {
      snapshots.feeds = items;
      const y = Number(localStorage.getItem(profileKey("homeScroll")));
      if (Number.isFinite(y) && y > 0 && items.some((p) => p?.key === "Home/"))
        snapshots.visits = [
          { route: { tab: "Home", arg: "", title: "Home" }, y, filter: "All" },
        ];
    }
  } catch {}
}
export function clearSnapshots() {
  for (const slot of slots) {
    revision[slot]++;
    delete snapshots[slot];
    try {
      localStorage.removeItem(slotName(slot));
    } catch {
      /* Storage unavailable. */
    }
  }
}
function aad(slot: Slot) {
  return new TextEncoder().encode(slotName(slot));
}
async function recover(data: RecordData, selected: Slot[]) {
  await Promise.all(
    selected.map(async (slot) => {
      try {
        const saved = localStorage.getItem(slotName(slot));
        if (!saved) return;
        const encrypted = Uint8Array.from(atob(saved), (c) => c.charCodeAt(0));
        const bytes = await crypto.subtle.decrypt(
          {
            name: "AES-GCM",
            iv: encrypted.slice(0, 12),
            additionalData: aad(slot),
          },
          data.key,
          encrypted.slice(12),
        );
        const { at, items } = JSON.parse(new TextDecoder().decode(bytes));
        if (
          !stopped &&
          localStorage.getItem(generation) === started &&
          Array.isArray(items) &&
          (slot === "queue" || slot === "resume" || Date.now() - at < 86400000)
        )
          Object.assign(snapshots, { [slot]: items });
      } catch {
        /* Stale or evicted local data must never block sign-in. */
      }
    }),
  );
}
export function saveSnapshot<K extends Slot>(slot: K, items: Data[K]) {
  const key = localKey;
  const rev = ++revision[slot];
  Object.assign(snapshots, { [slot]: items });
  if (
    !stopped &&
    profileState().profile === "guest" &&
    (slot === "feeds" || slot === "visits")
  ) {
    try {
      if (slot === "feeds")
        localStorage.setItem(
          profileKey("pages"),
          JSON.stringify({ at: Date.now(), items }),
        );
      else {
        const home = [...snapshot("visits")]
          .reverse()
          .find((x) => x.route.tab === "Home" && !x.route.selection);
        if (home)
          localStorage.setItem(
            profileKey("homeScroll"),
            String(home.filter === "All" ? home.y : 0),
          );
      }
    } catch {}
    return;
  }
  if (!key || stopped) return;
  if (!items.length) {
    try {
      localStorage.removeItem(slotName(slot));
    } catch {
      /* Storage unavailable. */
    }
    return;
  }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = new TextEncoder().encode(
    JSON.stringify({ at: Date.now(), items }),
  );
  return crypto.subtle
    .encrypt({ name: "AES-GCM", iv, additionalData: aad(slot) }, key, bytes)
    .then((cipher) => {
      if (
        rev !== revision[slot] ||
        stopped ||
        localKey !== key ||
        localStorage.getItem(generation) !== started
      )
        return;
      let raw = "";
      const payload = new Uint8Array(iv.length + cipher.byteLength);
      payload.set(iv);
      payload.set(new Uint8Array(cipher), iv.length);
      for (let i = 0; i < payload.length; i += 8192)
        raw += String.fromCharCode(...payload.subarray(i, i + 8192));
      localStorage.setItem(slotName(slot), btoa(raw));
      return true;
    })
    .catch(() => {});
}
