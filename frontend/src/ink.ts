import {
  type Point,
  type Annotation,
  type Box,
  type ScorePage,
  type Score,
} from "./model";
export const bounds = (pts: Point[]): Box => {
  let x = Infinity,
    y = x,
    r = -x,
    b = -x;
  for (const p of pts) {
    x = Math.min(x, p[0]);
    y = Math.min(y, p[1]);
    r = Math.max(r, p[0]);
    b = Math.max(b, p[1]);
  }
  return [x, y, r - x, b - y];
};
export function inside(p: Point, poly: Point[]) {
  let match = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x, y] = poly[i],
      [u, v] = poly[j];
    if (y > p[1] !== v > p[1] && p[0] < ((u - x) * (p[1] - y)) / (v - y) + x)
      match = !match;
  }
  return match;
}
export function near(p: Point, s: Annotation) {
  const [x, y, w, h] = bounds(s.pts);
  const r = 0.014 + s.width / 1500;
  if (s.tool === "text") return Math.hypot(x - p[0], y - p[1]) < 0.06;
  if (p[0] < x - r || p[1] < y - r || p[0] > x + w + r || p[1] > y + h + r)
    return false;
  if (["rect", "oval"].includes(s.tool)) return true;
  return s.pts.some(([u, v], i) => {
    const [a, b] = s.pts[i - 1] ?? [u, v];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a) * (u - a) + (p[1] - b) * (v - b)) /
          ((u - a) ** 2 + (v - b) ** 2 || 1),
      ),
    );
    return Math.hypot(a + t * (u - a) - p[0], b + t * (v - b) - p[1]) < r;
  });
}
export function paint(
  ctx: CanvasRenderingContext2D,
  s: Annotation,
  selected = false,
) {
  const { width: w, height: h } = ctx.canvas;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = s.color;
  ctx.globalAlpha = s.opacity * (s.tool === "marker" ? 0.36 : 1);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const width = (ctx.lineWidth =
    ((s.width * w) / 850) * (s.tool === "marker" ? 6 : 1));
  const pts = s.pts,
    [x, y] = [pts[0][0] * w, pts[0][1] * h],
    [u, v] = [pts.at(-1)![0] * w, pts.at(-1)![1] * h];
  ctx.beginPath();
  if (["crop", "area", "lasso"].includes(s.tool)) {
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = "#336df5";
    ctx.lineWidth = 2;
  }
  switch (s.tool) {
    case "text":
      ctx.translate(x, y);
      ctx.rotate(s.angle || 0);
      ctx.font = "500 " + width * 7 + "px sans-serif";
      ctx.fillText(s.text || "", 0, 0);
      break;
    case "rect":
    case "crop":
    case "area":
      ctx.rect(x, y, u - x, v - y);
      break;
    case "oval":
      ctx.ellipse(
        (x + u) / 2,
        (y + v) / 2,
        Math.abs(u - x) / 2,
        Math.abs(v - y) / 2,
        0,
        0,
        Math.PI * 2,
      );
      break;
    case "line":
    case "arrow":
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      if (s.tool === "arrow")
        for (const offset of [-0.52, 0.52]) {
          const theta = Math.atan2(y - v, x - u) + offset;
          ctx.moveTo(u, v);
          ctx.lineTo(
            u + width * 5 * Math.cos(theta),
            v + width * 5 * Math.sin(theta),
          );
        }
      break;
    default:
      ctx.moveTo(x, y);
      ctx.lineTo(x + 0.01, y);
      for (const [a, b, pressure] of pts) {
        ctx.lineTo(a * w, b * h);
        if (s.tool === "pen") {
          ctx.lineWidth = width * (0.3 + 1.4 * pressure);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(a * w, b * h);
        }
      }
  }
  ctx.stroke();
  ctx.restore();
  if (selected) {
    const [x, y, a, b] = bounds(pts);
    ctx.save();
    ctx.strokeStyle = "#396aec";
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 2;
    ctx.strokeRect(x * w - 8, y * h - 8, a * w + 16, b * h + 16);
    ctx.restore();
  }
}
export function composite(
  canvas: HTMLCanvasElement,
  page: ScorePage,
  score: Score,
  selected: string[] = [],
) {
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const layer of score.layers)
    if (layer.visible)
      for (const s of page.ink)
        if (s.layer === layer.id) paint(ctx, s, selected.includes(s.id));
}
export function reshape(s: Score, id: string, crop?: Box) {
  const p = s.pages.find((p) => p.id === id)!;
  const [l, t, w, h] = crop || [0, 0, 1, 1];
  const transform = ([x, y, a]: Point): Point =>
    crop ? [(x - l) / w, (y - t) / h, a] : [1 - y, x, a];
  function mapBox([x, y, w, h]: Box): Box {
    return bounds([transform([x, y, 0]), transform([x + w, y + h, 0])]);
  }
  const [cx, cy, cw, ch] = p.crop;
  for (const track of s.tracks)
    for (const bar of track.bars)
      if (bar.page === id) bar.box = mapBox(bar.box);
  for (const a of p.ink) {
    a.pts = a.pts.map(transform);
    a.width /= crop ? w : p.ratio;
    if (!crop && a.tool === "text") a.angle = (a.angle || 0) + Math.PI / 2;
  }
  if (p.ai) {
    p.ai.boxes = p.ai.boxes.map(mapBox);
    p.ai.staffs = p.ai.staffs.map(mapBox);
  }
  if (!crop) p.rotation = (p.rotation + 1) % 4;
  p.crop = crop ? [cx + l * cw, cy + t * ch, w * cw, h * ch] : mapBox(p.crop);
  p.ratio = crop ? (p.ratio * h) / w : 1 / p.ratio;
}
