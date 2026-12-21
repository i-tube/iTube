import { useSyncExternalStore } from "react";
import type { Client } from "./browser";
const users = new WeakMap<Client, Map<string, string>>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function recordRating(user: Client, id: string, value: string) {
  const ratings = users.get(user) ?? new Map<string, string>();
  users.set(user, ratings);
  if (ratings.get(id) === value) return;
  ratings.set(id, value);
  listeners.forEach((fn) => fn());
}
export function useRating(user: Client, id: string) {
  return useSyncExternalStore(subscribe, () => users.get(user)?.get(id));
}
