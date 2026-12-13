import digits from "./digits.json";
type Box = [number, number, number, number];
type Mark = { x: number; y: number; w: number; h: number; area: number };
type Staff = {
  y: number;
  u: number;
  left: number;
  right: number;
  lines: number[];
};

function groups(a: number[], distance = 1) {
  const out: number[][] = [];
  for (const v of a) {
    const p = out.at(-1);
    if (!p || v - p.at(-1)! > distance) out.push([v]);
    else p.push(v);
  }
  return out;
}
const mean = (a: number[]) => a.reduce((s, n) => s + n, 0) / a.length;
// Sparse flood fill on foreground pixels. Limit components on noisy pages.
function marks(data: Uint8Array, w: number, value: number): Mark[] {
  const out: Mark[] = [],
    seen = new Uint8Array(data.length),
    q = new Int32Array(data.length);
  for (let p = 0; p < data.length; p++) {
    if (data[p] !== value || seen[p]) continue;
    q[0] = p;
    seen[p] = 1;
    let tail = 1,
      x0 = w,
      x1 = 0,
      y0 = data.length,
      y1 = 0;
    for (let i = 0; i < tail; i++) {
      const j = q[i],
        x = j % w,
        y = Math.floor(j / w);
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (let dy = -w; dy <= w; dy += w)
        for (let dx = -1; dx <= 1; dx++) {
          const k = j + dy + dx;
          if (x + dx >= 0 && x + dx < w && !seen[k] && data[k] === value) {
            seen[k] = 1;
            q[tail++] = k;
          }
        }
    }
    if (tail >= 3)
      out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area: tail });
    if (out.length > 32000)
      throw Error("画像のノイズが多すぎます。楽譜の範囲を切り出してください。");
  }
  return out;
}
function staves(gray: Uint8Array, labels: Uint8Array, w: number, h: number) {
  const rows: number[] = [],
    lefts: number[] = [],
    rights: number[] = [];
  for (let y = 0; y < h; y++) {
    let ink = 0,
      lines = 0,
      left = w,
      right = 0;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (gray[i] < 188) {
        ink++;
        if (labels[i] === 4) {
          lines++;
          left = Math.min(left, x);
          right = x;
        }
      }
    }
    if (ink > w * 0.33 && lines > w * 0.055) {
      rows.push(y);
      lefts[y] = left;
      rights[y] = right;
    }
  }
  const lines = groups(rows).map((g) => Math.round(mean(g)));
  const result: Staff[] = [];
  for (let i = 0; i <= lines.length - 5; i++) {
    const five = lines.slice(i, i + 5),
      y = five[0],
      u = (five[4] - y) / 4;
    if (
      u < 3 ||
      five.some((v, j) => Math.abs(v - y - u * j) > Math.max(1.3, u * 0.16))
    )
      continue;
    const left = Math.min(...five.map((k) => lefts[k])),
      right = Math.max(...five.map((k) => rights[k]));
    if (right - left > w * 0.24)
      result.push({ y, u, left, right, lines: five });
    i += 4;
  }
  return result;
}
function match(
  ink: Uint8Array,
  w: number,
  mark: Mark,
  fonts: string[][],
  meter = false,
) {
  let best = -1,
    digit = -1;
  for (const font of fonts)
    for (let n = 0; n < 10; n++) {
      let dot = 0,
        a = 0,
        b = 0;
      for (let y = 0; y < 16; y++) {
        if (meter && (y === 7 || y === 8 || y === 0 || y === 15)) continue;
        for (let x = 0; x < 12; x++) {
          const pixel =
            ink[
              (mark.y + Math.floor(((y + 0.5) * mark.h) / 16)) * w +
                mark.x +
                Math.floor(((x + 0.5) * mark.w) / 12)
            ] / 255;
          const ref = parseInt(font[n][y * 12 + x], 16) / 15;
          dot += pixel * ref;
          a += pixel * pixel;
          b += ref * ref;
        }
      }
      const r = dot / Math.sqrt(a * b);
      if (r > best) {
        best = r;
        digit = n;
      }
    }
  return { digit, score: best };
}
function signatures(
  ink: Uint8Array,
  labels: Uint8Array,
  w: number,
  staff: Staff,
  limits: number[],
) {
  const { u, y } = staff;
  const hits = [];
  const h = Math.round(2 * u);
  for (let i = 1; i < limits.length; i++) {
    const start = limits[i - 1],
      end = Math.min(start + 14 * u, start + (limits[i] - start) * 0.6);
    let best = 0,
      n = 0,
      d = 0;
    for (let x = Math.ceil(start + u * 0.8); x < end; x++) {
      let support = 0;
      for (let dy = 0; dy < 4 * u; dy += 2) {
        for (let dx = -Math.round(u * 0.72); dx <= u * 0.72; dx += 2)
          if (labels[(y + dy) * w + x + dx] === 5) support++;
      }
      if (support < 0.14 * u * u) continue;
      for (const scale of [1.35, 1.55, 1.75, 1.95]) {
        const m = {
          x: Math.round(x - (u * scale) / 2),
          w: Math.round(scale * u),
          h,
          y,
          area: 0,
        };
        const low = match(
          ink,
          w,
          { ...m, y: Math.round(y + 2 * u) },
          [digits.meter],
          true,
        );
        if (low.score < 0.71 || ![2, 4, 8].includes(low.digit)) continue;
        for (const ratio of [0.85, 1, 1.15]) {
          const high = match(
            ink,
            w,
            {
              ...m,
              x: Math.round(x - (m.w * ratio) / 2),
              w: Math.round(m.w * ratio),
            },
            [digits.meter],
            true,
          );
          const score = low.score * high.score;
          if (score > best && high.score > 0.71 && high.digit) {
            best = score;
            n = high.digit;
            d = low.digit;
          }
        }
      }
    }
    if (best > 0.56) hits.push({ i, n, d });
  }
  return hits;
}
function readTempos(ink: Uint8Array, w: number, staffs: Staff[], boxes: Box[]) {
  const height = ink.length / w;
  const regions = marks(
    ink.map((v) => (v > 110 ? 1 : 0)),
    w,
    1,
  );
  const tempos = [];
  for (const { y, u } of staffs) {
    const above = regions.filter((r) => r.y + r.h < y && r.y > y - 9 * u);
    const strokes = above.filter(
      (r) => r.w > u * 0.7 && r.w < 2 * u && r.h < 0.4 * u && r.w > r.h * 3,
    );
    for (const a of strokes) {
      if (
        !strokes.some(
          (b) =>
            Math.abs(a.x - b.x) < u * 0.23 &&
            b.y - a.y > 0.27 * u &&
            b.y - a.y < 0.83 * u,
        )
      )
        continue;
      const numbers = above
        .filter(
          (r) =>
            r.x > a.x + a.w &&
            r.x < a.x + 6 * u &&
            r.h > u &&
            r.h < 2.45 * u &&
            r.w < 1.65 * u &&
            Math.abs(r.y + r.h * 0.5 - a.y) < u * 0.65,
        )
        .sort((p, q) => p.x - q.x);
      if (numbers.length < 2 || numbers[0].x > a.x + a.w + 1.6 * u) continue;
      let value = "";
      for (const [i, n] of numbers.slice(0, 3).entries()) {
        if (i && n.x - numbers[i - 1].x - numbers[i - 1].w > u * 0.5) break;
        const hit = match(ink, w, n, digits.text);
        if (hit.score < 0.62) break;
        value += hit.digit;
      }
      const measureIndex = boxes.findIndex(
        ([x, t, b, h]) =>
          a.x / w >= x &&
          a.x / w < x + b &&
          y / height >= t &&
          y / height < t + h,
      );
      if (measureIndex >= 0 && +value >= 20 && +value <= 400)
        tempos.push({
          measureIndex,
          positionInMeasure: 0,
          bpm: +value,
          beatUnit: 1,
        });
    }
  }
  return tempos;
}
export function decode(
  gray: Uint8Array,
  labels: Uint8Array,
  w: number,
  h: number,
) {
  const ink = gray.map((v) => 255 - v);
  const staffs = staves(gray, labels, w, h);
  if (!staffs.length)
    throw Error(
      "五線を検出できません。傾きや余白を調整して、印刷譜で再度お試しください。",
    );
  const bars = marks(labels, w, 1),
    heads = marks(labels, w, 2);
  const boxes: Box[] = [],
    meters: Record<number, [number, number]> = {},
    notes: Box[] = [];
  const norm = (x: number, y: number, r: number, b: number): Box => [
    x / w,
    y / h,
    (r - x) / w,
    (b - y) / h,
  ];
  const spans = (s: Staff) =>
    bars.filter(
      (b) =>
        b.y < s.y + 0.45 * s.u &&
        b.y + b.h > s.y + 3.55 * s.u &&
        b.w < s.u * 2.5,
    );
  for (let i = 0; i < staffs.length; i++) {
    const first = staffs[i],
      { u, left, right } = first,
      lines = spans(first);
    let last = first;
    while (i + 1 < staffs.length) {
      const next = staffs[i + 1];
      if (!lines.some((b) => b.y + b.h >= next.y + next.u * 3.5)) break;
      last = next;
      i++;
    }
    const top = Math.max(0, first.y - 3 * u),
      bottom = Math.min(h, last.y + 7 * last.u);
    const boundaries = [left];
    for (const x of lines
      .filter((b) => b.y + b.h > last.y + last.u * 3.55)
      .map((b) => b.x + b.w / 2)
      .sort((a, b) => a - b)) {
      if (x - boundaries.at(-1)! > 3 * u && x < right - 2 * u)
        boundaries.push(x);
    }
    boundaries.push(right);
    const signs = signatures(ink, labels, w, first, boundaries);
    for (let j = 1; j < boundaries.length; j++) {
      const a = boundaries[j - 1],
        b = boundaries[j];
      const meter = signs.find((m) => m.i === j);
      if (meter) meters[boxes.length] = [meter.n, meter.d];
      boxes.push(norm(a, top, b, bottom));
    }
    for (const m of heads) {
      if (
        m.y >= top &&
        m.y + m.h <= bottom &&
        m.area > 0.32 * u * u &&
        m.w > 0.65 * u &&
        m.h > 0.5 * u &&
        m.w < 3 * u
      )
        notes.push(norm(m.x, m.y, m.x + m.w, m.y + m.h));
    }
  }
  const tempos = readTempos(ink, w, staffs, boxes);
  return {
    boxes,
    meters,
    tempos,
    staffs: staffs.map((s) => norm(s.left, s.y, s.right, s.y + 4 * s.u)),
    notes,
    rests: [],
    events: [],
    directions: [],
    expressions: [],
    beats: [],
    first: null,
    pickup: false,
    raster: [w, h],
    engine: "LiteRT Web",
    warnings: [
      "端末解析では五線と小節線、符頭、数字の拍子と速度を推定します。休符・音価・反復・弱起・速度表現は手動で確認してください。",
    ],
  };
}
