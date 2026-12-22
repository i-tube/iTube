import { useEffect, useRef, type RefObject } from "react";

// Display-only. Drawing a cross-origin frame is allowed, reading it back isn't.
// Keep the original media element and network permissions unchanged.
export function Ambient({
  screen,
  poster,
  intensity,
}: {
  screen: RefObject<HTMLVideoElement | null>;
  poster: string;
  intensity: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    blend = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const video = screen.current!,
      canvas = ref.current!,
      ctx = canvas.getContext("2d"),
      overlay = blend.current!,
      other = overlay.getContext("2d");
    if (!ctx || !other) return;
    let front = false;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const controller = new AbortController();
    const opts = { signal: controller.signal };
    let timer = 0,
      visible = true;
    function sample() {
      clearTimeout(timer);
      if (!visible || document.hidden || video.ended || reduce.matches) return;
      if (video.readyState >= 2 && video.videoWidth) {
        try {
          // Project the lower edge onto the details area. The two buffers
          // crossfade without sampling pixels back across the CDN boundary.
          const h = Math.max(1, Math.floor(video.videoHeight * 0.32));
          (front ? ctx! : other!).drawImage(
            video,
            0,
            video.videoHeight - h,
            video.videoWidth,
            h,
            0,
            0,
            canvas.width,
            canvas.height,
          );
          front = !front;
          canvas.dataset.active = "true";
          overlay.style.opacity = front ? "1" : "0";
        } catch {
          return;
        }
      }
      if (!video.paused) timer = window.setTimeout(sample, 520);
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sample();
    });
    observer.observe(canvas);
    for (const name of ["playing", "pause", "ended", "seeked"])
      video.addEventListener(name, sample, opts);
    document.addEventListener("visibilitychange", sample, opts);
    reduce.addEventListener("change", sample, opts);
    sample();
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      controller.abort();
    };
  }, [screen]);
  return (
    <div
      className="ambient"
      aria-hidden="true"
      style={{
        opacity: intensity / 100,
        backgroundImage: "url(" + JSON.stringify(poster) + ")",
      }}
    >
      <canvas width={24} height={5} ref={ref} />
      <canvas
        width={24}
        height={5}
        ref={blend}
        style={{ opacity: 0, transition: "opacity 470ms linear" }}
      />
    </div>
  );
}
