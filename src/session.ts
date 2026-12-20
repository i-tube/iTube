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
export async function savedGrant(): Promise<Grant | undefined> {
  const previous = sessionStorage.getItem(legacy);
  if (previous) return JSON.parse(previous);
  const data = await record();
  if (!data || data.epoch !== started) return;
  const bytes = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.iv },
    data.key,
    data.encrypted,
  );
  return JSON.parse(new TextDecoder().decode(bytes));
}
export async function remember(yt: Client) {
  const grant = yt.session.oauth.oauth2_tokens;
  if (!grant?.access_token || !grant.refresh_token || !grant.expiry_date)
    throw Error("Missing credentials");
  if (stopped) return;
  const json = JSON.stringify(grant);
  try {
    const key = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(json),
    );
    await record({ epoch: started, key, iv, encrypted });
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
  localStorage.setItem(generation, crypto.randomUUID());
  exit();
}
