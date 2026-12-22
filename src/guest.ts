import type { Client } from "./browser";
const guests = new WeakSet<Client>();
export function markGuest(user: Client) {
  guests.add(user);
}
export function isGuest(user: Client) {
  return guests.has(user);
}
const flag = "itube-guest";
export const guestLaunch = () => localStorage.getItem(flag) === "1";
export function enterGuest() {
  localStorage.setItem(flag, "1");
}
export function leaveGuest() {
  localStorage.removeItem(flag);
  location.replace(location.pathname);
}
