import { useEffect, useRef, useState } from "react";
import { read } from "./library";
import { History, ArrowUpLeft, ChevronLeft, Search } from "lucide-react";
import type { Client } from "./browser";
export function SearchBox({
  user,
  initial,
  submit,
}: {
  user: Client;
  initial: string;
  submit: (value: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [query, edit] = useState("");
  const [suggestions, set] = useState<string[]>([]);
  const [matches, remember] = useState<string[]>([]);
  const [active, highlight] = useState(-1);
  useEffect(() => {
    highlight(-1);
    const term = query.trim();
    const prefix = term.toLocaleLowerCase();
    const local = prefix
      ? read<string[]>("search", [])
          .filter(
            (s) =>
              s.toLocaleLowerCase().startsWith(prefix) &&
              s.toLocaleLowerCase() !== prefix,
          )
          .slice(0, 3)
      : [];
    remember(local);
    set(local);
    if (term.length < 2 || term.length > 120) return;
    let current = true;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      void user
        .getSearchSuggestions(term)
        .then((results) => {
          if (current)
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
    }, 220);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, user]);
  function choose(value: string) {
    edit("");
    set([]);
    ref.current?.blur();
    if (value.trim()) submit(value.trim());
  }
  return (
    <form
      className="searchBox"
      onSubmit={(e) => {
        e.preventDefault();
        choose(suggestions[active] || ref.current!.value);
      }}
    >
      <button type="button" aria-label="Back" onClick={() => history.back()}>
        <ChevronLeft />
      </button>
      <input
        name="q"
        ref={ref}
        aria-label="Search YouTube"
        placeholder="Search YouTube"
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
        onKeyDown={(e) => {
          if (e.key === "Escape") {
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
      <button aria-label="Submit search">
        <Search />
      </button>
      {!!query.trim() && !!suggestions.length && (
        <div className="recent suggestions" aria-label="Search suggestions">
          {suggestions.map((s, i) => (
            <div key={s} className={i === active ? "selected" : ""}>
              <button type="button" onClick={() => choose(s)}>
                {matches.includes(s) ? <History /> : <Search />}
                <strong>{s}</strong>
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
