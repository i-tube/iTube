export type Line = { start: number; end: number; text: string };

function fold(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// Return the shortest matching span. Don't bridge long silences or include
// a neighbouring cue when the complete match is already in one line.
export function transcriptMatches(
  lines: Line[],
  query: string,
  anyOrder: boolean,
) {
  const needle = fold(query);
  const words = needle.split(" ");
  const normalized = lines.map((line) =>
    needle ? fold(line.text) : line.text,
  );
  function matches(text: string) {
    if (!needle) return text.includes(query.trim());
    if (!anyOrder) return text.includes(needle);
    const tokens = new Set(text.split(" "));
    return words.every((w) => tokens.has(w));
  }
  const results: { line: Line; first: number; last: number }[] = [];
  for (let first = 0; first < lines.length; first++) {
    let text = normalized[first];
    for (let last = first; last < lines.length && last < first + 3; last++) {
      if (last > first) {
        if (!needle || lines[last].start - lines[last - 1].end > 3) break;
        text = (text + " " + normalized[last]).trim();
      }
      if (!matches(text)) continue;
      if (
        last > first &&
        matches(normalized.slice(first + 1, last + 1).join(" "))
      )
        break;
      const part = lines.slice(first, last + 1);
      results.push({
        first,
        last,
        line:
          last === first
            ? lines[first]
            : {
                start: lines[first].start,
                end: Math.max(...part.map((l) => l.end)),
                text: part.map((l) => l.text).join(" "),
              },
      });
      break;
    }
  }
  return results;
}
