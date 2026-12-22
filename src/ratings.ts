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
  ratings.delete(id);
  if (ratings.size >= 500) ratings.delete(ratings.keys().next().value!);
  ratings.set(id, value);
  listeners.forEach((fn) => fn());
}
export function useRating(user: Client, id: string) {
  return useSyncExternalStore(subscribe, () => users.get(user)?.get(id));
}

// YouTube.js 18's InteractionManager sends a bare ID, not a LikeTarget.
export async function rateVideo(
  user: Client,
  id: string,
  value: "LIKE" | "DISLIKE" | "INDIFFERENT",
) {
  const path = {
    LIKE: "/like/like",
    DISLIKE: "/like/dislike",
    INDIFFERENT: "/like/removelike",
  }[value];
  const { success, data } = await user.actions.execute(path, {
    client: "TV",
    target: { videoId: id },
  });
  if (
    !success ||
    !data ||
    data.error ||
    data.status === "STATUS_FAILED" ||
    data.responseContext?.mainAppWebResponseContext?.loggedOut === true
  )
    throw Error();
  recordRating(user, id, value);
}
