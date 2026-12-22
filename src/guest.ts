import type { Client } from "./browser";
const guests = new WeakSet<Client>();
export function markGuest(user: Client) {
  guests.add(user);
}
export function isGuest(user: Client) {
  return guests.has(user);
}
// A single explicit sign-in request survives the reload that tears down
// guest playback. It must not change the default in another tab.
const promptKey = "itube-show-sign-in";
export function requestedSignIn() {
  const requested = sessionStorage.getItem(promptKey) === "1";
  sessionStorage.removeItem(promptKey);
  return requested;
}
export function leaveGuest() {
  sessionStorage.setItem(promptKey, "1");
  location.replace(location.pathname);
}
