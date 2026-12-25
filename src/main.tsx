import { tr } from "./locale";
import { hasReading } from "./Reading";
import { requestedSignIn, leaveGuest, isGuest } from "./guest";
import { guestStorage } from "./profileStorage";
import { reportError } from "./diagnostics";
import { Offline } from "./Offline";
import { loadGuestPages } from "./session";
import { useEffect, useRef, useState } from "react";
import type { Client } from "./browser";
import type { App } from "./App";
import { createRoot } from "react-dom/client";
import "./style.css";
import "./expansion.css";
import "./immersive.css";

import {
  clearSnapshots,
  snapshot,
  savedGrant,
  bindProfile,
  remember,
  forget,
} from "./session";
import {
  activate,
  ApprovalError,
  clearActivation,
  restoreActivation,
  saveActivation,
  type Activation,
} from "./activation";
function ActivationCard({
  pending,
  signal,
}: {
  pending: Activation;
  signal: AbortSignal;
}) {
  const { request } = pending;
  const [opened, markOpened] = useState(pending.opened);
  const [copying, setCopying] = useState(false);
  function handoff() {
    pending.opened = true;
    saveActivation(pending);
    markOpened(true);
  }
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
    return <p>{tr("Unrecognized activation address. Reload to try again.")}</p>;
  if (opened)
    return (
      <>
        <strong role="status">{tr("Waiting for Google approval…")}</strong>
        <p>
          {tr(
            "Approve the code once in Google, then return here. If Google says the code was already redeemed, wait here while iTube checks.",
          )}
        </p>
        <p>
          {tr(
            "If sign-in doesn't finish, close the Google tab and get a new code.",
          )}
        </p>
      </>
    );
  async function copyAndOpen() {
    setCopying(true);
    try {
      await navigator.clipboard.writeText(request.user_code);
    } catch {
      setCopying(false);
      setManual(true);
      return;
    }
    // Keep iTube alive to poll the device grant. Safari may require a
    // separate tap to open a tab after the clipboard promise resolves.
    if (signal.aborted || pending.opened) return;
    setCopying(false);
    // noopener makes even successful opens return null. Detach the
    // blank tab before navigating so we can detect a blocked popup.
    const tab = window.open("about:blank", "_blank");
    if (!tab) {
      setCopied(true);
      return;
    }
    tab.opener = null;
    tab.location.replace(request.verification_url);
    handoff();
  }
  return (
    <>
      <strong className="code">{request.user_code}</strong>
      <p>
        {manual ? tr("Press and hold the code to copy it. ") : ""}
        {tr(
          "Paste the code on Google’s page and approve. Close the Google tab to return here. iTube will finish signing in automatically.",
        )}
      </p>
      {manual || copied ? (
        <a
          href={request.verification_url}
          onClick={handoff}
          target="_blank"
          rel="noopener noreferrer"
        >
          {copied ? tr("Code copied · Open Google") : tr("Continue to Google")}
        </a>
      ) : (
        <button className="connect" onClick={copyAndOpen} disabled={copying}>
          {tr("Copy code and open Google")}
        </button>
      )}
      <small>{request.verification_url}</small>
    </>
  );
}

function Root() {
  const [newSignIn, offerImport] = useState(false);
  const [cached, showCache] = useState(false);
  const [user, login] = useState<Client>();
  const [Home, setHome] = useState<typeof App>();
  const [code, prompt] = useState<Activation>();
  const [busy, wait] = useState(true);
  const [failedRestore, failed] = useState(false);
  const [temporary, temp] = useState(false);
  const [message, say] = useState("");
  const active = useRef<AbortController | null>(null);
  async function signIn(saved?: Awaited<ReturnType<typeof savedGrant>>) {
    active.current?.abort();
    active.current = new AbortController();
    const { signal } = active.current;
    prompt(undefined);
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

      signal.throwIfAborted();
      if (saved) await yt.session.signIn(saved);
      else await activate(yt, signal, prompt, say);
      signal.throwIfAborted();
      prompt(undefined);
      await bindProfile(yt, !!saved);
      signal.throwIfAborted();
      temp(!(await remember(yt)));
      offerImport(!saved);
      yt.session.on("update-credentials", () => {
        void remember(yt)
          .then((ok) => temp(!ok))
          .catch(() => temp(true));
      });
      login(yt);
      say("");
    } catch (error) {
      if (signal.aborted) return;
      reportError("session");
      failed(!!saved);
      say(
        error instanceof ApprovalError
          ? error.message
          : saved
            ? "Couldn’t restore your session. Check your connection and retry, or sign in again."
            : "Could not sign in. Try again.",
      );
    } finally {
      if (!signal.aborted) {
        active.current?.abort();
        clearActivation();
        prompt(undefined);
        wait(false);
      }
    }
  }
  async function browseGuest(loaded = false) {
    guestStorage();
    if (!loaded) loadGuestPages();
    wait(true);
    say("");
    try {
      const [{ connect }, { App }] = await Promise.all([
        import("./browser"),
        import("./App"),
      ]);
      const yt = await connect(true);

      setHome(() => App);
      login(yt);
    } catch {
      say("Couldn’t open guest mode. Check your connection.");
    } finally {
      wait(false);
    }
  }
  async function restoreLogin() {
    wait(true);
    try {
      const showLogin = requestedSignIn();
      // Start loading the UI while IndexedDB opens. Never start a guest
      // request until we know which profile owns this launch.
      if (navigator.onLine && !showLogin)
        void Promise.all([import("./browser"), import("./App")]).catch(
          () => {},
        );
      const saved = await savedGrant(
        showLogin || !navigator.onLine ? undefined : () => showCache(true),
      );
      const activation = !saved && restoreActivation();
      if (!saved && !activation && !showLogin) {
        guestStorage();
        loadGuestPages();
      }
      if (
        !activation &&
        !showLogin &&
        (snapshot("feeds").some((p) => p.items.length) ||
          snapshot("home").length ||
          (!navigator.onLine && hasReading()))
      ) {
        showCache(true);
        if (!navigator.onLine) {
          wait(false);
          return;
        }
      }
      if (saved || activation) await signIn(saved);
      else if (showLogin) wait(false);
      else await browseGuest(true);
    } catch {
      reportError("session");
      failed(true);
      say("Couldn’t read this device’s saved sign-in.");
      wait(false);
    }
  }
  useEffect(() => {
    void restoreLogin();
    const online = () => {
      if (document.querySelector(".restoring[aria-busy=false]"))
        location.reload();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  if (user && Home)
    return (
      <>
        <Home
          user={user}
          newSignIn={newSignIn}
          logout={isGuest(user) ? leaveGuest : forget}
        />
        {temporary && (
          <button className="toast" onClick={() => temp(false)}>
            {tr("Storage unavailable. Signed in for this tab only. ×")}
          </button>
        )}
      </>
    );
  if (cached && !code && (busy || !navigator.onLine))
    return <Offline loading={busy} />;
  if (busy && !code) return null;
  return (
    <main className="welcome">
      <div className="brand">
        <img src="/icon.svg" alt="" />
        {tr("iTube")}
      </div>
      <section className="intro">
        <h1>
          {code ? tr("Connect your account") : tr("Your YouTube library")}
        </h1>
        {code ? (
          <>
            <ActivationCard pending={code} signal={active.current!.signal} />
            <button
              className="connect fresh-code"
              onClick={() => {
                clearActivation();
                void signIn();
              }}
            >
              {tr("Get a new code")}
            </button>
          </>
        ) : (
          <p>
            {tr(
              "Sign in to pick up where you left off, see recommendations and browse your subscriptions.",
            )}
          </p>
        )}
        {!busy && failedRestore && (
          <button className="connect" onClick={restoreLogin}>
            {tr("Retry saved sign-in")}
          </button>
        )}
        {!busy && (
          <button className="connect" onClick={() => signIn()}>
            {message && !failedRestore && !message.includes("guest mode")
              ? tr("Get a new code")
              : tr("Sign in to YouTube")}
          </button>
        )}
        {!busy && !code && !failedRestore && (
          <button className="guestButton" onClick={() => void browseGuest()}>
            {tr("Continue as guest")}
          </button>
        )}
        {message && <p role="status">{tr(message)}</p>}
        <small>
          {tr(
            "Guest mode uses local saves and history. YouTube still receives requests. Approve only the code shown here. Your sign-in passes through this server and stays on this device until you sign out or clear website data.",
          )}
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
import "./upgrade.css";
