import { useState } from "react";
import { searchPrefs } from "./searchPrivacy";
import { store } from "./library";
import { saveFeeds, saveVisits } from "./navigation";
import { tr } from "./locale";

export function SearchControls({
  terms,
  forget,
}: {
  terms: string[];
  forget: (remove: string[]) => void;
}) {
  const [prefs, set] = useState(searchPrefs);
  const [failed, warn] = useState(false);
  const [managing, manage] = useState(false);
  const [picked, select] = useState<string[]>([]);
  function change(next: typeof prefs) {
    store("searchPrefs", next);
    const value = searchPrefs();
    warn(value.mode !== next.mode || value.paused !== next.paused);
    set(value);
    if (value.paused) {
      saveVisits();
      saveFeeds();
    }
    window.dispatchEvent(new Event("itube-search-change"));
  }
  const selected = terms.filter((t) => picked.includes(t));
  return (
    <details className="searchControl">
      <summary>
        {tr("Search preferences")}
        {prefs.paused ? " · " + tr("History paused") : ""}
      </summary>
      <label>
        <input
          type="checkbox"
          checked={prefs.paused}
          onChange={(e) => change({ ...prefs, paused: e.target.checked })}
        />
        {tr("Pause local search history")}
      </label>
      <label>
        {tr("While typing")}
        <select
          value={prefs.mode}
          onChange={(e) => change({ ...prefs, mode: e.target.value })}
        >
          <option value="online">{tr("Local and YouTube")}</option>
          <option value="local">{tr("On this device only")}</option>
          <option value="off">{tr("Off")}</option>
        </select>
      </label>
      <p>
        {tr(
          "Submitting a search still sends it to YouTube. Saved searches, watch history and browser Back are separate.",
        )}
      </p>
      {failed && <p role="alert">{tr("Could not save search preferences.")}</p>}
      {!!terms.length && (
        <details onToggle={(e) => manage(e.currentTarget.open)}>
          <summary>{tr("Manage recent searches")}</summary>
          {managing &&
            terms.map((t) => (
              <label key={t}>
                <input
                  type="checkbox"
                  checked={picked.includes(t)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...picked, t]
                        : picked.filter((s) => s !== t),
                    )
                  }
                />
                {t}
              </label>
            ))}
          <button
            disabled={!selected.length}
            onClick={() => {
              forget(selected);
              select([]);
            }}
          >
            {tr("Delete selected searches")} · {selected.length}
          </button>
        </details>
      )}
    </details>
  );
}
