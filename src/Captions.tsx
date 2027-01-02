import { transcriptMatches, type Line } from "./transcriptSearch";
import { tr } from "./locale";
import { SaveReading } from "./Reading";
import { Passage } from "./Sections";
import {
  useEffect,
  useState,
  useContext,
  useMemo,
  type RefObject,
} from "react";
import { useRef } from "react";
import { SaveMoment } from "./Personal";
import type { Video } from "./browser";
import { Context, read, store } from "./library";
import { field, label } from "./browser";
import { clock } from "./chapters";

import {
  defaults,
  validChannel,
  saveDefaults,
  type CaptionPreferences as Preferences,
} from "./channelDefaults";
type Media = RefObject<HTMLMediaElement | null>;
function initial(channel: string) {
  return (
    defaults(channel).captions ??
    read<Preferences>("captions", { language: "", size: "", background: "" })
  );
}
function matchLanguage(tracks: TextTrack[], tag?: string) {
  if (!tag) return;
  const code = tag.toLowerCase();
  return (
    tracks.find((t) => t.language.toLowerCase() === code) ??
    tracks.find(
      (t) => t.language.toLowerCase().split("-")[0] === code.split("-")[0],
    )
  );
}
function trackName(t: TextTrack) {
  return (
    [t.label, t.language.toUpperCase()].filter(Boolean).join(" · ") ||
    tr("Unnamed track")
  );
}
const edges = {
  shadow: "0 2px 3px #000, 0 0 3px #000",
  outline: "-1px -1px #000, 1px -1px #000, -1px 1px #000, 1px 1px #000",
  "": "",
};
function captionStyle(pref: Preferences) {
  return {
    color: pref.ink || undefined,
    textShadow: edges[pref.edge || ""] || undefined,
    backgroundColor: pref.background || undefined,
    fontSize: pref.size || undefined,
  };
}

export function useCaptions(
  media: Media,
  transcript: boolean,
  channel: string,
) {
  const [pref, set] = useState(() => initial(channel));
  const [remember, enable] = useState(() => !!defaults(channel).captions);
  useEffect(() => {
    set(initial(channel));
    enable(!!defaults(channel).captions);
  }, [channel]);
  const [tracks, list] = useState<TextTrack[]>([]);
  const [translation, showTranslation] = useState("");
  const [secondary, second] = useState<TextTrack>();
  const [cc, select] = useState<TextTrack>();
  const [subtitles, display] = useState(false);
  function change(part: Partial<Preferences>) {
    const next = { ...pref, ...part };
    if (remember) saveDefaults(channel, { captions: next });
    else store("captions", next);
    set(next);
  }
  useEffect(() => {
    const el = media.current!;
    function update() {
      const available = Array.from(el.textTracks).filter(
        (t) => t.kind === "captions" || t.kind === "subtitles",
      );
      const current = available.find((t) => t.mode === "showing");
      const active =
        matchLanguage(available, pref.language) || current || available[0];
      const visible = pref.visible ?? !!current;
      const other = visible
        ? matchLanguage(
            available.filter(
              (t) =>
                t !== active &&
                t.language.toLowerCase() !== active?.language.toLowerCase(),
            ),
            pref.second,
          )
        : undefined;
      second(other);
      for (const t of available) {
        const mode =
          t === active
            ? visible
              ? "showing"
              : transcript
                ? "hidden"
                : "disabled"
            : t === other
              ? "hidden"
              : "disabled";
        if (t.mode !== mode) t.mode = mode;
      }
      list(available);
      select(active);
      display(visible && !!active);
    }
    update();
    const controller = new AbortController();
    for (const name of ["addtrack", "removetrack", "change"])
      el.textTracks.addEventListener(name, update, {
        signal: controller.signal,
      });
    el.addEventListener("loadedmetadata", update, {
      signal: controller.signal,
    });
    return () => controller.abort();
  }, [media, pref, transcript]);
  useEffect(() => {
    function refresh() {
      showTranslation(
        Array.from(secondary?.activeCues || [])
          .map((c) => {
            const cue = c as VTTCue;
            return cue.getCueAsHTML?.().textContent || cue.text;
          })
          .join(" "),
      );
    }
    refresh();
    secondary?.addEventListener("cuechange", refresh);
    return () => secondary?.removeEventListener("cuechange", refresh);
  }, [secondary]);
  const languages = [
    ...new Set(
      [
        ...tracks.map((t) => t.language).filter(Boolean),
        pref.language,
        pref.second || "",
        "en",
        "de",
        "fr",
        "es",
        "it",
        "ja",
      ].filter(Boolean),
    ),
  ];
  const appearance = captionStyle(pref);
  const lower = pref.placement
    ? pref.placement === "lower"
    : pref.position === "top";
  const controls = (
    <details className="captionOptions">
      <summary>{tr("Caption preferences")}</summary>
      <div className="captionStatus" role="status">
        {!cc ? (
          tr("No caption tracks detected yet.")
        ) : !subtitles ? (
          tr("Captions off")
        ) : (
          <>
            <strong>{trackName(cc)}</strong>
            {pref.language &&
              pref.language.toLowerCase() !== cc.language.toLowerCase() && (
                <small>
                  {tr("Using a fallback for")} {pref.language.toUpperCase()}
                </small>
              )}
            {secondary ? (
              <span>+ {trackName(secondary)}</span>
            ) : (
              pref.second && (
                <small>
                  {tr("Second track unavailable")} · {pref.second.toUpperCase()}
                </small>
              )
            )}
          </>
        )}
      </div>
      {validChannel(channel) && (
        <label className="row">
          {tr("Remember captions for this channel")}
          <input
            type="checkbox"
            role="switch"
            checked={remember}
            onChange={(e) => {
              const on = e.target.checked;
              if (saveDefaults(channel, { captions: on ? pref : undefined })) {
                enable(on);
                set(initial(channel));
              }
            }}
          />
        </label>
      )}
      <label className="row">
        {tr("Show captions")}
        <input
          type="checkbox"
          role="switch"
          checked={pref.visible ?? subtitles}
          onChange={(e) => change({ visible: e.target.checked })}
        />
      </label>
      <label className="row">
        {tr("Preferred language")}
        <select
          value={pref.language}
          onChange={(e) =>
            change({
              language: e.target.value,
              second:
                e.target.value && e.target.value === pref.second
                  ? cc?.language || ""
                  : pref.second,
            })
          }
        >
          <option value="">{tr("Automatic")}</option>
          {languages.map((lang) => (
            <option key={lang} value={lang}>
              {lang.toUpperCase()}
            </option>
          ))}
        </select>
      </label>
      <label className="row">
        {tr("Second caption language")}
        <select
          value={pref.second || ""}
          onChange={(e) =>
            change({
              second: e.target.value,
              visible: e.target.value ? true : pref.visible,
            })
          }
        >
          <option value="">{tr("Off")}</option>
          {languages
            .filter((lang) => lang !== cc?.language || lang === pref.second)
            .map((lang) => (
              <option key={lang} value={lang}>
                {lang.toUpperCase()}
              </option>
            ))}
        </select>
      </label>
      {secondary && cc?.language && (
        <button
          className="captionSwap"
          onClick={() =>
            change({ language: secondary.language, second: cc.language })
          }
        >
          {tr("Swap caption languages")}
        </button>
      )}
      {pref.second && (
        <label className="row">
          {tr("Second line position")}
          <select
            value={pref.placement || ""}
            onChange={(e) =>
              change({ placement: e.target.value as Preferences["placement"] })
            }
          >
            <option value="">{tr("Automatic")}</option>
            <option value="upper">{tr("Upper")}</option>
            <option value="lower">{tr("Lower")}</option>
          </select>
        </label>
      )}
      <div
        className="captionSample"
        aria-label={tr("Caption sample")}
        role="group"
      >
        <span style={appearance}>{tr("A day by the sea")}</span>
      </div>
      <div className="captionPresets">
        <button
          onClick={() =>
            change({ size: "24px", ink: "white", edge: "", background: "#000" })
          }
        >
          {tr("Large print")}
        </button>
        <button
          onClick={() =>
            change({
              size: "18px",
              ink: "yellow",
              edge: "outline",
              background: "transparent",
            })
          }
        >
          {tr("Clear view")}
        </button>
        <button
          onClick={() =>
            change({
              size: "",
              ink: "",
              edge: "",
              background: "",
              placement: "",
              position: "",
            })
          }
        >
          {tr("Reset style")}
        </button>
      </div>
      <label className="row">
        {tr("Caption color")}
        <select
          value={pref.ink || ""}
          onChange={(e) =>
            change({ ink: e.target.value as Preferences["ink"] })
          }
        >
          <option value="">{tr("Automatic")}</option>
          <option value="white">{tr("White")}</option>
          <option value="yellow">{tr("Yellow")}</option>
          <option value="cyan">{tr("Cyan")}</option>
        </select>
      </label>
      <label className="row">
        {tr("Text edge")}
        <select
          value={pref.edge || ""}
          onChange={(e) =>
            change({ edge: e.target.value as Preferences["edge"] })
          }
        >
          <option value="">{tr("Automatic")}</option>
          <option value="shadow">{tr("Shadow")}</option>
          <option value="outline">{tr("Outline")}</option>
        </select>
      </label>
      <label className="row">
        {tr("Text size")}
        <select
          value={pref.size}
          onChange={(e) => change({ size: e.target.value })}
        >
          <option value="">{tr("Automatic")}</option>
          <option value="14px">{tr("Small")}</option>
          <option value="18px">{tr("Medium")}</option>
          <option value="24px">{tr("Large")}</option>
        </select>
      </label>
      <label className="row">
        {tr("Background")}
        <select
          value={pref.background}
          onChange={(e) => change({ background: e.target.value })}
        >
          <option value="">{tr("Automatic")}</option>
          <option value="#000">{tr("Black")}</option>
          <option value="#0009">{tr("Translucent")}</option>
          <option value="transparent">{tr("None")}</option>
        </select>
      </label>
      <label className="row">
        {tr("Caption position")}
        <select
          value={pref.position || ""}
          onChange={(e) =>
            change({ position: e.target.value as Preferences["position"] })
          }
        >
          <option value="">{tr("Automatic")}</option>
          <option value="raised">{tr("Above controls")}</option>
          <option value="top">{tr("Top")}</option>
        </select>
      </label>
      <small>
        {tr(
          "Available tracks and styling depend on the stream and system player.",
        )}
      </small>
    </details>
  );
  useEffect(() => {
    const el = media.current!;
    el.style.setProperty("--cc-ink", pref.ink || "");
    el.style.setProperty("--cc-edge", edges[pref.edge || ""]);
    el.toggleAttribute("data-cc-ink", !!pref.ink);
    el.toggleAttribute("data-cc-edge", !!pref.edge);
    el.style.setProperty("--cc-size", pref.size);
    el.style.setProperty("--cc-bg", pref.background);
    el.toggleAttribute("data-cc-size", !!pref.size);
    el.toggleAttribute("data-cc-bg", !!pref.background);
  }, [media, pref]);
  useEffect(() => {
    if (!cc || !subtitles || !pref.position) return;
    const originals = new Map<VTTCue, [boolean, VTTCue["line"]]>();
    function position() {
      for (const item of Array.from(cc?.activeCues || [])) {
        const cue = item as VTTCue;
        if (!("snapToLines" in cue) || originals.has(cue) || cue.vertical)
          continue;
        originals.set(cue, [cue.snapToLines, cue.line]);
        try {
          cue.snapToLines = false;
          cue.line = pref.position === "top" ? 8 : 68;
        } catch {
          /* Native HLS cues may be read-only */
        }
      }
      for (const [cue, [snap, line]] of originals) {
        if (Array.from(cc?.activeCues || []).includes(cue)) continue;
        originals.delete(cue);
        try {
          cue.snapToLines = snap;
          cue.line = line;
        } catch {}
      }
    }
    cc.addEventListener("cuechange", position);
    position();
    return () => {
      cc.removeEventListener("cuechange", position);
      for (const [cue, [snap, line]] of originals)
        try {
          cue.snapToLines = snap;
          cue.line = line;
        } catch {}
    };
  }, [cc, subtitles, pref.position]);
  return {
    cc,
    subtitles,
    controls,
    translation:
      secondary && translation ? (
        <span
          className="secondSubtitle"
          lang={secondary.language}
          dir="auto"
          style={{
            ...appearance,
            top: lower ? "auto" : "24%",
            bottom: lower ? "18%" : "auto",
          }}
        >
          {translation}
        </span>
      ) : null,
    toggleCaptions: () => change({ visible: !subtitles }),
  };
}

function lines(data: any) {
  const result: Line[] = [];
  function visit(n: any) {
    if (!n || typeof n !== "object") return;
    const r = n.transcriptSegmentRenderer;
    if (!r) return Object.values(n).forEach(visit);
    const start = Number(r.startMs) / 1000,
      end = Number(r.endMs) / 1000,
      text = label(r.snippet);
    if (text && Number.isFinite(start) && start >= 0 && end > start)
      result.push({ start, end, text });
  }
  visit(data);
  return result.sort((a, b) => a.start - b.start);
}
export function Transcript({
  range,
  suggest,
  video,
  media,
  track,
  id,
  params,
}: {
  media: Media;
  video: Video;
  track?: TextTrack;
  id: string;
  range: (a: number, b: number) => void;
  suggest?: (c: import("./chapters").Chapter[]) => void;
  params?: string;
}) {
  const { user } = useContext(Context);
  const [choices, menu] = useState<{ name: string; token: string }[]>([]);
  const [translation, translate] = useState("");
  const [translated, replace] = useState<Line[]>([]);
  const [unavailable, fail] = useState(false);
  useEffect(() => {
    let live = true;
    replace([]);
    fail(false);
    if (translation)
      void user.actions
        .execute("/get_transcript", { client: "WEB", params: translation })
        .then((r) => {
          if (!live) return;
          const result = r.success ? lines(r.data) : [];
          if (result.length) replace(result);
          else fail(true);
        })
        .catch(() => {
          if (live) fail(true);
        });
    return () => {
      live = false;
    };
  }, [translation, user]);
  const [rows, load] = useState<Line[]>([]),
    [native, cues] = useState<Line[]>([]);
  const [busy, wait] = useState(true);
  const [query, search] = useState("");
  const source = translated.length
    ? translated
    : native.length && track?.language
      ? native
      : rows.length
        ? rows
        : native;
  const [anyOrder, reorder] = useState(false);
  const [index, select] = useState(0);
  const [origin, remember] = useState<number>();
  const [context, expand] = useState(false);
  const searching = !!query.trim();
  const matches = useMemo(
    () => (searching ? transcriptMatches(source, query, anyOrder) : []),
    [source, query, anyOrder, searching],
  );
  const hits = useMemo(
    () => (searching ? matches.map((m) => m.line) : source),
    [searching, matches, source],
  );
  const cursor = Math.min(index, matches.length - 1);
  const match = matches[cursor];
  const result = useRef<HTMLButtonElement>(null);
  function jump(line: Line, lead = 0) {
    const el = media.current!;
    if (searching && origin === undefined) remember(el.currentTime);
    el.currentTime = Math.max(0, line.start - lead);
    highlight(
      source.find((l) => l.start <= el.currentTime && el.currentTime < l.end),
    );
  }
  useEffect(() => {
    const row = result.current;
    if (!row || !searching) return;
    const list = row.parentElement!;
    list.scrollTop +=
      row.getBoundingClientRect().top - list.getBoundingClientRect().top;
  }, [cursor, searching, query, anyOrder]);
  const [follow, setFollow] = useState(true);
  const [excerpt, edit] = useState<Line>();
  const current = useRef<HTMLButtonElement>(null);
  const [activeLine, highlight] = useState<Line>();
  useEffect(() => {
    const row = current.current;
    if (!row || !follow || query || excerpt) return;
    const parent = row.parentElement!;
    const offset =
      row.getBoundingClientRect().top - parent.getBoundingClientRect().top;
    if (offset < 0 || offset + row.offsetHeight > parent.clientHeight * 0.8)
      parent.scrollTop += offset - parent.clientHeight * 0.35;
  }, [activeLine, follow, query, excerpt]);
  useEffect(() => {
    const el = media.current!;
    function update() {
      const time = el.currentTime;
      highlight(source.find((line) => line.start <= time && time < line.end));
    }
    update();
    el.addEventListener("timeupdate", update);
    return () => el.removeEventListener("timeupdate", update);
  }, [source, media]);
  useEffect(() => {
    let previous: TextTrackCue | undefined;
    let count = -1;
    function refresh() {
      const items = track?.cues;
      if (count === (items?.length ?? 0) && previous === items?.[0]) return;
      previous = items?.[0];
      count = items?.length ?? 0;
      cues(
        Array.from(items || []).flatMap((c) => {
          const cue = c as VTTCue;
          const text = cue.getCueAsHTML?.().textContent || cue.text;
          return text ? [{ start: c.startTime, end: c.endTime, text }] : [];
        }),
      );
    }
    refresh();
    const timer = setInterval(refresh, 1000);
    return () => {
      clearInterval(timer);
    };
  }, [track, media]);
  useEffect(() => {
    if (track?.language && track.cues?.length && !params) {
      wait(false);
      return;
    }
    let active = true;
    async function fetchLines() {
      let token = params;
      if (!token) {
        const next = await user.actions.execute("/next", {
          client: "WEB",
          videoId: id,
        });
        token = field(
          next.data.engagementPanels,
          "getTranscriptEndpoint",
        )?.params;
      }
      if (!active || typeof token !== "string" || !token) return;
      const r = await user.actions.execute("/get_transcript", {
        client: "WEB",
        params: token,
      });
      if (active && r.success) {
        load(lines(r.data));
        const choices = field(r.data, "languageMenu");
        const items =
          field(choices, "sortFilterSubMenuRenderer")?.subMenuItems ||
          choices?.subMenuItems ||
          [];
        if (Array.isArray(items))
          menu(
            items.flatMap((i) => {
              const token =
                i.continuation?.reloadContinuationData?.continuation ||
                i.serviceEndpoint?.getTranscriptEndpoint?.params;
              const name =
                typeof i.title === "string" ? i.title : label(i.title);
              return !i.selected && typeof token === "string" && name
                ? [{ name, token }]
                : [];
            }),
          );
      }
    }
    void fetchLines()
      .catch(() => {})
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [user, id, params, track]);

  return (
    <>
      {excerpt ? (
        <SaveMoment
          video={video}
          time={excerpt.start}
          excerpt={excerpt.text}
          done={() => edit(undefined)}
        />
      ) : (
        <div className="transcriptTools">
          <button
            aria-pressed={follow && !query}
            onClick={() => {
              setFollow(!follow || !!query);
              search("");
            }}
          >
            {tr("Follow playback")}
          </button>
          <button disabled={!activeLine} onClick={() => edit(activeLine)}>
            {tr("Save current line")}
          </button>
        </div>
      )}
      {excerpt && (
        <button onClick={() => edit(undefined)}>{tr("Cancel")}</button>
      )}

      {!!choices.length && (
        <label className="row">
          {tr("Transcript language")}
          <select
            value={translation}
            onChange={(e) => {
              search("");
              select(0);
              translate(e.target.value);
            }}
          >
            <option value="">{tr("Default")}</option>
            {choices.map((c) => (
              <option key={c.token} value={c.token}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {translation && !translated.length && (
        <small role="status">
          {unavailable
            ? tr("Translation unavailable. Showing default.")
            : tr("Loading translation…")}
        </small>
      )}
      {source.length > 0 && (
        <>
          {" "}
          <SaveReading v={video} lines={source} />
          <Passage
            lines={source}
            time={() => media.current!.currentTime}
            video={video}
            save={edit}
            range={range}
            suggest={suggest}
          />
        </>
      )}
      <div className="transcript list">
        <input
          aria-label={tr("Search transcript")}
          type="search"
          placeholder={tr("Search transcript")}
          value={query}
          onChange={(e) => {
            select(0);
            search(e.target.value);
          }}
        />
        {(searching || origin !== undefined) && !excerpt && (
          <div className="cueActions">
            {searching && (
              <button
                aria-pressed={anyOrder}
                onClick={() => {
                  reorder(!anyOrder);
                  select(0);
                }}
              >
                {tr("All words in any order")}
              </button>
            )}
            {origin !== undefined && (
              <button
                onClick={() => {
                  media.current!.currentTime = origin;
                  remember(undefined);
                  search("");
                  setFollow(true);
                  select(0);
                }}
              >
                {tr("Back to playback position")} · {clock(origin)}
              </button>
            )}
            {match && (
              <>
                <div className="cueNav">
                  <button disabled={!cursor} onClick={() => select(cursor - 1)}>
                    {tr("Previous match")}
                  </button>
                  <span role="status">
                    {cursor + 1} / {matches.length}
                  </span>
                  <button
                    disabled={cursor === matches.length - 1}
                    onClick={() => select(cursor + 1)}
                  >
                    {tr("Next match")}
                  </button>
                </div>
                <button
                  aria-expanded={context}
                  onClick={() => expand(!context)}
                >
                  {tr("Surrounding lines")}
                </button>
                {context && (
                  <div className="cueContext">
                    <small>{source[match.first - 1]?.text}</small>
                    <strong>{match.line.text}</strong>
                    <small>{source[match.last + 1]?.text}</small>
                  </div>
                )}
                <button onClick={() => jump(match.line, 3)}>
                  {tr("Start 3s earlier")}
                </button>
                <button onClick={() => edit(match.line)}>
                  {tr("Save match")}
                </button>
                <button onClick={() => range(match.line.start, match.line.end)}>
                  {tr("Loop match")}
                </button>
              </>
            )}
          </div>
        )}
        {!hits.length && (
          <p role="status">
            {source.length
              ? tr("No matching lines")
              : busy
                ? tr("Loading transcript…")
                : tr("No readable transcript available for this video.")}
          </p>
        )}
        <div
          className="cueList"
          onTouchMove={() => setFollow(false)}
          onWheel={() => setFollow(false)}
          onKeyDown={() => setFollow(false)}
        >
          {hits.map((line, i) => (
            <button
              ref={
                searching
                  ? i === cursor
                    ? result
                    : undefined
                  : activeLine === line
                    ? current
                    : undefined
              }
              aria-pressed={searching ? i === cursor : undefined}
              key={line.start + ":" + i}
              aria-current={activeLine === line ? "true" : undefined}
              onClick={() => {
                if (searching) select(i);
                jump(line);
              }}
            >
              <time>{clock(line.start)}</time>
              {line.text}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
