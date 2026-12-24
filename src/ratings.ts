import { useSyncExternalStore } from "react";
import type { Client } from "./browser";
type Rating = { value?: string; pending: boolean };
const users = new WeakMap<Client, Map<string, Rating>>();
const current = (user: Client, id: string) => users.get(user)?.get(id);
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function publish(user: Client, id: string, state: Rating) {
  const ratings = users.get(user) ?? new Map<string, Rating>();
  users.set(user, ratings);

  ratings.delete(id);
  if (ratings.size >= 500) {
    const first = [...ratings].find(([, v]) => !v.pending);
    if (first) ratings.delete(first[0]);
  }
  ratings.set(id, state);
  listeners.forEach((fn) => fn());
}
// A watch response may arrive after a newer tap, even after its write completes.
export function beginRatingRead(user: Client, id: string) {
  const before = current(user, id);
  return (value: string) => {
    if (
      !before?.pending &&
      current(user, id) === before &&
      before?.value !== value
    )
      publish(user, id, { value, pending: false });
  };
}
export function useRating(user: Client, id: string) {
  const state = useSyncExternalStore(subscribe, () => current(user, id));
  return { rating: state?.value, pending: !!state?.pending };
}

// YouTube.js 18's InteractionManager sends a bare ID, not a LikeTarget.
export async function rateVideo(
  user: Client,
  id: string,
  value: "LIKE" | "DISLIKE" | "INDIFFERENT",
) {
  const previous = current(user, id);
  if (previous?.pending) throw Error("Rating in progress");
  publish(user, id, { value, pending: true });
  try {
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
    publish(user, id, { value, pending: false });
  } catch (error) {
    publish(user, id, { value: previous?.value, pending: false });
    throw error;
  }
}
