import { useEffect, useRef, useState } from "react";
import { ArrowUpLeft, ChevronLeft, Search } from "lucide-react";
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
  const [active, highlight] = useState(-1);
  useEffect(() => {
    set([]);
    highlight(-1);
    const term = query.trim();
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
                ...new Set(
                  results.filter((s) => typeof s === "string" && s.trim()),
                ),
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
        onChange={(e) => edit(e.target.value)}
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
      {!!suggestions.length && (
        <div className="recent suggestions" aria-label="Search suggestions">
          {suggestions.map((s, i) => (
            <div key={s} className={i === active ? "selected" : ""}>
              <button type="button" onClick={() => choose(s)}>
                <Search />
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
