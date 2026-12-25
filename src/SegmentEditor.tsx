import { tr } from "./locale";
import { useState, type RefObject } from "react";
import {
  categories,
  type Category,
  type Marks,
  type SkipMode,
} from "./sponsor";
import { clock, type Heat } from "./chapters";
import { read, store } from "./library";
import { validChannel } from "./channelDefaults";

type Overrides = Record<string, Partial<Record<Category, SkipMode>>>;
export function channelRules() {
  return read<Overrides>("segmentRules", {});
}
const keys = Object.keys(categories) as Category[];
type Action =
  | { vote: number; uuid: string; title: string }
  | { from: number; to: number; category: Category };
async function send(id: string, duration: number, action: Action) {
  let userID = read("contributor", "");
  if (!userID) {
    userID = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    store("contributor", userID);
    if (read("contributor", "") !== userID) throw Error();
  }
  const voting = "vote" in action;
  const url =
    "https://sponsor.ajay.app/api/" +
    (voting
      ? "voteOnSponsorTime?" +
        new URLSearchParams({
          userID,
          UUID: action.uuid,
          type: String(action.vote),
          videoID: id,
        })
      : "skipSegments");
  const response = await fetch(url, {
    method: "POST",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    ...(voting
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userID,
            videoID: id,
            videoDuration: duration,
            userAgent: "iTube",
            segments: [
              {
                category: action.category,
                actionType: "skip",
                segment: [action.from, action.to],
              },
            ],
          }),
        }),
  });
  if (!response.ok) throw Error();
  if (!voting && !(await response.json())?.[0]?.UUID) throw Error();
}
export function SegmentEditor({
  marks,
  heat,
  id,
  media,
  creator,
  overrides,
  change,
  close,
  enabled,
}: {
  marks: Marks;
  heat: Heat[];
  id: string;
  media: RefObject<HTMLMediaElement | null>;
  creator: string;
  overrides: Overrides;
  change: (r: Overrides) => void;
  close: () => void;
  enabled: boolean;
}) {
  const [category, choose] = useState<Category>("sponsor");
  const [from, start] = useState<number>(),
    [to, end] = useState<number>();
  const [action, review] = useState<Action>(),
    [result, tell] = useState(""),
    [busy, wait] = useState(false);
  const length = media.current?.duration || 0;
  const parts = marks.raw ?? marks.parts;
  const peak = heat.reduce<Heat | undefined>(
    (best, x) => (!best || x.value > best.value ? x : best),
    undefined,
  );
  const percent = (s: number) => Math.min(100, (s / length) * 100) + "%";
  const go = (t: number) => {
    if (media.current && Number.isFinite(length) && t <= length) {
      media.current.currentTime = t;
      close();
    }
  };
  const available = Number.isFinite(length) && length > 0;
  return (
    <div className="personal segmentView">
      {available && (
        <div className="segmentMap" aria-label={tr("Video timeline")}>
          {heat.map((h, i) => (
            <i
              key={i}
              style={{
                left: percent(h.time),
                width: percent((heat[i + 1]?.time ?? length) - h.time),
                height: h.value * 72 + "%",
              }}
            />
          ))}
          {parts.map((p, i) => (
            <button
              key={i}
              aria-label={
                "Jump to " + categories[p.category][0] + " " + clock(p.start)
              }
              style={{
                left: percent(p.start),
                width: percent(p.end - p.start),
                background: categories[p.category][1],
              }}
              onClick={() => go(p.start)}
            />
          ))}
        </div>
      )}
      {peak && (
        <button onClick={() => go(peak.time)}>
          {tr("Most replayed · ")}
          {clock(peak.time)}
        </button>
      )}
      {marks.highlight !== undefined && (
        <button onClick={() => go(marks.highlight!)}>
          {tr("Community highlight · ")}
          {clock(marks.highlight)}
        </button>
      )}
      {parts.length === 0 && (
        <small>
          {enabled
            ? tr("No enabled segments available.")
            : tr("SponsorBlock is disabled.")}
        </small>
      )}
      {parts.map((p, i) => (
        <section key={i}>
          <button onClick={() => go(p.start)}>
            <i style={{ background: categories[p.category][1] }} />
            {categories[p.category][0]} · {clock(p.start)} – {clock(p.end)}
          </button>
          <div className="personalChips">
            <button onClick={() => go(p.end)}>{tr("Skip to end")}</button>
            {p.uuid &&
              [1, 0].map((vote) => (
                <button
                  key={vote}
                  onClick={() => {
                    tell("");
                    review({
                      vote,
                      uuid: p.uuid!,
                      title:
                        categories[p.category][0] + " at " + clock(p.start),
                    });
                  }}
                >
                  {vote ? tr("Upvote") : tr("Downvote")}
                </button>
              ))}
          </div>
        </section>
      ))}
      {validChannel(creator) && (
        <details>
          <summary>{tr("Channel category overrides")}</summary>
          {keys.map((k) => (
            <label key={k} className="row">
              {tr(categories[k][0])}
              <select
                value={overrides[creator]?.[k] || ""}
                onChange={(e) => {
                  const patch = { ...overrides[creator] };
                  if (e.target.value) patch[k] = e.target.value as SkipMode;
                  else delete patch[k];
                  const next = { ...overrides, [creator]: patch };
                  if (!Object.keys(patch).length) delete next[creator];
                  store("segmentRules", next);
                  change(next);
                }}
              >
                <option value="">{tr("Default")}</option>
                {["Auto", "Ask", "Off"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <small>
            {tr(
              "Global Off and disabled channels take priority. Ask mode never skips automatically.",
            )}
          </small>
        </details>
      )}
      {enabled && available && (
        <details>
          <summary>{tr("Submit a segment")}</summary>
          <label className="row">
            {tr("Category")}
            <select
              value={category}
              onChange={(e) => choose(e.target.value as Category)}
            >
              {keys.map((k) => (
                <option value={k} key={k}>
                  {tr(categories[k][0])}
                </option>
              ))}
            </select>
          </label>
          <label className="row">
            {tr("From (seconds)")}
            <input
              type="number"
              step="0.01"
              min="0"
              max={length}
              value={from ?? ""}
              onChange={(e) =>
                start(e.target.value === "" ? undefined : +e.target.value)
              }
            />
          </label>
          <label className="row">
            {tr("To (seconds)")}
            <input
              type="number"
              step="0.01"
              min="0"
              max={length}
              value={to ?? ""}
              onChange={(e) =>
                end(e.target.value === "" ? undefined : +e.target.value)
              }
            />
          </label>
          <div className="personalChips">
            <button onClick={() => start(media.current!.currentTime)}>
              {tr("Mark start")}
            </button>
            <button onClick={() => end(media.current!.currentTime)}>
              {tr("Mark end")}
            </button>
          </div>
          <small>
            {from?.toFixed(2) ?? "—"}
            {tr(" to ")}
            {to?.toFixed(2) ?? "—"}
            {tr(" seconds")}
          </small>
          <button
            disabled={
              from === undefined ||
              to === undefined ||
              from < 0 ||
              from >= to ||
              to > length
            }
            onClick={() => {
              tell("");
              review({ from: from!, to: to!, category });
            }}
          >
            {tr("Review segment")}
          </button>
          <a
            href="https://wiki.sponsor.ajay.app/w/Guidelines"
            target="_blank"
            rel="noreferrer"
          >
            {tr("SponsorBlock guidelines ↗")}
          </a>
        </details>
      )}
      {enabled && action && (
        <div
          className="publish"
          role="group"
          aria-label={tr("Confirm contribution")}
        >
          <strong>
            {"vote" in action
              ? (action.vote ? "Upvote " : "Downvote ") + action.title
              : categories[action.category][0] +
                " · " +
                action.from.toFixed(2) +
                "–" +
                action.to.toFixed(2) +
                " s"}
          </strong>
          <p>
            {tr(
              "This sends the video ID, your contribution and a persistent profile ID directly to SponsorBlock. Segments are public. The service receives your IP address.",
            )}
          </p>
          <button
            disabled={busy}
            onClick={async () => {
              wait(true);
              try {
                await send(id, length, action);
                tell(tr("Sent to SponsorBlock"));
                if ("from" in action) {
                  start(undefined);
                  end(undefined);
                }
              } catch {
                tell(
                  tr(
                    "Couldn’t confirm the contribution. Check before trying again.",
                  ),
                );
              } finally {
                wait(false);
                review(undefined);
              }
            }}
          >
            {tr("Confirm and send")}
          </button>
          <button disabled={busy} onClick={() => review(undefined)}>
            {tr("Cancel")}
          </button>
        </div>
      )}
      {result && <p role="status">{result}</p>}
    </div>
  );
}
