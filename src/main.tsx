import { reportError } from "./diagnostics";
import { Thumbnail } from "./thumbnails";
import { useEffect, useState } from "react";
import type { Client } from "./browser";
import type { App } from "./App";
import { createRoot } from "react-dom/client";
import "./style.css";

import {
  clearSnapshots,
  snapshot,
  savedGrant,
  remember,
  forget,
} from "./session";
type Activation = Awaited<
  ReturnType<Client["session"]["oauth"]["getDeviceAndUserCode"]>
>;
const pendingKey = "itube-activation";
function restore(): Activation | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(pendingKey) || "null");
    if (saved?.expires > Date.now()) return saved.request;
  } catch {}
  sessionStorage.removeItem(pendingKey);
}
function ActivationCard({ request }: { request: Activation }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const url = new URL(request.verification_url);
  if (
    url.protocol !== "https:" ||
    ![
      "www.google.com",
      "accounts.google.com",
      "www.youtube.com",
      "youtube.com",
      "google.com",
    ].includes(url.hostname)
  )
    return <p>Unrecognized activation address. Reload to try again.</p>;
  async function activate() {
    try {
      await navigator.clipboard.writeText(request.user_code);
    } catch {
      setManual(true);
      return;
    }
    // Keep iTube alive to poll the device grant. Safari may require a
    // separate tap to open a tab after the clipboard promise resolves.
    setCopied(true);
    window.open(request.verification_url, "_blank", "noopener,noreferrer");
  }
  return (
    <>
      <strong className="code">{request.user_code}</strong>
      <p>
        {manual ? "Press and hold the code to copy it. " : ""}Paste the code on
        Google’s page and approve. Close the Google tab to return here. iTube
        will finish signing in automatically.
      </p>
      {manual || copied ? (
        <a
          href={request.verification_url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {copied ? "Code copied · Open Google" : "Continue to Google"}
        </a>
      ) : (
        <button className="connect" onClick={activate}>
          Copy code and open Google
        </button>
      )}
      <small>{request.verification_url}</small>
    </>
  );
}

function Root() {
  const [user, login] = useState<Client>();
  const [Home, setHome] = useState<typeof App>();
  const [code, prompt] = useState<Activation>();
  const [busy, wait] = useState(true);
  const [failedRestore, failed] = useState(false);
  const [temporary, temp] = useState(false);
  const [message, say] = useState("");
  async function signIn(saved?: Awaited<ReturnType<typeof savedGrant>>) {
    if (!saved) clearSnapshots();
    failed(false);
    wait(true);
    say("Connecting to YouTube…");
    try {
      const [{ connect }, { App }] = await Promise.all([
        import("./browser"),
        import("./App"),
      ]);
      setHome(() => App);
      const yt = await connect();

      const pending = !saved && restore();
      if (pending) {
        prompt(pending);
        say("Checking approval…");
        // A browser may discard the original page during device approval.
        // Resume polling the same device grant instead of creating a new code.
        const oauth = yt.session.oauth;
        oauth.client_id = await oauth.getClientID();
        await new Promise<void>((resolve, reject) => {
          yt.session.once("auth-error", reject);
          yt.session.once("auth", () => {
            yt.session.logged_in = true;
            resolve();
          });
          oauth.pollForAccessToken(pending);
        });
      } else {
        if (!saved)
          yt.session.once("auth-pending", (request) => {
            sessionStorage.setItem(
              pendingKey,
              JSON.stringify({
                request,
                expires: Date.now() + request.expires_in * 1000,
              }),
            );
            prompt(request);
            say("");
          });
        await yt.session.signIn(saved);
      }
      temp(!(await remember(yt)));
      yt.session.on("update-credentials", () => {
        void remember(yt)
          .then((ok) => temp(!ok))
          .catch(() => temp(true));
      });
      login(yt);
      say("");
    } catch {
      reportError("session");
      failed(!!saved);
      say(
        saved
          ? "Couldn’t restore your session. Check your connection and retry, or sign in again."
          : "Could not sign in. Try again.",
      );
    } finally {
      sessionStorage.removeItem(pendingKey);
      prompt(undefined);
      wait(false);
    }
  }
  async function restoreLogin() {
    wait(true);
    try {
      const saved = await savedGrant();
      if (saved || restore()) await signIn(saved);
      else wait(false);
    } catch {
      reportError("session");
      failed(true);
      say("Couldn’t read this device’s saved sign-in.");
      wait(false);
    }
  }
  useEffect(() => {
    void restoreLogin();
  }, []);
  if (user && Home)
    return (
      <>
        <Home user={user} logout={forget} />
        {temporary && (
          <button className="toast" onClick={() => temp(false)}>
            Storage unavailable. Signed in for this tab only. ×
          </button>
        )}
      </>
    );
  if (
    busy &&
    !code &&
    (!snapshot("home").length ||
      snapshot("visits").some((v) => v.y > 0 || v.route.tab !== "Home"))
  )
    return null;
  if (busy && !code && snapshot("home").length)
    return (
      <main className="restoring" aria-busy="true">
        <div className="brand">
          <img src="/icon.svg" alt="" />
          iTube <small role="status">Connecting…</small>
        </div>
        <div className="grid">
          {snapshot("home")
            .slice(0, 5)
            .map((v) => (
              <article key={v.id}>
                <div className="thumb">
                  <Thumbnail id={v.id} short={v.short} />
                </div>
                <div className="caption">
                  <strong>{v.title}</strong>
                  <small>{v.by}</small>
                </div>
              </article>
            ))}
        </div>
      </main>
    );
  return (
    <main className="welcome">
      <div className="brand">
        <img src="/icon.svg" alt="" />
        iTube
      </div>
      <section className="intro">
        <h1>{code ? "Connect your account" : "Your YouTube library"}</h1>
        {code ? (
          <ActivationCard request={code} />
        ) : (
          <p>
            Sign in to pick up where you left off, see recommendations and
            browse your subscriptions.
          </p>
        )}
        {!busy && failedRestore && (
          <button className="connect" onClick={restoreLogin}>
            Retry saved sign-in
          </button>
        )}
        {!busy && (
          <button className="connect" onClick={() => signIn()}>
            Sign in to YouTube
          </button>
        )}
        {message && <p role="status">{message}</p>}
        <small>
          Approve only the code shown here. Your sign-in passes through this
          server and stays on this device until you sign out or clear website
          data.
        </small>
      </section>
    </main>
  );
}
if (location.search.startsWith("?update="))
  history.replaceState(history.state, "", "/");
window.addEventListener("error", () => reportError("runtime"));
window.addEventListener("unhandledrejection", () => reportError("promise"));
createRoot(document.getElementById("root")!).render(<Root />);

if ("serviceWorker" in navigator)
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register(
        "/sw.js?app=" + encodeURIComponent(new URL(import.meta.url).pathname),
        { updateViaCache: "none" },
      )
      .catch(() => {});
  });
