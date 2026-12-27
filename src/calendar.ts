import type { Video } from "./browser";
const utc = (n: number) =>
  new Date(n).toISOString().replace(/[-:]|\.\d{3}/g, "");
function escapeText(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, " ")
    .replace(/[,;]/g, "\\$&");
}
// RFC 5545 counts bytes, including the continuation space.
const encoder = new TextEncoder();
function fold(line: string) {
  let result = "",
    bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += char;
    bytes += size;
  }
  return result;
}
export function eventFile(items: Video[], alert = 10, minutes = 60) {
  const now = Date.now();
  const rows = [
    ...new Map(
      items
        .filter(
          (v) =>
            v.upcoming &&
            v.upcoming > now &&
            v.upcoming < 8640000000000000 - minutes * 60000 &&
            /^[\w-]{11}$/.test(v.id),
        )
        .map((v) => [v.id, v]),
    ).values(),
  ];
  if (!rows.length) return;
  const contents = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//iTube//Streams//EN",
    ...rows.flatMap((v) => {
      const start = v.upcoming!;
      return [
        "BEGIN:VEVENT",
        "UID:" + v.id + "@" + location.hostname,
        "DTSTAMP:" + utc(now),
        "DTSTART:" + utc(start),
        "DTEND:" + utc(start + minutes * 60000),
        "SUMMARY:" + escapeText(v.title),
        ...(v.by ? ["DESCRIPTION:" + escapeText(v.by)] : []),
        "URL:" +
          location.origin +
          "/#share=" +
          encodeURIComponent("https://youtu.be/" + v.id),
        ...(alert < 0
          ? []
          : [
              "BEGIN:VALARM",
              alert ? "TRIGGER:-PT" + alert + "M" : "TRIGGER:PT0S",
              "ACTION:DISPLAY",
              "DESCRIPTION:" + escapeText(v.title),
              "END:VALARM",
            ]),
        "END:VEVENT",
      ];
    }),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
  return new File(
    [contents],
    rows.length === 1 ? "stream.ics" : "streams.ics",
    { type: "text/calendar" },
  );
}
export function downloadCalendar(file: File) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function calendar(v: Video) {
  const file = eventFile([v]);
  if (file) downloadCalendar(file);
}
