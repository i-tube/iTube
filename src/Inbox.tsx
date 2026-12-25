import { tr } from "./locale";
import { reportError } from "./diagnostics";
import { accepted } from "./browser";
import { useContext, useState, useEffect } from "react";
import { Bell, RotateCw } from "lucide-react";
import { Context, Sheet, Thumbnail } from "./library";
import { field, label, type Client, type Video } from "./browser";

type Notice = {
  id: string;
  text: string;
  time: string;
  unread: boolean;
  video?: Video;
  channel?: string;
};
function entries(data: any) {
  const rows = new Map<string, Notice>();
  function visit(node: any) {
    if (!node || typeof node !== "object") return;
    const r = node.notificationRenderer;
    if (!r) {
      Object.values(node).forEach(visit);
      return;
    }
    const endpoint = r.navigationEndpoint;
    const reel = field(endpoint, "reelWatchEndpoint");
    const id = reel?.videoId || field(endpoint, "watchEndpoint")?.videoId;
    const channel = [endpoint, r.shortMessage, r.contextualMenu]
      .map((part) => field(part, "browseEndpoint")?.browseId)
      .find((id) => /^UC[-\w]{22}$/.test(id));
    const text = label(r.shortMessage);
    const time = label(r.sentTimeText);
    const key = r.notificationId || [text, id, time].join("/");
    if (!text) return;
    rows.set(key, {
      id: key,
      text,
      time,
      unread: r.read === false,
      video:
        typeof id === "string" && /^[-\w]{11}$/.test(id)
          ? {
              id,
              short: !!reel,
              title: text,
              by: "",
              channel: "",
              stats: "",
              progress: 0,
              duration: "",
            }
          : undefined,
      channel: /^UC[-\w]{22}$/.test(channel) ? channel : undefined,
    });
  }
  visit(data);
  return [...rows.values()];
}
export async function inbox(user: Client) {
  for (const client of ["TV", "WEB"] as const) {
    try {
      const r = await user.actions.execute(
        "/notification/get_notification_menu",
        {
          client,
          notificationsMenuRequestType: "NOTIFICATIONS_MENU_REQUEST_TYPE_INBOX",
        },
      );
      if (!accepted(r)) continue;
      const notices = entries(r.data);
      if (
        notices.length ||
        (field(r.data, "multiPageMenuRenderer") &&
          field(r.data, "sectionListRenderer"))
      )
        return notices;
    } catch {}
  }
  throw Error();
}
export function Inbox({
  openChannel,
  toggle,
  visible,
}: {
  openChannel: (id: string) => void;
  toggle: (show: boolean) => void;
  visible: boolean;
}) {
  const { user, play } = useContext(Context);
  const [unseen, count] = useState(0);
  const [rows, set] = useState<Notice[]>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    if (visible) {
      set(undefined);
      fail(false);
      void inbox(user)
        .then((list) => {
          if (active) {
            set(list);
            count(0);
          }
        })
        .catch(() => {
          if (active) {
            reportError("inbox");
            fail(true);
          }
        });
    }
    return () => {
      active = false;
    };
  }, [visible, user, attempt]);
  useEffect(() => {
    if (visible) return;
    let active = true;
    async function check() {
      if (document.hidden || !navigator.onLine) return;
      try {
        const r = await user.actions.execute("/notification/get_unseen_count", {
          client: "TV",
        });
        const n = Number(
          r.data?.unseenCount ??
            field(r.data, "updateNotificationsUnseenCountAction")?.unseenCount,
        );
        if (accepted(r) && active && Number.isInteger(n) && n >= 0) count(n);
      } catch {}
    }
    const timer = setTimeout(check, 4000);
    const repeat = setInterval(check, 300000);
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(repeat);
    };
  }, [user, visible]);
  const groups =
    rows &&
    [true, false]
      .map((unread) => ({
        unread,
        items: rows.filter((n) => n.unread === unread),
      }))
      .filter((g) => g.items.length);
  return (
    <>
      <button
        className="inboxBell"
        aria-label={tr("Notifications")}
        onClick={() => toggle(true)}
      >
        <Bell />
        {unseen > 0 && <b>{unseen > 9 ? "9+" : unseen}</b>}
      </button>
      {visible && (
        <Sheet title={tr("Notifications")} close={() => toggle(false)}>
          <div className="list inbox">
            {error ? (
              <p role="alert">
                {tr("This YouTube session couldn’t load notifications.")}
              </p>
            ) : !rows ? (
              <p role="status">{tr("Loading notifications…")}</p>
            ) : !rows.length ? (
              <p>{tr("No notifications yet.")}</p>
            ) : (
              groups?.map(({ unread, items }) => (
                <section key={String(unread)}>
                  <h3>{unread ? "Unread · " + items.length : tr("Earlier")}</h3>
                  {items.map((n) => (
                    <div className="noticeRow" key={n.id}>
                      <button
                        className="noticeMain"
                        disabled={!n.video && !n.channel}
                        onClick={() => {
                          toggle(false);
                          if (n.video) play(n.video);
                          else if (n.channel) openChannel(n.channel);
                        }}
                      >
                        <span
                          className="noticeDot"
                          aria-label={n.unread ? tr("Unread") : undefined}
                          data-unread={n.unread}
                        />
                        <span>
                          {n.text}
                          <small>{n.time}</small>
                        </span>
                        {n.video && (
                          <span className="thumb">
                            <Thumbnail id={n.video.id} short={n.video.short} />
                          </span>
                        )}
                      </button>
                      {n.channel && n.video && (
                        <button
                          className="noticeChannel"
                          onClick={() => {
                            toggle(false);
                            openChannel(n.channel!);
                          }}
                        >
                          {tr("View channel")}
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              ))
            )}
            {(rows || error) && (
              <button onClick={() => retry((x) => x + 1)}>
                <RotateCw />
                {tr("Refresh notifications")}
              </button>
            )}
            <a
              target="_blank"
              rel="noreferrer"
              href="https://www.youtube.com/feed/notifications"
            >
              {tr("Open notifications on YouTube")}
            </a>
          </div>
        </Sheet>
      )}
    </>
  );
}
