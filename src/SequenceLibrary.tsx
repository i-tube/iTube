import { useContext, useState } from "react";
import { clock } from "./chapters";
import { Context, Thumbnail } from "./library";
import { tr } from "./locale";
import {
  changeSequence,
  preferSequence,
  keyOf,
  readSequences,
  type SavedSequence,
} from "./sequences";

export function SequenceLibrary({ close }: { close: () => void }) {
  const { play } = useContext(Context);
  const [rows, set] = useState(readSequences);
  const [query, search] = useState("");
  const [removed, remember] = useState<SavedSequence>();
  const [error, warn] = useState("");
  function update(before?: SavedSequence, after?: SavedSequence) {
    const message = changeSequence(before, after);
    warn(message);
    if (!message) {
      set(readSequences());
      remember(after ? undefined : before);
    }
  }
  const matches = rows.filter((s) =>
    [s.name, s.video.title, s.video.by, ...s.parts.map((c) => c.title)]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="sequenceShelf">
      <input
        type="search"
        aria-label={tr("Find a sequence")}
        placeholder={tr("Find a sequence")}
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      {error && <p role="alert">{tr(error)}</p>}
      {removed && (
        <button onClick={() => update(undefined, removed)}>
          {tr("Undo removal")} · {removed.name}
        </button>
      )}
      {!matches.length && (
        <p>
          {rows.length
            ? tr("No matches")
            : tr("Save a sequence from the Chapters drawer.")}
        </p>
      )}
      {matches.map((s) => (
        <details key={keyOf(s)}>
          <summary>
            <Thumbnail id={s.video.id} />
            <span>
              <strong>{s.name}</strong>
              <small>
                {s.video.title} · {s.video.by}
              </small>
            </span>
          </summary>
          <small>
            {tr("Pass")} {s.round}/{s.rounds} · {s.index + 1}/{s.parts.length} ·{" "}
            {clock(s.position)}
          </small>
          <ol>
            {s.parts.map((c) => (
              <li key={c.time}>
                {c.title} · {clock(c.time)}
              </li>
            ))}
          </ol>
          <button
            onClick={() => {
              preferSequence(keyOf(s));
              close();
              play(
                {
                  ...s.video,
                  progress: 0,
                  duration: "",
                  stats: "",
                  channel: "",
                },
                undefined,
                s.position,
              );
            }}
          >
            {tr("Open video")} · {clock(s.position)}
          </button>
          <small>
            {tr(
              "To run the sequence, open Chapters → Chapter sequence in the video.",
            )}
          </small>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(
                new FormData(e.currentTarget).get("name"),
              ).trim();
              if (name) update(s, { ...s, name });
            }}
          >
            <input
              aria-label={tr("Sequence name")}
              name="name"
              required
              maxLength={64}
              defaultValue={s.name}
            />
            <button>{tr("Rename")}</button>
          </form>
          <button onClick={() => update(s)}>{tr("Remove")}</button>
        </details>
      ))}
    </section>
  );
}
