import { useEffect, useState } from "react";
import { connect, type Client } from "./browser";
import { App } from "./App";
import { createRoot } from "react-dom/client";
import "./style.css";

const account = connect();
void account.catch(() => {});
const credentials = "itube-session";
function remember(yt: Client) {
  try {
    sessionStorage.setItem(
      credentials,
      JSON.stringify(yt.session.oauth.oauth2_tokens),
    );
  } catch {}
}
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
  const [code, prompt] = useState<Activation>();
  const [busy, wait] = useState(() => !!sessionStorage.getItem(credentials));
  const [message, say] = useState("");
  async function signIn(saved?: string) {
    wait(true);
    say("Connecting to YouTube…");
    try {
      const yt = await account;
      yt.session.on("update-credentials", () => remember(yt));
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
        await yt.session.signIn(saved ? JSON.parse(saved) : undefined);
      }
      remember(yt);
      login(yt);
      say("");
    } catch {
      sessionStorage.removeItem(credentials);
      say("Could not sign in. Reload and try again.");
    } finally {
      sessionStorage.removeItem(pendingKey);
      prompt(undefined);
      wait(false);
    }
  }
  useEffect(() => {
    const saved = sessionStorage.getItem(credentials);
    if (saved || restore()) void signIn(saved || undefined);
  }, []);
  if (user)
    return (
      <App
        user={user}
        logout={() => {
          sessionStorage.removeItem(credentials);
          location.replace(location.pathname);
        }}
      />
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
        {!busy && (
          <button className="connect" onClick={() => signIn()}>
            Sign in to YouTube
          </button>
        )}
        {message && <p role="status">{message}</p>}
        <small>
          Approve only the code shown here. Your sign-in passes through this
          server and stays in this browser session.
        </small>
      </section>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Root />);
