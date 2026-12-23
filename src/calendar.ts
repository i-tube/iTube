import type { Video } from "./browser";
const utc = (n: number) =>
  new Date(n).toISOString().replace(/[-:]|\.\d{3}/g, "");
export function calendar(v: Video) {
  const start = v.upcoming!;
  const title = v.title
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, " ")
    .replace(/[,;]/g, "\\$&");
  const url =
    location.origin +
    "/#share=" +
    encodeURIComponent("https://youtu.be/" + v.id);
  const contents = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//iTube//Streams//EN",
    "BEGIN:VEVENT",
    "UID:" + v.id + "@" + location.hostname,
    "DTSTAMP:" + utc(Date.now()),
    "DTSTART:" + utc(start),
    "DTEND:" + utc(start + 3600000),
    "SUMMARY:" + title,
    "URL:" + url,
    "BEGIN:VALARM",
    "TRIGGER:-PT10M",
    "ACTION:DISPLAY",
    "DESCRIPTION:Stream starts in 10 minutes",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([contents], { type: "text/calendar;charset=utf-8" }),
  );
  a.download = "stream.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
