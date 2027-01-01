import { tr } from "./locale";
import { useState } from "react";
import { profilePrefix } from "./profileStorage";
const utf = new TextEncoder();
const magic = utf.encode("iTube1");
async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>) {
  if (password.length < 12) throw Error();
  const secret = await crypto.subtle.importKey(
    "raw",
    utf.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    secret,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
async function seal(input: Blob, pass: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await keyFor(pass, salt),
    await input.arrayBuffer(),
  );
  return new Blob([magic, salt, iv, encrypted], {
    type: "application/octet-stream",
  });
}
async function unlock(input: Blob, pass: string) {
  if (input.size > 5243000) throw Error();
  const bytes = new Uint8Array(await input.arrayBuffer());
  if (!magic.every((v, i) => bytes[i] === v)) throw Error();
  return new File(
    [
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.slice(22, 34) },
        await keyFor(pass, bytes.slice(6, 22)),
        bytes.slice(34),
      ),
    ],
    "restored.json",
  );
}
export function Vault({
  sync,
  snapshot,
  remoteSnapshot,
  receive,
}: {
  sync: (
    url: string,
    data: File | undefined,
    choice: string,
    send: (blob: Blob) => Promise<void>,
  ) => Promise<string>;
  snapshot: () => Blob;
  remoteSnapshot: () => Blob;
  receive: (v?: File) => Promise<void>;
}) {
  const [choice, choose] = useState("ask");
  const [pass, pw] = useState(""),
    [url, setUrl] = useState(""),
    [user, name] = useState(""),
    [token, secret] = useState(""),
    [tag, etag] = useState(""),
    [busy, set] = useState(false),
    [status, tell] = useState("");
  async function run(
    action: "export" | "put" | "get" | "file" | "sync",
    file?: File,
  ) {
    const profile = profilePrefix();
    if (busy) return;
    set(true);
    tell("");
    void receive();
    try {
      if (action === "export") {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(await seal(snapshot(), pass));
        a.download = "itube-private.bin";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        tell(tr("Keep the passphrase separate from this file."));
        return;
      }
      let data = file,
        version = "";
      if (action !== "file") {
        const dest = new URL(url);
        if (
          dest.protocol !== "https:" ||
          dest.username ||
          dest.password ||
          dest.hash ||
          dest.origin === location.origin
        )
          throw Error();
        const config = await fetch("/webdav-origin", {
          cache: "no-store",
          credentials: "omit",
          redirect: "error",
          signal: AbortSignal.timeout(6000),
        });
        if (!config.ok || (await config.text()) !== dest.origin) {
          tell(tr("WebDAV origin not enabled by this host."));
          return;
        }
        const put = action === "put";
        if (
          put &&
          tag &&
          !confirm(tr("Replace the remote backup you just opened?"))
        )
          return;
        const write = async (blob: Blob) => {
          const body = await seal(blob, pass);
          if (profilePrefix() !== profile || document.hidden) throw Error();
          const r = await fetch(dest, {
            method: "PUT",
            credentials: "omit",
            redirect: "error",
            cache: "no-store",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(25000),
            headers: {
              ...(user
                ? { Authorization: "Basic " + btoa(user + ":" + token) }
                : {}),
              ...(version ? { "If-Match": version } : { "If-None-Match": "*" }),
            },
            body,
          });
          if (r.status === 412) throw Error("conflict");
          if (!r.ok) throw Error();
        };
        const response = await fetch(dest, {
          method: put ? "PUT" : "GET",
          credentials: "omit",
          redirect: "error",
          cache: "no-store",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(25000),
          headers: {
            ...(user
              ? { Authorization: "Basic " + btoa(user + ":" + token) }
              : {}),
            ...(put
              ? tag
                ? { "If-Match": tag }
                : { "If-None-Match": "*" }
              : {}),
          },
          body: put ? await seal(remoteSnapshot(), pass) : undefined,
        });
        if (response.status === 412) {
          tell(
            tr(
              "Remote copy exists or changed. Download it before replacing it.",
            ),
          );
          return;
        }
        if (action === "sync" && response.status === 404) {
          tell(await sync(dest.href, undefined, choice, write));
          return;
        }
        if (!response.ok) throw Error();
        version = response.headers.get("ETag") || "";
        if (put) {
          etag("");
          tell(tr("Uploaded encrypted backup."));
          return;
        }
        if (Number(response.headers.get("Content-Length")) > 5243000)
          throw Error();
        const stream = response.body!.getReader(),
          chunks: BlobPart[] = [];
        let size = 0;
        for (;;) {
          const { done, value } = await stream.read();
          if (done) break;
          if ((size += value.length) > 5243000) {
            await stream.cancel();
            throw Error();
          }
          chunks.push(new Uint8Array(value));
        }
        data = new File(chunks, "remote");
        if (action === "sync") {
          if (!/^"[^"]+"$/.test(version)) {
            tell(tr("Sync requires a strong ETag from WebDAV."));
            return;
          }
          tell(await sync(dest.href, await unlock(data, pass), choice, write));
          return;
        }
      }
      const plain = await unlock(data!, pass);
      if (profile !== profilePrefix()) throw Error();
      await receive(plain);
      etag(version.startsWith('"') ? version : "");
      tell(tr("Check the restore preview below."));
    } catch (e) {
      if (e instanceof Error && e.message === "conflict") {
        tell(tr("Remote changes detected. Sync again."));
        return;
      }
      tell(
        tr(
          "Couldn’t open or save. Check the passphrase, file and WebDAV access.",
        ),
      );
    } finally {
      set(false);
    }
  }
  return (
    <details className="lab">
      <summary>{tr("Encrypted backup & WebDAV")}</summary>
      <p>
        {tr(
          "Use 12 or more characters. Lost passphrases cannot be recovered. The same groups as local backup are included.",
        )}
      </p>
      <fieldset disabled={busy}>
        <input
          aria-label={tr("Backup passphrase")}
          placeholder={tr("Backup passphrase")}
          type="password"
          autoComplete="new-password"
          value={pass}
          onChange={(e) => pw(e.target.value)}
        />
        <button disabled={pass.length < 12} onClick={() => run("export")}>
          {tr("Export encrypted file")}
        </button>
        <label>
          {tr("Open encrypted file")}
          <input
            type="file"
            disabled={pass.length < 12}
            onChange={(e) => {
              if (e.target.files?.[0]) void run("file", e.target.files[0]);
              e.target.value = "";
            }}
          />
        </label>
        <details onChange={() => etag("")}>
          <summary>{tr("Sync manually via WebDAV")}</summary>
          <p>
            {tr(
              "Requires a host-approved HTTPS origin and CORS. Use a private file URL and an app password for this server only. Credentials stay in this panel.",
            )}
          </p>
          <input
            placeholder="https://…/itube.bin"
            aria-label={tr("WebDAV file")}
            type="url"
            onChange={(e) => setUrl(e.target.value)}
          />
          <input
            placeholder={tr("WebDAV user")}
            autoComplete="off"
            onChange={(e) => name(e.target.value)}
          />
          <input
            placeholder={tr("App password")}
            type="password"
            autoComplete="off"
            onChange={(e) => secret(e.target.value)}
          />
          <button
            disabled={pass.length < 12 || !url}
            onClick={() => run("get")}
          >
            {tr("Download for review")}
          </button>
          <button
            disabled={pass.length < 12 || !url}
            onClick={() => run("put")}
          >
            {tag ? tr("Update remote copy") : tr("Upload new copy")}
          </button>
          <h3>{tr("Device sync")}</h3>
          <p>
            {tr(
              "Use a separate private file per account, distinct from your backup. Sync settings, saved videos, moments, queue and playback progress. The most recently updated position wins.",
            )}
          </p>
          <label>
            {tr("Conflicts")}
            <select value={choice} onChange={(e) => choose(e.target.value)}>
              <option value="ask">{tr("Stop and ask")}</option>
              <option value="local">{tr("Keep this device")}</option>
              <option value="server">{tr("Keep server changes")}</option>
            </select>
          </label>
          <button
            disabled={pass.length < 12 || !url}
            onClick={() => run("sync")}
          >
            {tr("Sync changes")}
          </button>
        </details>
      </fieldset>
      <small role="status">{busy ? tr("Working…") : tr(status)}</small>
    </details>
  );
}
