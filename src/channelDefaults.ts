import { profileKey } from "./profileStorage";

export type CaptionPreferences = {
  language: string;
  second?: string;
  ink?: "" | "white" | "yellow" | "cyan";
  edge?: "" | "shadow" | "outline";
  placement?: "" | "upper" | "lower";
  visible?: boolean;
  size: string;
  background: string;
  position?: "" | "top" | "raised";
};
type Defaults = {
  audio?: string;
  captions?: CaptionPreferences;
  quality?: Record<string, string>;
};
export const validChannel = (id?: string) => !!id && /^UC[-\w]{22}$/.test(id);
function load(): Record<string, Defaults> {
  try {
    return (
      JSON.parse(localStorage.getItem(profileKey("channelDefaults")) || "{}") ??
      {}
    );
  } catch {
    return {};
  }
}
export function defaults(id?: string): Defaults {
  return id && validChannel(id) ? (load()[id] ?? {}) : {};
}
export function saveDefaults(id: string, patch: Defaults) {
  if (!validChannel(id)) return;
  const all = load();
  const next = { ...all[id], ...patch };
  delete all[id];
  if (Object.values(next).some(Boolean)) all[id] = next;
  try {
    localStorage.setItem(
      profileKey("channelDefaults"),
      JSON.stringify(Object.fromEntries(Object.entries(all).slice(-200))),
    );
    return true;
  } catch {
    return false;
  }
}
