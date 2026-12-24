import type Hls from "hls.js";

type Track = { name: string; language: string };
type NativeTrack = { label: string; language: string; enabled: boolean };
type NativeVideo = HTMLVideoElement & {
  audioTracks?: EventTarget & ArrayLike<NativeTrack>;
};
export type AudioMenu = {
  labels: string[];
  languages: string[];
  current: number;
  choose: (index: number) => void;
};

function originalIndex(tracks: Track[], language?: string) {
  const explicit = tracks.findIndex(
    (t) =>
      /\b(original|originalton|originalfassung|originale|origineel|oryginał)\b/i.test(
        t.name,
      ) && !/dubbed|descriptive|description|commentary/i.test(t.name),
  );
  if (explicit >= 0 || !language) return explicit;
  const candidates = tracks
    .map((t, i) => ({ ...t, i }))
    .filter(
      (t) =>
        t.language &&
        !/dubbed|descriptive|description|commentary/i.test(t.name),
    );
  const lang = language.toLowerCase();
  const exact = candidates.filter((t) => t.language.toLowerCase() === lang);
  const matches = exact.length
    ? exact
    : candidates.filter(
        (t) => t.language.toLowerCase().split("-")[0] === lang.split("-")[0],
      );
  return matches.length === 1 ? matches[0].i : -1;
}

// A player is keyed by video ID. Keep a manual choice through HLS group changes
// and retries, without applying it to the next video.
export function audioController(
  choice: { current: Track | null },
  display: (menu?: AudioMenu) => void,
  language?: string,
  savedLanguage?: string,
) {
  function sync(tracks: Track[], current: number, select: (i: number) => void) {
    if (!tracks.length) {
      display();
      return;
    }
    const original = originalIndex(tracks, language);
    const preferred = choice.current;
    const match = preferred
      ? tracks.findIndex(
          (t) => t.name === preferred.name && t.language === preferred.language,
        )
      : tracks.findIndex(
          (t) => !!savedLanguage && t.language === savedLanguage,
        );
    const target = match < 0 ? original : match;
    const languages = tracks.map((t) => t.language);
    if (target >= 0 && target !== current) {
      try {
        select(target);
        current = target;
      } catch {
        /* Keep playing if the browser blocks switching. */
      }
    }
    const labels = tracks.map((t, i) => {
      const text = t.name || t.language || "Track " + (i + 1);
      return i === original && !/\boriginal\b/i.test(text)
        ? text + " (original)"
        : text;
    });
    const choose = (index: number) => {
      if (!tracks[index]) return;
      select(index);
      choice.current = tracks[index];
      display({ languages, labels, current: index, choose });
    };
    display({ languages, labels, current, choose });
  }
  return {
    direct(tracks: Track[], select: (i: number) => void) {
      sync(tracks, 0, select);
    },
    native(video: NativeVideo, signal: AbortSignal) {
      const list = video.audioTracks;
      if (!list) return;
      function refresh() {
        if (signal.aborted) return;
        const tracks = Array.from(list!);
        sync(
          tracks.map((t) => ({
            name: t.label || "",
            language: t.language || "",
          })),
          tracks.findIndex((t) => t.enabled),
          (i) => {
            tracks[i].enabled = true;
            for (const t of tracks)
              if (t !== tracks[i] && t.enabled) t.enabled = false;
          },
        );
      }
      for (const name of ["addtrack", "removetrack", "change"])
        list.addEventListener(name, refresh, { signal });
      if (video.readyState >= 1) refresh();
      video.addEventListener("loadedmetadata", refresh, { signal });
      video.addEventListener("playing", refresh, { signal, once: true });
    },
    hls(hls: Hls) {
      sync(
        hls.audioTracks.map((t) => ({ name: t.name, language: t.lang || "" })),
        hls.audioTrack,
        (i) => {
          hls.audioTrack = i;
        },
      );
    },
  };
}
