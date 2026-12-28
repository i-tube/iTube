import de from "./de.json";
import { useState, useRef } from "react";
import { ArrowUpToLine, Pin, PinOff, Search } from "lucide-react";
import { tr } from "./locale";
import { read, store } from "./library";
import type { Section } from "./SettingsSheet";

export type Destination = {
  section: Section;
  id: string;
  title: string;
  tags: string;
};
export const destinations: Destination[] = [
  {
    section: "appearance",
    id: "language",
    title: "Interface language",
    tags: "english deutsch sprache",
  },
  {
    section: "appearance",
    id: "theme",
    title: "Theme",
    tags: "light dark mode hell dunkel farbe",
  },
  {
    section: "appearance",
    id: "compact",
    title: "Compact feed",
    tags: "density layout karten",
  },
  {
    section: "appearance",
    id: "glass",
    title: "Reduce transparency",
    tags: "glass blur glas kontrast",
  },
  {
    section: "appearance",
    id: "history",
    title: "Show History before Shorts",
    tags: "bottom bar tabs leiste",
  },
  {
    section: "appearance",
    id: "hold",
    title: "Hold to pause Shorts",
    tags: "gesture press anhalten",
  },
  {
    section: "appearance",
    id: "speed",
    title: "Hold to speed up",
    tags: "gesture 2x tempo",
  },
  {
    section: "feed",
    id: "shelves",
    title: "Home shelves",
    tags: "sections order reihenfolge",
  },
  {
    section: "feed",
    id: "local",
    title: "Local recommendations",
    tags: "personalize ranking personalisieren",
  },
  {
    section: "feed",
    id: "fresh",
    title: "Look deeper on refresh",
    tags: "same videos repeat new recommendations aktualisieren gleiche videos",
  },
  {
    section: "feed",
    id: "shorts",
    title: "Prefer new Shorts",
    tags: "clips fresh neu",
  },
  {
    section: "feed",
    id: "guest",
    title: "Personalize guest Home",
    tags: "ranking gast",
  },
  {
    section: "feed",
    id: "layout",
    title: "Mobile Home layout",
    tags: "order source sortieren",
  },
  {
    section: "feed",
    id: "watched",
    title: "Hide watched videos",
    tags: "progress gesehen",
  },
  { section: "feed", id: "mixes", title: "Hide mixes", tags: "playlists" },
  { section: "feed", id: "shortsHidden", title: "Hide Shorts", tags: "clips" },
  { section: "feed", id: "live", title: "Hide live streams", tags: "streams" },
  {
    section: "feed",
    id: "repeats",
    title: "Hide videos from the previous refresh",
    tags: "same videos duplicates wiederholung",
  },
  {
    section: "feed",
    id: "previews",
    title: "Playback in feeds",
    tags: "autoplay muted captions cc delay subtitles untertitel vorschau",
  },
  {
    section: "feed",
    id: "previewHistory",
    title: "Preview watch history",
    tags: "sync verlauf",
  },
  {
    section: "playback",
    id: "seek",
    title: "Double-tap seek",
    tags: "skip seconds gesture springen",
  },
  {
    section: "playback",
    id: "lock",
    title: "Keep playing when locked",
    tags: "background screen off lock audio hintergrund sperrbildschirm",
  },
  {
    section: "playback",
    id: "power",
    title: "Battery saver",
    tags: "power energy akku",
  },
  {
    section: "playback",
    id: "prepare",
    title: "Prepare playback",
    tags: "preload startup faster buffering laden",
  },
  {
    section: "playback",
    id: "data",
    title: "Limit preload data",
    tags: "mobile bandwidth sparen",
  },
  {
    section: "community",
    id: "dearrow",
    title: "DeArrow",
    tags: "thumbnail titles clickbait vorschaubilder titel",
  },
  {
    section: "community",
    id: "sponsor",
    title: "SponsorBlock",
    tags: "skip sponsor segments überspringen",
  },
  {
    section: "privacy",
    id: "backup",
    title: "Local backup",
    tags: "export import restore webdav sicherung",
  },
  {
    section: "privacy",
    id: "offline",
    title: "Offline library",
    tags: "download saved speichern",
  },
  {
    section: "privacy",
    id: "performance",
    title: "Share playback performance",
    tags: "metrics telemetry opt in statistik",
  },
  {
    section: "privacy",
    id: "errors",
    title: "Share error reports",
    tags: "logs debugging telemetry fehler",
  },
  {
    section: "diagnostics",
    id: "release",
    title: "Playback by release",
    tags: "slow buffering stalls startup freeze latency langsam",
  },
  {
    section: "diagnostics",
    id: "account",
    title: "Account diagnostics",
    tags: "login auth anmeldung",
  },
  {
    section: "diagnostics",
    id: "compare",
    title: "Compare Home feeds",
    tags: "tv web diagnose",
  },
  {
    section: "links",
    id: "links",
    title: "Apple Shortcuts",
    tags: "share url paste whatsapp kurzbefehle",
  },
];
function fold(text: string) {
  return text
    .toLowerCase()
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim();
}
function loadPins() {
  const ids = read<unknown>("settingsPins", []);
  return Array.isArray(ids)
    ? [
        ...new Set(
          ids.filter(
            (id): id is string =>
              typeof id === "string" && destinations.some((d) => d.id === id),
          ),
        ),
      ].slice(0, 6)
    : [];
}
export function SettingsFinder({
  hidden,
  guest,
  labels,
  open,
  active,
  toggle,
}: {
  hidden: boolean;
  guest: boolean;
  labels: Record<Section, string>;
  open: (d: Destination, group: string) => void;
  active: boolean;
  toggle: (v: boolean) => void;
}) {
  const [query, type] = useState("");
  const [category, pick] = useState("");
  const [pins, setPins] = useState(loadPins);
  const [undo, saveUndo] = useState<string[]>();
  const [recent, remember] = useState<string[]>([]);
  const [notice, warn] = useState("");
  const input = useRef<HTMLInputElement>(null);
  if (hidden) return null;
  const available = destinations.filter((d) =>
    guest
      ? !["account", "compare", "previewHistory"].includes(d.id)
      : d.id !== "guest",
  );
  const resolve = (ids: string[]) =>
    ids.flatMap((id) => available.filter((d) => d.id === id));
  const words = fold(query).split(/\s+/);
  const matches = available.filter((d) => {
    const label = labels[d.section];
    const index = fold(
      [
        label,
        de[label as keyof typeof de],
        d.title,
        de[d.title as keyof typeof de],
        d.tags,
      ].join(" "),
    );
    return (
      (!category || d.section === category) &&
      words.every((w) => index.includes(w))
    );
  });
  function commit(ids: string[], restore = false) {
    if (ids.length > 6) {
      warn("Unpin a shortcut before adding another.");
      return;
    }
    store("settingsPins", ids);
    if (JSON.stringify(loadPins()) !== JSON.stringify(ids)) {
      warn("Couldn’t save this preference.");
      return;
    }
    saveUndo(restore ? undefined : pins);
    setPins(ids);
    warn("");
  }
  function visit(d: Destination, group = "match") {
    remember([d.id, ...recent.filter((id) => id !== d.id)].slice(0, 4));
    input.current?.blur();
    open(d, group);
  }
  function reset() {
    type("");
    pick("");
  }
  function result(d: Destination, group: string) {
    const pinned = pins.includes(d.id);
    const label = tr(d.title);
    return (
      <div className="settingMatch" key={d.id}>
        <button data-jump={group + "-" + d.id} onClick={() => visit(d, group)}>
          <span>{label}</span>
          <small>{tr(labels[d.section])}</small>
        </button>
        {group === "pin" && pins[0] !== d.id && (
          <button
            aria-label={tr("Move to top") + " · " + label}
            onClick={() => commit([d.id, ...pins.filter((id) => id !== d.id)])}
          >
            <ArrowUpToLine size={17} />
          </button>
        )}
        <button
          aria-pressed={pinned}
          aria-label={tr(pinned ? "Unpin" : "Pin") + " · " + label}
          onClick={() =>
            commit(pinned ? pins.filter((id) => id !== d.id) : [...pins, d.id])
          }
        >
          {pinned ? <PinOff size={17} /> : <Pin size={17} />}
        </button>
      </div>
    );
  }
  const recentVisible = active && !query && !category && recent.length > 0;
  return (
    <div className="settingsFinder">
      <div className="settingSearch">
        <label>
          <Search size={18} />
          <input
            ref={input}
            type="search"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            aria-label={tr("Search settings")}
            placeholder={tr("Search settings")}
            value={query}
            onFocus={() => toggle(true)}
            onChange={(e) => {
              toggle(true);
              type(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && matches.length === 1) {
                e.preventDefault();
                visit(matches[0]);
              }
              if (e.key === "Escape" && active) {
                e.preventDefault();
                e.stopPropagation();
                reset();
                toggle(false);
                input.current?.blur();
              }
            }}
          />
        </label>
        {active && (
          <button
            onClick={() => {
              reset();
              toggle(false);
            }}
          >
            {tr("Cancel")}
          </button>
        )}
      </div>
      {notice && <p role="status">{tr(notice)}</p>}
      {undo && (
        <button className="pinUndo" onClick={() => commit(undo, true)}>
          {tr("Undo shortcut change")}
        </button>
      )}
      {!active && pins.length > 0 && (
        <>
          <h3>{tr("Pinned settings")}</h3>
          <section>{resolve(pins).map((d) => result(d, "pin"))}</section>
        </>
      )}
      {active && (
        <>
          <div className="settingScopes">
            {["", ...Object.keys(labels)].map((k) => (
              <button
                key={k}
                aria-pressed={category === k}
                onClick={() => pick(k)}
              >
                {tr(k ? labels[k as Section] : "All")}
              </button>
            ))}
          </div>
          {recentVisible && (
            <>
              <h3>
                {tr("Recently opened")}{" "}
                <button onClick={() => remember([])}>{tr("Clear")}</button>
              </h3>
              <section>
                {resolve(recent).map((d) => result(d, "recent"))}
              </section>
            </>
          )}
          <h3 role="status">
            {tr("Matching settings")} · {matches.length}
          </h3>
          {matches.length ? (
            <section>{matches.map((d) => result(d, "match"))}</section>
          ) : (
            <button className="pinUndo" onClick={reset}>
              {tr("Show all settings")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
