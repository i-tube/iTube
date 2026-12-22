import { isGuest } from "./guest";
import { useEffect, useState } from "react";
import type { Client } from "./browser";
import { imageUrl } from "./logos";

type Profile = { name: string; handle: string; url?: string };
const profiles = new WeakMap<Client, Profile>();
const cache = new WeakMap<Client, Promise<Profile | undefined>>();
async function selected(user: Client) {
  const info = await user.account.getInfo();
  const channel = info.contents?.contents.find(
    (x) => "account_name" in x && x.is_selected,
  );
  if (channel && "account_name" in channel)
    return {
      name: channel.account_name.toString(),
      handle: channel.channel_handle?.toString() || "",
      url: imageUrl(channel.account_photo?.[0]?.url),
    };
}
export function useProfile(user: Client, enabled = true) {
  const [profile, set] = useState<Profile | undefined>(() =>
    profiles.get(user),
  );
  useEffect(() => {
    if (!enabled || isGuest(user)) return;
    let active = true;
    const job = cache.get(user) || selected(user).catch(() => undefined);
    cache.set(user, job);
    void job.then((result) => {
      if (result) profiles.set(user, result);
      else if (cache.get(user) === job) cache.delete(user);
      if (active) set(result);
    });
    return () => {
      active = false;
    };
  }, [user, enabled]);
  return profile;
}
