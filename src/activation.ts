import type { Client } from "./browser";

type Code = Awaited<
  ReturnType<Client["session"]["oauth"]["getDeviceAndUserCode"]>
>;
export type Activation = {
  request: Code;
  expires: number;
  opened: boolean;
  next: number;
  interval: number;
};
const key = "itube-activation";
export function clearActivation() {
  sessionStorage.removeItem(key);
}
export function saveActivation(pending: Activation) {
  sessionStorage.setItem(key, JSON.stringify(pending));
}
export function restoreActivation(): Activation | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || "null");
    if (saved?.expires > Date.now() && saved.request?.device_code) {
      // Older versions didn't track the handoff. Check first on upgrades.
      return {
        ...saved,
        opened: saved.opened ?? true,
        next: saved.next ?? 0,
        interval: saved.interval || delay(saved.request),
      };
    }
  } catch {
    /* Discard an unreadable or expired attempt. */
  }
  clearActivation();
}
function delay(code: Code) {
  return Math.max(1, Number(code.interval) || 5) * 1000;
}

export class ApprovalError extends Error {}

// YouTube.js uses a non-cancellable interval. Keep just one request in flight,
// including across a return from Google, and honor the issuer's polling delay.
function waitForPoll(pending: Activation, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    let timer = 0;
    function cleanup() {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
      signal.removeEventListener("abort", cancel);
    }
    function cancel() {
      cleanup();
      reject(signal.reason);
    }
    function check() {
      clearTimeout(timer);
      if (signal.aborted) return cancel();
      const now = Date.now();
      if (
        now >= pending.expires ||
        (!document.hidden && navigator.onLine && now >= pending.next)
      ) {
        cleanup();
        resolve();
        return;
      }
      const until =
        document.hidden || !navigator.onLine
          ? pending.expires
          : Math.min(pending.next, pending.expires);
      timer = window.setTimeout(check, until - now);
    }
    document.addEventListener("visibilitychange", check);
    for (const event of ["pageshow", "focus", "online"])
      window.addEventListener(event, check);
    signal.addEventListener("abort", cancel, { once: true });
    check();
  });
}

export async function activate(
  yt: Client,
  signal: AbortSignal,
  display: (p: Activation) => void,
  status: (s: string) => void,
) {
  const oauth = yt.session.oauth;
  const client = (oauth.client_id = await oauth.getClientID());
  signal.throwIfAborted();
  let pending = restoreActivation();
  if (!pending) {
    const request = await oauth.getDeviceAndUserCode();
    signal.throwIfAborted();
    if (!request.device_code || !request.user_code || !(request.expires_in > 0))
      throw Error();
    const interval = delay(request);
    pending = {
      request,
      expires: Date.now() + request.expires_in * 1000,
      opened: false,
      interval,
      next: Date.now() + interval,
    };
    saveActivation(pending);
  }
  display(pending);
  status("");
  const expired = "This code has expired. Get a new code to continue.";
  while (true) {
    await waitForPoll(pending, signal);
    signal.throwIfAborted();
    if (Date.now() >= pending.expires) throw new ApprovalError(expired);
    pending.next = Date.now() + pending.interval;
    saveActivation(pending);
    let result;
    try {
      const response = await yt.session.http.fetch_function(
        oauth.AUTH_SERVER_TOKEN_URL,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal:
            typeof AbortSignal.any === "function"
              ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
              : signal,
          body: JSON.stringify({
            client_id: client.client_id,
            client_secret: client.client_secret,
            code: pending.request.device_code,
            grant_type: "http://oauth.net/grant_type/device/1.0",
          }),
        },
      );
      result = await response.json();
    } catch {
      signal.throwIfAborted();
      status("Connection interrupted. Retrying approval…");
      pending.next = Date.now() + Math.max(5000, pending.interval);
      saveActivation(pending);
      continue;
    }
    signal.throwIfAborted();
    status("");
    if (result.error === "slow_down") pending.interval += 5000;
    if (
      result.error === "authorization_pending" ||
      result.error === "slow_down"
    ) {
      pending.next = Date.now() + pending.interval;
      saveActivation(pending);
      continue;
    }
    if (result.error === "expired_token") throw new ApprovalError(expired);
    if (result.error === "access_denied")
      throw new ApprovalError(
        "Approval declined. Get a new code if you want to try again.",
      );
    if (result.error || !result.access_token || !result.refresh_token)
      throw new ApprovalError(
        "Google couldn’t finish this sign-in. Get a new code instead of reusing the old one.",
      );
    await yt.session.signIn(result);
    return;
  }
}
