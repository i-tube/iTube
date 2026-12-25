import { tr } from "./locale";
import { useState } from "react";
import {
  accepted,
  browse,
  type Video,
  type Page,
  type Client,
} from "./browser";
import { profileKey } from "./profileStorage";
import { read, store } from "./library";
type Follow = { id: string; name: string };
const channelId = /^UC[-\w]{22}$/;
function guestValue<T>(key: string, fallback: T): T {
  try {
    return (
      JSON.parse(
        localStorage.getItem("itube:profile:guest:" + key) || "null",
      ) ?? fallback
    );
  } catch {
    return fallback;
  }
}
function follows() {
  return guestValue<Follow[]>("following", []).filter((f) =>
    channelId.test(f.id),
  );
}
export function FollowButton({ video }: { video: Video }) {
  const [active, show] = useState(() =>
    follows().some((f) => f.id === video.channel),
  );
  if (!channelId.test(video.channel)) return null;
  return (
    <button
      className="subscribe"
      aria-pressed={active}
      title={tr("Follow on this device")}
      onClick={() => {
        const rest = follows().filter((f) => f.id !== video.channel);
        store(
          "following",
          active ? rest : [{ id: video.channel, name: video.by }, ...rest],
        );
        show(follows().some((f) => f.id === video.channel));
      }}
    >
      {active ? tr("Following") : tr("Follow")}
    </button>
  );
}
export function Following({
  open,
}: {
  open: (tab: string, arg: string, title: string) => void;
}) {
  const [list, set] = useState(follows);
  if (!list.length) return null;
  return (
    <>
      <h2>{tr("Following on this device")}</h2>
      {list.map((f) => (
        <div key={f.id} className="row">
          <button onClick={() => open("Channel", f.id, f.name)}>
            {f.name}
          </button>
          <button
            onClick={() => {
              const next = list.filter((x) => x.id !== f.id);
              store("following", next);
              set(next);
            }}
          >
            {tr("Unfollow")}
          </button>
        </div>
      ))}
    </>
  );
}
// Rank on-device. Only request a public channel when anonymous Home is empty.
export async function personalize(
  user: Client,
  page: Page,
  current: () => boolean,
) {
  if (!read("personalize", true)) return;
  const history = read<Video[]>("history", []).slice(0, 40);
  const saved = read<Video[]>("saved", []).slice(0, 40);
  const channels = new Set(follows().map((f) => f.id));
  const watched = new Set(history.map((v) => v.id));
  const weight = new Map<string, number>();
  const words = (v: Video) =>
    new Set((v.title || "").toLowerCase().match(/[\p{L}\p{N}]{5,}/gu) ?? []);
  for (const v of [...history, ...saved]) {
    for (const key of [v.channel, ...words(v)])
      if (key) weight.set(key, (weight.get(key) || 0) + 1);
  }
  if (!page.items.length && current()) {
    const ids = [
      ...new Set(
        [
          ...channels,
          ...saved.map((v) => v.channel),
          ...history.map((v) => v.channel),
        ].filter((id) => channelId.test(id)),
      ),
    ];
    if (!ids.length) return;
    const cursor = read("guestCursor", 0);
    const id = ids[cursor % ids.length];
    store("guestCursor", cursor + 1);
    const result = await browse(user, "Channel", id).catch(() => undefined);
    if (!current() || !result?.items.length) return;
    page.items = result.items.slice(0, 24).map((v) => ({
      ...v,
      channel: v.channel || id,
      by: v.by || result.channelInfo?.name || "",
      avatar: v.avatar || result.channelInfo?.picture,
    }));
    page.layout = page.items.map((v) =>
      v.short ? { kind: "shorts", ids: [v.id] } : { kind: "video", id: v.id },
    );
  }
  const scores = new Map(
    page.items.map((v) => [
      v.id,
      (channels.has(v.channel) ? 12 : 0) +
        Math.min(8, (weight.get(v.channel) || 0) * 2) +
        Math.min(5, [...words(v)].filter((w) => weight.has(w)).length) -
        (watched.has(v.id) ? 30 : 0),
    ]),
  );
  const compare = (a: string, b: string) =>
    (scores.get(b) ?? 0) - (scores.get(a) ?? 0);
  const ids =
    page.layout
      ?.flatMap((r) => (r.kind === "video" ? [r.id] : []))
      .sort(compare) ?? [];
  let i = 0;
  page.layout = page.layout?.map((r) =>
    r.kind === "video"
      ? { ...r, id: ids[i++] }
      : r.kind === "shorts"
        ? { ...r, ids: [...r.ids].sort(compare) }
        : r,
  );
  page.items.sort((a, b) => compare(a.id, b.id));
}
const preferences = [
  "appearance",
  "mobileHome",
  "seek",
  "autoplay",
  "ambient",
  "ambientLevel",
  "previews",
  "prepare",
  "lookupOnly",
  "quality:Default",
  "quality:Cellular",
  "quality:Wi-Fi",
];
export function GuestImport({
  user,
  close,
}: {
  user: Client;
  close: () => void;
}) {
  const videos = guestValue<Video[]>("saved", []);
  const channels = follows();
  const prefs = preferences.filter((k) => guestValue(k, null) !== null);
  const [book, setBook] = useState(!!videos.length);
  const [settings, setSettings] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [done, finish] = useState(false);
  if (!videos.length && !channels.length && !prefs.length) return null;
  async function apply() {
    if (
      selected.length &&
      !confirm(
        "Subscribe on YouTube to " + selected.length + " selected channel(s)?",
      )
    )
      return;
    wait(true);
    const failed: string[] = [];
    try {
      if (book) {
        const saved = read<Video[]>("saved", []);
        const all = new Map(saved.map((v) => [v.id, v]));
        for (const v of videos) if (!all.has(v.id)) all.set(v.id, v);
        localStorage.setItem(
          profileKey("saved"),
          JSON.stringify([...all.values()]),
        );
      }
      if (settings)
        for (const k of prefs)
          if (localStorage.getItem(profileKey(k)) === null)
            localStorage.setItem(
              profileKey(k),
              JSON.stringify(guestValue(k, null)),
            );
      for (const id of selected) {
        try {
          if (
            !accepted(
              await user.actions.execute("/subscription/subscribe", {
                client: "TV",
                channelIds: [id],
                params: "EgIIAhgA",
              }),
            )
          )
            failed.push(id);
        } catch {
          failed.push(id);
        }
      }
      select(failed);
      if (failed.length) {
        say(
          "Could not confirm " +
            failed.length +
            " subscription(s). Only those remain selected.",
        );
        return;
      }
      store("guestOffered", true);
      finish(true);
    } catch {
      say("Storage unavailable. Check available space and retry.");
    } finally {
      wait(false);
    }
  }
  return (
    <div className="list">
      <small>
        {tr(
          "Only import your own guest data from this installation. Guest history stays separate. Original guest data is kept.",
        )}
      </small>
      {done ? (
        <button onClick={() => location.reload()}>
          {tr("Import complete · Reload iTube")}
        </button>
      ) : (
        <>
          <fieldset disabled={busy} className="guestChoices">
            {!!videos.length && (
              <label className="row">
                {tr("Merge ")}
                {videos.length}
                {tr(" local bookmarks")}
                <input
                  type="checkbox"
                  checked={book}
                  onChange={(e) => setBook(e.target.checked)}
                />
              </label>
            )}
            {!!prefs.length && (
              <label className="row">
                {tr("Copy missing playback and layout preferences")}
                <input
                  type="checkbox"
                  checked={settings}
                  onChange={(e) => setSettings(e.target.checked)}
                />
              </label>
            )}
            {!!channels.length && <strong>{tr("Subscribe on YouTube")}</strong>}
            {channels.map((f) => (
              <label key={f.id} className="row">
                {f.name}
                <input
                  type="checkbox"
                  checked={selected.includes(f.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...selected, f.id]
                        : selected.filter((id) => id !== f.id),
                    )
                  }
                />
              </label>
            ))}
          </fieldset>
          <small role="status">{tr(message)}</small>
          <button
            disabled={busy || !(book || settings || selected.length)}
            onClick={apply}
          >
            {busy ? tr("Importing…") : tr("Import selected")}
          </button>
          <button disabled={busy} onClick={close}>
            {tr("Cancel")}
          </button>
        </>
      )}
    </div>
  );
}
export function hasGuestData() {
  return (
    follows().length ||
    guestValue<Video[]>("saved", []).length ||
    preferences.some((k) => guestValue(k, null) !== null)
  );
}
