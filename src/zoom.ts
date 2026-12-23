type Point = { x: number; y: number };
const limit = (n: number, max: number) => Math.min(max, Math.max(-max, n));

// Coordinates are relative to the center of the untransformed stage. Clamp
// against the actual picture, not the letterbox bars around a contained video.
export function videoZoom(stage: HTMLElement, video: HTMLVideoElement) {
  let scale = 1,
    x = 0,
    y = 0,
    filled = false;
  let anchor = { x: 0, y: 0, scale: 1 };
  const fillButton = stage.querySelector<HTMLButtonElement>(".zoomFill");
  const badge = stage.querySelector<HTMLElement>(".zoomReset");
  function bounds() {
    const w = Math.max(1, stage.clientWidth),
      h = Math.max(1, stage.clientHeight);
    const aspect =
      video.videoWidth && video.videoHeight
        ? video.videoWidth / video.videoHeight
        : 16 / 9;
    const width = Math.min(w, h * aspect),
      height = width / aspect;
    return { w, h, width, height, fill: Math.max(w / width, h / height) };
  }
  function draw() {
    const { w, h, width, height, fill } = bounds();
    if (filled) scale = Math.min(8, fill);
    if (scale < 1.015) {
      scale = 1;
      filled = false;
    }
    x = limit(x, Math.max(0, (width * scale - w) / 2));
    y = limit(y, Math.max(0, (height * scale - h) / 2));
    video.style.transform =
      scale > 1.001 ? `translate3d(${x}px,${y}px,0) scale(${scale})` : "";
    if (fillButton) {
      fillButton.hidden = fill <= 1.03 || scale > 1.001;
    }
    if (badge) {
      badge.hidden = scale <= 1.001;
      badge.textContent = filled
        ? "Fill · Reset"
        : scale.toFixed(1) + "× · Reset";
    }
  }
  function center(a: Point, b: Point) {
    const r = stage.getBoundingClientRect();
    return {
      x: (a.x + b.x - r.left - r.right) / 2,
      y: (a.y + b.y - r.top - r.bottom) / 2,
    };
  }
  function reset() {
    scale = 1;
    x = y = 0;
    filled = false;
    draw();
  }
  return {
    active: () => scale > 1.001,
    reset,
    fill() {
      filled = true;
      x = y = 0;
      draw();
    },
    draw,
    begin(a: Point, b: Point) {
      const p = center(a, b);
      anchor = { x: (p.x - x) / scale, y: (p.y - y) / scale, scale };
    },
    pinch(a: Point, b: Point, ratio: number) {
      const p = center(a, b);
      const { fill } = bounds();
      const raw = anchor.scale * ratio;
      filled =
        fill > 1.03 &&
        fill <= 8 &&
        Math.abs(raw - fill) < fill * (filled ? 0.1 : 0.055);
      scale = filled ? fill : Math.min(8, Math.max(1, raw));
      x = p.x - anchor.x * scale;
      y = p.y - anchor.y * scale;
      draw();
    },
    pan(dx: number, dy: number) {
      x += dx;
      y += dy;
      draw();
    },
  };
}
