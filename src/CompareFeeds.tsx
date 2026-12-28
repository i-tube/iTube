import { tr } from "./locale";
import { useState } from "react";
import { ListChecks } from "lucide-react";
import { browse, type Client, type Page } from "./browser";

function summary(p: Page | undefined) {
  if (!p) return "Unavailable";
  const videos = p.items.filter((v) => !v.short);
  return [
    p.authenticated ? "Signed in" : "Sign-in unconfirmed",
    videos.length + " videos",
    p.items.length - videos.length + " Shorts",
    (p.extras || 0) + " other cards",
    (p.topics?.length || 0) + " topics",
    p.token ? "more pages" : "no next page",
  ].join(" · ");
}
type Report = {
  tv: string;
  mobile: string;
  desktop: string;
  overlap: string;
  source: "TV" | "MWEB";
};
const decisions = new WeakMap<Client, Report>();
function preferMobile(tv?: Page, mobile?: Page) {
  if (!tv?.authenticated || !mobile?.authenticated || !mobile.token)
    return false;
  const count = (p: Page) => p.items.filter((v) => !v.short).length;
  if (!count(tv) || count(mobile) < count(tv)) return false;
  const features = (p: Page) => [
    p.items.length - count(p),
    p.topics?.length || 0,
    p.extras || 0,
  ];
  const a = features(tv),
    b = features(mobile);
  return b.every((n, i) => n >= a[i]) && b.some((n, i) => n > a[i]);
}

// Compare only on request. Never delay first paint or
// send a continuation to a client other than the one which issued it.
export async function refreshHome(user: Client, active: () => boolean) {
  const prior = decisions.get(user);
  if (prior?.source === "MWEB") {
    const next = await browse(user, "Home", "", undefined, "All", "MWEB").catch(
      () => undefined,
    );
    if (!active()) throw Error();
    if (next?.authenticated && next.items.length && next.token) return next;
    decisions.set(user, { ...prior, source: "TV" });
  }
  const tv = await browse(user, "Home", "");
  if (!active()) throw Error();
  return tv;
}

async function compareHome(user: Client) {
  if (!user.session.logged_in) throw Error();
  const tv = await browse(user, "Home", "", undefined, "All", "TV").catch(
    () => undefined,
  );
  return assess(user, tv);
}
async function assess(user: Client, tv: Page | undefined) {
  if (document.hidden || !user.session.logged_in) throw Error();
  const mobile = await browse(user, "Home", "", undefined, "All", "MWEB").catch(
    () => undefined,
  );
  if (document.hidden || !user.session.logged_in) throw Error();
  // Diagnostic only. The TV OAuth grant is not documented for WEB.
  const desktop = await browse(user, "Home", "", undefined, "All", "WEB").catch(
    () => undefined,
  );
  const top = (p?: Page) =>
    p?.items
      .filter((v) => !v.short)
      .slice(0, 10)
      .map((v) => v.id) || [];
  const a = top(tv),
    b = top(mobile);
  const n = Math.min(a.length, b.length);
  if (document.hidden || !user.session.logged_in) throw Error();
  const report: Report = {
    source: preferMobile(tv, mobile) ? "MWEB" : "TV",
    tv: summary(tv),
    mobile: summary(mobile),
    desktop: summary(desktop),
    overlap: n
      ? a.slice(0, n).filter((id) => b.slice(0, n).includes(id)).length +
        " shared in the first " +
        n +
        " · " +
        a.slice(0, n).filter((id, i) => b[i] === id).length +
        " in the same position"
      : "No comparable results",
  };
  decisions.set(user, report);
  return report;
}

export function CompareFeeds({ user }: { user: Client }) {
  const [report, set] = useState<Report | undefined>(() => decisions.get(user));
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  async function run() {
    wait(true);
    fail(false);
    set(undefined);
    try {
      set(await compareHome(user));
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button data-setting="compare" disabled={busy} onClick={run}>
        <ListChecks />
        {busy ? tr("Comparing Home feeds…") : tr("Compare Home feeds")}
      </button>
      {report && (
        <section role="status" className="feedComparison">
          <strong>{tr("TV")}</strong>
          <p>{report.tv}</p>
          <strong>{tr("Mobile web")}</strong>
          <p>{report.mobile}</p>
          <p>{report.overlap}</p>
          <strong>{tr("Desktop web · diagnostic only")}</strong>
          <p>{report.desktop}</p>
          <strong>
            {tr("Next Home refresh · ")}
            {report.source === "MWEB" ? tr("Mobile web") : tr("TV")}
          </strong>
        </section>
      )}
      {error && (
        <small role="alert">
          {tr("Comparison interrupted. Try again with iTube open.")}
        </small>
      )}
      <small>
        {tr(
          "Checks TV, mobile web and desktop web with your YouTube session. Results stay on this device.",
        )}
      </small>
    </>
  );
}
