import { z } from "zod";
import edition from "./edition.json";
export const APP = import.meta.env.VITE_APP_NAME || "ScoreFlow";
export const uid = () => crypto.randomUUID() as string;
export const clamp = (x: number, low: number, high: number) =>
  Math.max(low, Math.min(high, x));
const num = z.number(),
  id = z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_-]+$/),
  int = num.int().positive(),
  normal = num.min(0).max(1.001);
const box = z.tuple([num, num, num, num]);
export type Box = z.infer<typeof box>;
const reference = z.object({
  measureIndex: num,
  positionInMeasure: normal,
  bpm: num.positive(),
  beatUnit: num.positive().optional(),
});
const analysis = z
  .object({
    page: num,
    sha: id,
    boxes: z.array(box),
    meters: z.record(z.string(), z.tuple([int, int])),
    staffs: z.array(box),
    beats: z.array(num),
    pickup: z.boolean(),
    first: num.nullable(),
    tempos: z.array(reference),
    directions: z.array(
      z.object({
        kind: num,
        measureBoundary: num,
        details: z
          .object({
            passes: z.array(num).optional(),
            totalPlays: num.optional(),
            end: z.object({ measureIndex: num }).nullish(),
          })
          .passthrough()
          .optional(),
      }),
    ),
    expressions: z.array(
      z
        .object({
          kind: z.string(),
          start: z.object({ measureIndex: num }).passthrough().nullish(),
        })
        .passthrough(),
    ),
    notes: z.array(z.unknown()),
    rests: z.array(z.unknown()),
    events: z.array(z.unknown()),
    warnings: z.array(z.string()),
    seconds: num,
  })
  .passthrough();
export type Recognition = z.infer<typeof analysis>;
export const parseRecognition = (value: unknown) => analysis.parse(value);
const stroke = z.object({
  id,
  layer: id,
  tool: z.enum([
    "pen",
    "ball",
    "marker",
    "line",
    "arrow",
    "rect",
    "oval",
    "text",
    "lasso",
    "area",
    "crop",
    "eraser",
    "hand",
  ]),
  width: num.min(0.01).max(300),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  opacity: normal,
  pts: z.array(z.tuple([num, num, num])).min(1),
  text: z.string().optional(),
  angle: num.optional(),
});
export type Annotation = z.infer<typeof stroke>;
export type Point = Annotation["pts"][number];
export type Tool = Annotation["tool"];
const layer = z.object({ id, name: z.string(), visible: z.boolean() });
export type AnnotationLayer = z.infer<typeof layer>;
const page = z.object({
  id,
  source: id,
  original: id.optional(),
  index: int,
  rotation: num.int().min(0).max(3),
  crop: box.refine(
    (b) => b[2] > 0.004 && b[3] > 0.004 && b.every((x) => x >= 0 && x <= 1.001),
  ),
  ratio: num.positive().max(50),
  thumb: z
    .string()
    .regex(/^(data:image\/(png|jpeg|webp);base64,|\/t[1-4]\.png$)/),
  edition: num.int().min(1).max(4).optional(),
  ink: z.array(stroke),
  ai: analysis.optional(),
});
export type ScorePage = z.infer<typeof page>;
export const signs = {
  "": "なし",
  start: "反復開始 𝄆",
  end: "反復終了 𝄇",
  segno: "セーニョ",
  dc: "D.C.",
  ds: "D.S.",
  fine: "Fine",
  toCoda: "To Coda",
  coda: "Coda",
};
const measure = z.object({
  id,
  page: id,
  unmapped: z.boolean().optional(),
  box: box,
  n: int.max(128),
  d: int.max(128),
  unit: num.min(0.0625).max(8),
  bpm: num.min(5).max(600),
  to: num.min(0).max(600),
  group: z.string().max(512),
  pickup: num.min(0).max(128),
  sign: z.enum(Object.keys(signs) as (keyof typeof signs)[]),
  ending: num.int().min(0).max(2),
  repeats: int.max(32),
  changes: z.array(reference).optional(),
  startRepeat: z.boolean().optional(),
});
export type Measure = z.infer<typeof measure>;
export type TimeSignatureEvent = Pick<Measure, "n" | "d">;
export type TempoEvent = z.infer<typeof reference>;
export const trackSchema = z.object({
  id,
  name: z.string(),
  bars: z.array(measure).min(1).max(25000),
});
export type TempoTrack = z.infer<typeof trackSchema>;
const settings = z.object({
  speed: num.min(0.1).max(4),
  volume: normal,
  voice: z.enum(["wood", "bell", "electro"]),
  accent: z.boolean(),
  count: num.int().min(0).max(4),
  loop: z.boolean(),
  a: int,
  b: int,
  auto: z.boolean(),
  lead: num.min(0).max(32),
  highlight: z.enum(["bar", "row", "both", "none"]),
  mode: z.enum(["single", "scroll", "spread"]),
});
export type PracticeSettings = z.infer<typeof settings>;
export const schema = z
  .object({
    id,
    title: z.string().min(1),
    artist: z.string(),
    favorite: z.boolean(),
    folder: z.string(),
    updated: num,
    recent: num,
    pages: z.array(page).min(1).max(800),
    layers: z.array(layer).min(1),
    tracks: z.array(trackSchema).min(1),
    track: id,
    settings,
    position: num.int().nonnegative(),
    page: id,
  })
  .refine(
    (s) =>
      s.pages.some((p) => p.id === s.page) &&
      s.tracks.some((t) => t.id === s.track) &&
      s.tracks.every((t) =>
        t.bars.every((b) => s.pages.some((p) => p.id === b.page)),
      ),
  );
export type Score = z.infer<typeof schema>;
export type Playlist = { name: string; ids: string[] };
export interface Preferences {
  key: "app";
  theme: "light" | "dark" | "system";
  current: string;
  folders: string[];
  lists: Playlist[];
  grid: boolean;
  sort: string;
  stylus: boolean;
}
export const defaults: Preferences = {
  key: "app",
  theme: "light",
  current: "",
  folders: [],
  lists: [],
  grid: true,
  sort: "recent",
  stylus: false,
};
export const bar = (
  page: string,
  box: Box = [0.08, 0.18, 0.84, 0.12],
  bpm = 100,
): Measure => ({
  page,
  id: uid(),
  box,
  n: 4,
  d: 4,
  bpm,
  unit: 1,
  to: 0,
  group: "",
  pickup: 0,
  sign: "",
  ending: 0,
  repeats: 2,
});
export function create(
  title: string,
  pages: ScorePage[],
  bars: Measure[] = pages.map((p) => ({ ...bar(p.id), unmapped: true })),
): Score {
  const track = { id: uid(), name: "メイン", bars };
  return {
    id: uid(),
    title,
    artist: "",
    folder: "",
    favorite: false,
    recent: Date.now(),
    updated: Date.now(),
    pages,
    layers: [{ id: uid(), name: "レイヤー 1", visible: true }],
    tracks: [track],
    track: track.id,
    position: 0,
    page: pages[0].id,
    settings: {
      speed: 1,
      volume: 0.65,
      voice: "wood",
      accent: true,
      count: 0,
      loop: false,
      a: 1,
      b: bars.length,
      auto: true,
      lead: 2,
      highlight: "bar",
      mode: "single",
    },
  };
}
export function included() {
  const pages: ScorePage[] = edition.map((_, i) => ({
    id: uid(),
    edition: i + 1,
    source: "canon",
    index: i + 1,
    rotation: 0,
    crop: [0, 0, 1, 1],
    ratio: 1879 / 1500,
    thumb: "/t" + (i + 1) + ".png",
    ink: [],
  }));
  const s = create(
    "Canon in D",
    pages,
    edition.flatMap((boxes, i) =>
      boxes.map((b) => bar(pages[i].id, b as Box, 80)),
    ),
  );
  s.artist = "Johann Pachelbel";
  return s;
}
export function convertAnalysis(page: string, a: Recognition, prior: Measure) {
  let n = prior.n,
    d = prior.d,
    bpm = prior.to || prior.bpm,
    unit = prior.unit;
  const bars = a.boxes.map((box, i) => {
    if (a.meters[i]) [n, d] = a.meters[i];
    const tempos = a.tempos
      .filter((t) => t.measureIndex === i)
      .sort((x, y) => x.positionInMeasure - y.positionInMeasure);
    const begin = tempos.find((t) => t.positionInMeasure === 0);
    if (begin) {
      unit = begin.beatUnit || 1;
      bpm = begin.bpm / unit;
    }
    const b = {
      ...bar(page, box, clamp(bpm, 5, 600)),
      n,
      d,
      unit,
      changes: tempos.filter((t) => t.positionInMeasure > 0),
    };
    if (!i && a.pickup) b.pickup = clamp((a.beats[0] * d) / 4, 0, n);
    const last = tempos.at(-1);
    if (last) {
      unit = last.beatUnit || 1;
      bpm = last.bpm / unit;
    }
    const exp = a.expressions.find(
      (e) =>
        e.start?.measureIndex === i &&
        ["RITARDANDO", "RALLENTANDO", "RITENUTO", "ACCELERANDO"].includes(
          e.kind,
        ),
    );
    if (exp) {
      bpm = b.to = clamp(
        Math.round(bpm * (exp.kind === "ACCELERANDO" ? 1.15 : 0.85)),
        5,
        600,
      );
    }
    return b;
  });
  // Stable wire ids in score-reader 0.2.1.1, directions refer to boundaries.
  const symbols: Measure["sign"][] = [
    "segno",
    "toCoda",
    "ds",
    "coda",
    "start",
    "end",
    "",
    "dc",
    "ds",
    "dc",
    "ds",
    "dc",
    "fine",
  ];
  for (const dir of a.directions) {
    const start = dir.measureBoundary,
      sign = symbols[dir.kind];
    const idx = Math.max(
      0,
      start - (["end", "dc", "ds", "fine", "toCoda"].includes(sign) ? 1 : 0),
    );
    if (dir.kind === 6) {
      for (
        let i = start;
        i < (dir.details?.end?.measureIndex ?? start + 1) && i < bars.length;
        i++
      )
        bars[i].ending = dir.details?.passes?.[0] === 2 ? 2 : 1;
    } else if (bars[idx] && sign) {
      if (sign === "start") bars[idx].startRepeat = true;
      else bars[idx].sign = sign;
      if (sign === "end")
        bars[idx].repeats = clamp(dir.details?.totalPlays || 2, 2, 32);
    }
  }
  return bars;
}
export function regenerate(
  s: Score,
  initial: number,
  only?: string,
): TempoTrack {
  let prev = bar(s.page, undefined, initial);
  const old = s.tracks.find((t) => t.id === s.track)!;
  const bars = s.pages.flatMap((p) => {
    const out =
      p.ai && (!only || only === p.id)
        ? convertAnalysis(p.id, p.ai, prev)
        : old.bars.filter((b) => b.page === p.id).map((b) => ({ ...b }));
    if (out.length) prev = out.at(-1)!;
    return out;
  });
  return { name: "AI 解析 " + s.tracks.length, bars, id: uid() };
}
