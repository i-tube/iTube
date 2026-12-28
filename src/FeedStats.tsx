import { Play } from "lucide-react";
import { localStats } from "./locale";

// Only compact the card display. Keep the original text for search and filters.
function shortenAge(text: string) {
  return text
    .replace(
      /^vor\s+(\d+)\s+(Sekunden?|Minuten?|Stunden?|Tagen?|Tag|Wochen?|Monaten?|Monat|Jahren?|Jahr)$/i,
      (_, n, unit) =>
        "vor " +
        n +
        " " +
        (
          {
            se: "Sek.",
            mi: "Min.",
            st: "Std.",
            ta: "Tg.",
            wo: "Wo.",
            mo: "Mon.",
            ja: "J.",
          } as Record<string, string>
        )[unit.slice(0, 2).toLowerCase()],
    )
    .replace(
      /^(\d+) (second|minute|hour|day|week|month|year)s? ago$/i,
      (_, n, unit) =>
        n +
        (
          {
            second: "s",
            minute: "m",
            hour: "h",
            day: "d",
            week: "w",
            month: "mo",
            year: "y",
          } as Record<string, string>
        )[unit.toLowerCase()] +
        " ago",
    );
}
export function FeedStats({ stats, id }: { stats?: string; id: string }) {
  if (!stats) return null;
  const full = localStats(stats);
  const match = full.match(
    /^(\d[\d.,\s]*(?:(?:Tsd|Mio|Mrd)\.?|[KMB])?)\s+(?:Aufrufe?|views?)(?:\s*[·•]\s*(.+))?$/i,
  );
  if (!match) return <span id={id}>{shortenAge(full)}</span>;
  return (
    <span
      className="feedStats"
      role="img"
      id={id}
      title={full}
      aria-label={full}
    >
      <span className="feedCount">
        <Play aria-hidden="true" size={12} />
        {match[1].trim()}
      </span>
      {match[2] && <span className="feedAge">{shortenAge(match[2])}</span>}
    </span>
  );
}
