import type { Client } from "./browser";
import { reportError } from "./diagnostics";

type Info = Awaited<ReturnType<Client["getBasicInfo"]>>;
function usable(info: Info) {
  const tracking = info.page[0]?.playback_tracking;
  return !!(
    tracking?.videostats_playback_url && tracking.videostats_watchtime_url
  );
}

// Keep upstream response bodies and credentials out of diagnostics.
export class HistoryResponseError extends Error {
  constructor(readonly status: number) {
    super("History request failed");
  }
}

async function metadata(user: Client, id: string, active: () => boolean) {
  try {
    const tv = await user.getBasicInfo(id, { client: "TV" });
    if (
      usable(tv) ||
      !["OK", "UNPLAYABLE"].includes(tv.playability_status?.status || "")
    )
      return tv;
  } catch (error) {
    // A client-specific bad request or incomplete tracking object can fail
    // before YouTube.js returns a parsed player. Never retry auth or quota failures here.
    if (
      !(error instanceof HistoryResponseError && error.status === 400) &&
      !(error instanceof TypeError || error instanceof SyntaxError)
    )
      throw error;
  }
  if (active() && user.session.logged_in)
    return user.getBasicInfo(id, { client: "VISIONOS" });
}

// Keep the account's progress requests separate from anonymous stream lookups.
export function watchHistory(user: Client, id: string) {
  let info: Info | undefined,
    registered = false,
    failures = 0,
    retryAt = 0;
  return async (time: number, active: () => boolean) => {
    if (!active() || Date.now() < retryAt) return;
    let step: Parameters<typeof reportError>[0] = "history_lookup";
    try {
      if (!user.session.logged_in) throw new HistoryResponseError(401);
      if (!info) {
        const candidate = await metadata(user, id, active);
        if (!active()) return;
        if (!candidate || !user.session.logged_in)
          throw new HistoryResponseError(401);
        if (!usable(candidate)) {
          step = "history_unavailable";
          throw Error();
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
      failures = retryAt = 0;
      return true;
    } catch (error) {
      if (!active()) return;
      let delay = 0;
      if (error instanceof HistoryResponseError) {
        if (error.status === 401 || error.status === 403) step = "history_auth";
        else if (error.status === 429) step = "history_limited";
        else if (
          error.status >= 400 &&
          error.status < 500 &&
          error.status !== 408
        )
          step = "history_rejected";
        if (step !== "history_lookup") delay = 120000;
      }
      reportError(step);
      // Allow one ordinary retry for transient failures, then back off per
      // video. The next eligible sync uses the current position, never a queue.
      failures++;
      if (failures > 1)
        delay = Math.max(delay, Math.min(600000, 60000 * 2 ** (failures - 2)));
      retryAt = Date.now() + delay;
      info = undefined;
      registered = false;
      return false;
    }
  };
}
