import { useEffect, useState, type RefObject } from "react";
import { prefix } from "./sponsor";
export type Branding = "Off" | "Titles" | "Thumbnails" | "Both";
type Alternative = { title?: string; image?: string };
type Vote = {
  original: boolean;
  votes: number;
  locked: boolean;
  title?: string;
  timestamp?: number;
};
const cache = new Map<string, { data: Alternative; until: number }>();
const pending = new Map<string, Promise<Alternative>>();
function best(items?: Vote[]) {
  const top = items?.[0];
  if (top && !top.original && (top.locked || top.votes >= 0)) return top;
}
async function request(id: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const r = await fetch(
      "https://sponsor.ajay.app/api/branding/" + (await prefix(id)),
      {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: controller.signal,
      },
    );
    if (!r.ok && r.status !== 404) throw Error();
    const record = r.ok ? (await r.json())[id] : undefined;
    const title = best(record?.titles)?.title;
    const time = best(record?.thumbnails)?.timestamp;
    const data: Alternative = {};
    if (typeof title === "string" && title.trim()) data.title = title.trim();
    if (typeof time === "number" && Number.isFinite(time) && time >= 0)
      data.image =
        "https://dearrow-thumb.ajay.app/api/v1/getThumbnail?videoID=" +
        id +
        "&time=" +
        time;
    if (cache.size >= 400) cache.delete(cache.keys().next().value!);
    cache.set(id, { data, until: Date.now() + 1800000 });
    return data;
  } finally {
    clearTimeout(timer);
    pending.delete(id);
  }
}
export function useBranding(
  id: string,
  mode: Branding,
  element?: RefObject<HTMLElement | null>,
) {
  const [result, set] = useState<{ id: string; data: Alternative } | undefined>(
    () => {
      const hit = cache.get(id);
      return hit && hit.until > Date.now() ? { id, data: hit.data } : undefined;
    },
  );
  useEffect(() => {
    if (mode === "Off") return;
    let active = true;
    function load() {
      if (!active) return;
      const hit = cache.get(id);
      if (hit && hit.until > Date.now()) {
        set({ id, data: hit.data });
        return;
      }
      const job = pending.get(id) || request(id);
      pending.set(id, job);
      void job
        .then((data) => {
          if (active) set({ id, data });
        })
        .catch(() => {});
    }
    if (!element?.current) {
      load();
      return () => {
        active = false;
      };
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        load();
      }
    });
    observer.observe(element.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [id, mode, element]);
  const data = result?.id === id ? result.data : undefined;
  return {
    title: mode === "Titles" || mode === "Both" ? data?.title : undefined,
    image: mode === "Thumbnails" || mode === "Both" ? data?.image : undefined,
  };
}
