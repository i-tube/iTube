import { useSyncExternalStore } from "react";
import type { Client } from "./browser";

// A drawer can unmount while its write is in flight. Scope locks to the
// signed-in client and resource, so reopening never starts a duplicate write.
const sessions = new WeakMap<Client, Map<string, boolean>>();
const listeners = new Set<() => void>();
function listen(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function usePending(client: Client, key: string) {
  const rows = sessions.get(client) ?? new Map<string, boolean>();
  sessions.set(client, rows);
  const value = useSyncExternalStore(listen, () => rows.get(key));
  function start(next: boolean) {
    if (rows.has(key)) return;
    rows.set(key, next);
    listeners.forEach((f) => f());
    return () => {
      rows.delete(key);
      listeners.forEach((f) => f());
    };
  }
  return { value, start };
}
