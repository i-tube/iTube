import type { Client } from "./browser";
import { reportError } from "./diagnostics";

type Info = Awaited<ReturnType<Client["getBasicInfo"]>>;
function usable(info: Info) {
  const tracking = info.page[0]?.playback_tracking;
  return !!(
    tracking?.videostats_playback_url && tracking.videostats_watchtime_url
  );
}

// Keep the account's progress requests separate from anonymous stream lookups.
export function watchHistory(user: Client, id: string) {
  let info: Info | undefined,
    registered = false;
  return async (time: number, active: () => boolean) => {
    let step: "history_lookup" | "history_playback" | "history_watchtime" =
      "history_lookup";
    try {
      if (!user.session.logged_in) throw Error();
      if (!info) {
        let candidate = await user.getBasicInfo(id, { client: "TV" });
        if (!active()) return;
        if (
          !usable(candidate) &&
          ["UNPLAYABLE", "OK"].includes(
            candidate.playability_status?.status || "",
          )
        ) {
          candidate = await user.getBasicInfo(id, { client: "VISIONOS" });
          if (!active()) return;
        }
        if (!usable(candidate)) {
          reportError("history_unavailable");
          return false;
        }
        info = candidate;
      }
      if (!registered) {
        step = "history_playback";
        await info.addToWatchHistory();
        registered = true;
      }
      if (!active()) return;
      step = "history_watchtime";
      await info.updateWatchTime(time);
      return true;
    } catch {
      if (active()) reportError(step);
      // A failed lookup or expired URL must not poison the next scheduled sync.
      info = undefined;
      registered = false;
      return false;
    }
  };
}
