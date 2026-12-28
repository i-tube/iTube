import { searchPrefs, foldTerm, withProtocol } from "./searchPrivacy";
import { tr } from "./locale";
import { useMemo, useEffect, useRef, useState } from "react";
import { read, Thumbnail } from "./library";
import { History, ArrowUpLeft, ChevronLeft, Search } from "lucide-react";
import type { Client, Video } from "./browser";
import { fromSharedText } from "./sharedLinks";
import { clock } from "./chapters";
const containsUrl = (s: string) => /https?:\/\//i.test(s);
export function SearchBox({
  user,
  initial,
  submit,
  play,
  review,
}: {
  user: Client;
  initial: string;
  submit: (value: string) => void;
  play: (video: Video, time?: number) => void;
  review: (text: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [query, edit] = useState("");
  const [suggestions, set] = useState<string[]>([]);
  const [matches, remember] = useState<string[]>([]);
  const [composing, compose] = useState(false);
  const [revision, update] = useState(0);
  useEffect(() => {
    const refresh = () => update((n) => n + 1);
    window.addEventListener("itube-search-change", refresh);
    return () => window.removeEventListener("itube-search-change", refresh);
  }, []);
  const previews = useMemo(
    () => new Map(read<[string, string][]>("searchPreviews", [])),
    [revision],
  );
  const normalized = withProtocol(query.trim());
  const shared = /^https?:\/\/\S+$/i.test(normalized)
    ? fromSharedText(normalized)
    : undefined;
  const [active, highlight] = useState(-1);
  useEffect(() => {
    highlight(-1);
    const term = normalized;
    const { mode } = searchPrefs();
    const prefix = foldTerm(term);
    const words = prefix.split(/\s+/);
    if (mode === "off" || composing || containsUrl(term)) {
      set([]);
      return;
    }
    const local = prefix
      ? [
          ...new Set([
            ...read<string[]>("search", []),
            ...read<{ term: string }[]>("searchPins", []).map((x) => x.term),
            ...read<{ title: string }[]>("foundVideos", [])
              .map((x) => x.title)
              .filter(Boolean),
          ]),
        ]
          .filter(
            (s) =>
              !containsUrl(withProtocol(s)) &&
              words.every((w) => foldTerm(s).includes(w)) &&
              foldTerm(s) !== prefix,
          )
          .sort(
            (a, b) =>
              Number(foldTerm(b).startsWith(prefix)) -
              Number(foldTerm(a).startsWith(prefix)),
          )
          .filter(
            (s, i, all) =>
              all.findIndex((v) => foldTerm(v) === foldTerm(s)) === i,
          )
          .slice(0, mode === "local" ? 8 : 3)
      : [];
    remember(local);
    set(local);
    if (
      /^https?:\/\//i.test(term) ||
      mode !== "online" ||
      !navigator.onLine ||
      term.length < 2 ||
      term.length > 120
    )
      return;
    let current = true;
    const timer = setTimeout(() => {
      if (document.hidden || searchPrefs().mode !== "online") return;
      void user
        .getSearchSuggestions(term)
        .then((results) => {
          if (current && searchPrefs().mode === "online")
            set(
              [
                ...new Set([
                  ...local,
                  ...results.filter(
                    (s) =>
                      typeof s === "string" &&
                      s.trim() &&
                      !local.some(
                        (x) => x.toLocaleLowerCase() === s.toLocaleLowerCase(),
                      ),
                  ),
                ]),
              ].slice(0, 8),
            );
        })
        .catch(() => {});
    }, 160);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, user, composing, revision, normalized]);
  function choose(value: string) {
    edit("");
    set([]);
    ref.current?.blur();
    const text = withProtocol(value.trim());
    const link = /^https?:\/\/\S+$/i.test(text)
      ? fromSharedText(text)
      : undefined;
    if (containsUrl(text)) ref.current!.value = "";
    if (link) play(link.video, link.time);
    else if (containsUrl(text)) review(text);
    else if (value.trim()) submit(value.trim());
  }
  return (
    <form
      className="searchBox"
      onSubmit={(e) => {
        e.preventDefault();
        choose(suggestions[active] || ref.current!.value);
      }}
    >
      <button
        type="button"
        aria-label={tr("Back")}
        onClick={() => history.back()}
      >
        <ChevronLeft />
      </button>
      <input
        name="q"
        ref={ref}
        aria-label={tr("Search YouTube")}
        placeholder={tr("Search YouTube")}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        defaultValue={initial}
        autoFocus={!initial}
        onChange={(e) => {
          set([]);
          highlight(-1);
          edit(e.target.value);
        }}
        onCompositionStart={() => compose(true)}
        onCompositionEnd={(e) => {
          compose(false);
          edit(e.currentTarget.value);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.currentTarget.value = "";
            highlight(-1);
            edit("");
            set([]);
          }
          if (!suggestions.length) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            highlight((i) =>
              i === -1 && e.key === "ArrowUp"
                ? suggestions.length - 1
                : (i + (e.key === "ArrowDown" ? 1 : -1) + suggestions.length) %
                  suggestions.length,
            );
          }
        }}
      />
      <button aria-label={tr("Submit search")}>
        <Search />
      </button>
      {shared && (
        <div className="recent suggestions">
          <div>
            <button type="submit">
              <Thumbnail id={shared.video.id} short={shared.video.short} />
              <strong>
                {tr("Open ")}
                {shared.video.short ? tr("Short") : tr("video")}
                {tr(" in iTube")}
              </strong>
            </button>
            <button
              type="button"
              aria-label={tr("Review links")}
              onClick={() => {
                review(query);
                edit("");
                ref.current!.value = "";
                ref.current!.blur();
              }}
            >
              <ArrowUpLeft />
            </button>
          </div>
          {shared.time !== undefined && (
            <small className="searchStart">
              {tr("Start at")} {clock(shared.time)}
              {shared.video.sectionEnd
                ? " – " + clock(shared.video.sectionEnd)
                : ""}
            </small>
          )}
        </div>
      )}
      {!shared && containsUrl(normalized) && (
        <div className="recent suggestions">
          <div>
            <button type="submit">{tr("Review links")}</button>
          </div>
        </div>
      )}
      {!shared && !!query.trim() && !!suggestions.length && (
        <div
          className="recent suggestions"
          aria-label={tr("Search suggestions")}
        >
          {suggestions.map((s, i) => (
            <div key={s} className={i === active ? "selected" : ""}>
              <button type="button" onClick={() => choose(s)}>
                {matches.includes(s) ? <History /> : <Search />}
                <strong>{s}</strong>
                {matches.includes(s) && previews.get(s) && (
                  <Thumbnail id={previews.get(s)!} />
                )}
              </button>
              <button
                type="button"
                aria-label={"Edit " + s}
                onClick={() => {
                  ref.current!.value = s;
                  edit(s);
                  ref.current!.focus();
                }}
              >
                <ArrowUpLeft />
              </button>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
