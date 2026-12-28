import { tr } from "./locale";
import { useContext, useRef, useState, useEffect } from "react";
import { Context } from "./library";
import { browse, historyRemoval, playlistEntries } from "./browser";
import { inbox } from "./Inbox";

// Query only on demand. Don't expose tokens, account names, IDs or content.
export function AccountCheck() {
  const { user } = useContext(Context);
  const [busy, wait] = useState(false),
    [summary, set] = useState<string[]>([]);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  async function check() {
    wait(true);
    set([]);
    const add = (line: string) => {
      if (live.current) set((previous) => [...previous, line]);
    };
    try {
      const page = await browse(user, "History", "");
      add(
        "History · " +
          page.items.length +
          " videos · " +
          page.items.filter((v) => historyRemoval.has(v)).length +
          " removal actions",
      );
    } catch {
      add("History unavailable");
    }
    if (!live.current) return;
    try {
      const page = await browse(user, "Playlists", "");
      const ids =
        page.links?.filter(
          (l) => l.tab === "Playlist" && l.id.startsWith("PL"),
        ) || [];
      add("Library · " + ids.length + " custom playlists");
      if (ids.length && live.current) {
        const first = await browse(user, "Playlist", ids[0].id);
        add(
          "First playlist · " +
            (first.editable ? "editable" : "no edit permission reported") +
            " · " +
            first.items.filter((v) => playlistEntries.has(v)).length +
            " entry IDs",
        );
      }
    } catch {
      add("Playlist lookup unavailable");
    }
    if (!live.current) return;
    try {
      const notices = await inbox(user);
      add(
        "Inbox · " +
          notices.length +
          " notifications · " +
          notices.filter((n) => n.unread).length +
          " unread",
      );
    } catch {
      add("Inbox unavailable");
    }
    if (live.current) wait(false);
  }
  return (
    <details>
      <summary data-setting="account">{tr("Account diagnostics")}</summary>
      <small>
        {tr(
          "Reads the first pages of History, Playlists and notifications. Opening the inbox can clear YouTube’s unseen count. No edits are made. Results stay here.",
        )}
      </small>
      <button disabled={busy} onClick={check}>
        {busy ? tr("Checking…") : tr("Check account features")}
      </button>
      <div role="status">
        {summary.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </details>
  );
}
