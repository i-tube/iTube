import type { Client } from "./browser";

// Bound to the encrypted grant, never a display name, mutable handle or email.
let profile = crypto.randomUUID() as string;
let legacyOwner = false;
export const profilePrefix = () => "itube:profile:" + profile + ":";
export const profileKey = (name: string) => profilePrefix() + name;
export function profileState() {
  return { profile, legacyOwner };
}
export function restoreProfile(saved: {
  profile?: string;
  legacyOwner?: boolean;
}) {
  if (saved.profile && /^(?:UC[-\w]{22}|[0-9a-f-]{36})$/.test(saved.profile)) {
    profile = saved.profile;
    legacyOwner = !!saved.legacyOwner;
    return true;
  }
  return false;
}
export async function identify(user: Client, upgrade: boolean) {
  legacyOwner = upgrade;
  profile = crypto.randomUUID();
  // Only trust an explicit ID on the selected account. A missing ID leaves
  // this sign-in isolated, even when two users have identical names.
  try {
    const response = await Promise.race([
      user.actions.execute("/account/accounts_list", { client: "TV" }),
      new Promise<undefined>((resolve) => setTimeout(resolve, 2000)),
    ]);
    if (
      !response?.success ||
      response.data?.error ||
      response.data?.responseContext?.mainAppWebResponseContext?.loggedOut ===
        true
    )
      return;
    const ids = new Set<string>();
    function visit(node: any) {
      if (!node || typeof node !== "object") return;
      const a = node.accountItem;
      if (a?.isSelected === true && !a.isDisabled) {
        const id =
          a.channelId ||
          a.externalChannelId ||
          a.serviceEndpoint?.selectActiveIdentityEndpoint?.channelId;
        if (typeof id === "string" && /^UC[-\w]{22}$/.test(id)) ids.add(id);
      } else if (!a) Object.values(node).forEach(visit);
    }
    visit(response.data.contents);
    if (ids.size === 1) profile = [...ids][0];
  } catch {}
}
const legacy =
  /^itube:(saved|search|searchPreviews|pos:[-\w]{11}|prepare|lookupOnly|mobileHome|previews|skip|rules|branding|seek|autoplay|ambient|ambientLevel|channelSpeeds|sponsorExceptions|quality:.+)$/;
export function unclaimed() {
  return legacyOwner
    ? Object.keys(localStorage).filter((k) => legacy.test(k))
    : [];
}
export function importPrevious() {
  for (const k of unclaimed()) {
    const to = profileKey(k.slice(6));
    if (localStorage.getItem(to) === null)
      localStorage.setItem(to, localStorage.getItem(k)!);
    localStorage.removeItem(k);
  }
}

export function guestStorage() {
  profile = "guest";
  legacyOwner = false;
}
