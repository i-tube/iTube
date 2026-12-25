import { useSyncExternalStore } from "react";
import type { Client } from "./browser";

// Drafts and confirmed actions survive closing the sheet, never a new login.
type State = {
  draft?: string;
  busy?: boolean;
  rating?: string;
  sent?: string;
  error?:
    | boolean
    | "comment_lookup"
    | "comment_unavailable"
    | "comment_rejected"
    | "comment_unconfirmed";
};
const empty: State = {};
const sessions = new WeakMap<Client, Map<string, State>>();
const listeners = new Set<() => void>();
function subscribe(change: () => void) {
  listeners.add(change);
  return () => {
    listeners.delete(change);
  };
}
export function useCommentState(user: Client, key: string) {
  const rows = sessions.get(user) ?? new Map<string, State>();
  sessions.set(user, rows);
  const state = useSyncExternalStore(subscribe, () => rows.get(key) ?? empty);
  function patch(delta: State) {
    if (delta.busy && rows.get(key)?.busy) return false;
    const next = { ...rows.get(key), ...delta };
    rows.delete(key);
    if (rows.size >= 60) {
      const first = [...rows].find(([, v]) => !v.busy);
      if (first) rows.delete(first[0]);
    }
    rows.set(key, next);
    listeners.forEach((fn) => fn());
    return true;
  }
  return [state, patch] as const;
}
