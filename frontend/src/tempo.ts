import { clamp, type Measure, type PracticeSettings } from "./model";

export interface Visit {
  id: number;
  index: number;
  bar: Measure;
  offset: number;
  start: number;
  end: number;
}
export type PlaybackSequence = Visit[];
export interface Beat {
  at: number;
  seconds: number;
  visit: number;
  beat: number;
  accent: boolean;
  bpm: number;
  quarters: number;
}
export interface Timeline {
  visits: PlaybackSequence;
  beats: Beat[];
  duration: number;
}
export const beatTime = (bpm: number, unit: number, d: number) =>
  ((60 / bpm / unit) * 4) / d;
export function grouping(b: Measure) {
  const parts = b.group.split("+").map(Number);
  const groups =
    parts.every((v) => v > 0 && Number.isInteger(v)) &&
    parts.reduce((a, c) => a + c, 0) === b.n
      ? parts
      : [b.n];
  let sum = 0;
  return groups.map((g) => {
    const p = sum;
    sum += g;
    return p;
  });
}
export function expand(bars: Measure[]) {
  const result: number[] = [];
  let i = 0,
    start = 0,
    pass = 1,
    jumped = false,
    coda = false;
  const segno = bars.findIndex((b) => b.sign === "segno"),
    target = bars.findIndex((b) => b.sign === "coda");
  for (let n = 0; i < bars.length && n < 100000; n++) {
    const b = bars[i];
    if ((b.sign === "start" || b.startRepeat) && i !== start) {
      start = i;
      pass = 1;
    }
    if (b.ending && b.ending !== pass) {
      i++;
      continue;
    }
    result.push(i);
    if (!jumped && b.sign === "end") {
      if (pass < b.repeats) {
        pass++;
        i = start;
        continue;
      }
      start = i + 1;
      if (bars[start]?.ending !== 2) pass = 1;
    }
    if (jumped && b.sign === "fine") break;
    if (jumped && !coda && b.sign === "toCoda" && target >= 0) {
      i = target;
      coda = true;
      continue;
    }
    if (!jumped && (b.sign === "dc" || b.sign === "ds")) {
      i = b.sign === "dc" ? 0 : Math.max(0, segno);
      jumped = true;
      pass = 1;
      continue;
    }
    if (b.ending === 2 && bars[i + 1]?.ending !== 2) pass = 1;
    i++;
  }
  return result.length ? result : bars.map((_, i) => i);
}
export function compile(bars: Measure[]): Timeline {
  let at = 0;
  const beats: Beat[] = [],
    visits: Visit[] = [];
  for (const index of expand(bars)) {
    const b = bars[index],
      len = b.pickup || b.n,
      accents = grouping(b);
    const item = {
      id: visits.length,
      index,
      bar: b,
      start: at,
      end: at,
      offset: beats.length,
    };
    for (let i = 0; i < len; i++) {
      const t = b.changes?.filter((c) => c.positionInMeasure * b.n <= i).at(-1);
      const bpm = t
        ? clamp(t.bpm / b.unit, 5, 600)
        : b.to
          ? b.bpm + ((b.to - b.bpm) * i) / Math.max(1, len - 1)
          : b.bpm;
      const fraction = Math.min(1, len - i);
      const seconds = beatTime(bpm, b.unit, b.d) * fraction;
      beats.push({
        at,
        seconds,
        visit: item.id,
        beat: i,
        bpm,
        quarters: (4 / b.d) * fraction,
        accent: accents.includes(i),
      });
      at += seconds;
    }
    item.end = at;
    visits.push(item);
    if (beats.length > 500000) break;
  }
  return { visits, beats, duration: at };
}
export function locate(t: Timeline, at: number) {
  let lo = 0,
    hi = t.beats.length;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (t.beats[mid].at > at) hi = mid;
    else lo = mid;
  }
  return lo;
}
export const stamp = (at: number) =>
  [Math.floor(at / 60), Math.floor(at % 60)]
    .map((n) => ("0" + n).slice(-Math.max(2, String(n).length)))
    .join(":");
export function samples(
  rate: number,
  kind: PracticeSettings["voice"],
  high: boolean,
) {
  const out = new Float32Array(Math.floor(0.062 * rate));
  const f = { wood: 900, bell: 1260, electro: 680 }[kind] * (high ? 1.55 : 1);
  for (let i = 0; i < out.length; i++) {
    const t = i / rate,
      p = t * 2 * Math.PI * f;
    out[i] =
      (Math.sin(p) + 0.26 * Math.sin(p * (kind === "wood" ? 2.56 : 2))) *
      Math.exp(-t * (kind === "bell" ? 79 : 122)) *
      (high ? 0.77 : 0.52);
  }
  return out;
}

export class Clock {
  ctx?: AudioContext;
  private timer = 0;
  private bus?: GainNode;
  private pending = new Set<AudioBufferSourceNode>();
  private active = false;
  private queue: { time: number; i: number; count: number }[] = [];
  private position = 0;
  private deadline = 0;
  private speed = 1;
  private tick = () => {};
  get playing() {
    return this.active;
  }
  halt() {
    clearInterval(this.timer);
    this.active = false;
    this.queue = [];
    for (const node of this.pending) {
      node.stop();
      node.disconnect();
    }
    this.pending.clear();
    this.bus?.disconnect();
  }
  volume(x: number) {
    if (this.bus) this.bus.gain.value = x;
  }
  elapsed() {
    return this.active && this.ctx
      ? this.position +
          Math.max(0, this.ctx.currentTime - this.deadline) * this.speed
      : this.position;
  }
  async start(
    line: Timeline,
    settings: PracticeSettings,
    offset: number,
    count: boolean,
    notify: (i: number, c: number) => void,
    finish: () => void,
    partial = 0,
  ) {
    this.halt();
    const ctx = (this.ctx ??= new AudioContext({ latencyHint: "interactive" }));
    this.active = true;
    const bus = (this.bus = ctx.createGain());
    await ctx.resume();
    if (bus !== this.bus || !this.active) return;
    bus.connect(ctx.destination);
    this.volume(settings.volume);
    const sounds = [false, true].map((ac) => {
      const arr = samples(ctx.sampleRate, settings.voice, ac);
      const buf = ctx.createBuffer(1, arr.length, ctx.sampleRate);
      buf.getChannelData(0).set(arr);
      return buf;
    });
    const { beats, visits } = line;
    const first = visits.find((v) => v.index === settings.a - 1)?.offset ?? 0;
    const last = visits.findLast((v) => v.index === settings.b - 1);
    const end = last
      ? (visits[last.id + 1]?.offset ?? beats.length)
      : beats.length;
    const loop = settings.loop && first < end;
    let idx = loop && (offset < first || offset >= end) ? first : offset;
    const n = visits[beats[idx].visit].bar.n;
    let remaining = count ? n * settings.count : 0;
    let now = ctx.currentTime + 0.045;
    this.speed = settings.speed;
    this.position = beats[idx].at;
    this.deadline = now;
    if (partial > 0 && idx === offset && !remaining) {
      const current = beats[idx];
      partial = Math.min(current.seconds, partial);
      this.position += partial;
      now += (current.seconds - partial) / settings.speed;
      if (++idx === end && loop) idx = first;
    }
    this.tick = () => {
      while (now < ctx.currentTime + 0.14 && idx < beats.length) {
        const beat = beats[idx],
          source = ctx.createBufferSource();
        source.buffer =
          sounds[
            +(
              settings.accent && (remaining ? remaining % n === 0 : beat.accent)
            )
          ];
        source.connect(bus);
        this.pending.add(source);
        source.onended = () => this.pending.delete(source);
        source.start(now);
        this.queue.push({ time: now, i: idx, count: remaining });
        now += beat.seconds / settings.speed;
        if (remaining) remaining--;
        else if (++idx === end && loop) idx = first;
      }
      const audible = ctx.currentTime - (ctx.outputLatency || 0);
      while (this.queue[0] && this.queue[0].time <= audible) {
        const { time, i, count } = this.queue.shift()!;
        this.position = beats[i].at;
        this.deadline = time + (ctx.outputLatency || 0);
        notify(i, count);
      }
      if (idx >= beats.length && audible >= now) {
        this.halt();
        finish();
      }
    };
    this.tick();
    this.timer = window.setInterval(this.tick, 16);
  }
}

function bytes(n: number, len: number) {
  return Array.from(
    { length: len },
    (_, i) => (n >> ((len - i - 1) * 8)) & 255,
  );
}
function vlq(n: number) {
  const a = [n & 127];
  while ((n >>= 7) > 0) a.unshift((n & 127) | 128);
  return a;
}
export function midi(line: Timeline, speed = 1) {
  const data: number[] = [];
  let last = 0,
    cursor = 0,
    tempo = 0,
    meter = "";
  function event(at: number, ...payload: number[]) {
    data.push(...vlq(at - last), ...payload);
    last = at;
  }
  for (const beat of line.beats) {
    const b = line.visits[beat.visit].bar,
      t = Math.round(cursor);
    if (meter !== b.n + "/" + b.d) {
      if (!Number.isInteger(Math.log2(b.d)))
        throw Error("MIDI の拍子の分母は 2 の累乗にしてください。");
      meter = b.n + "/" + b.d;
      event(t, 255, 88, 4, b.n, Math.log2(b.d), 24, 8);
    }
    const mpqn = Math.round(60000000 / (beat.bpm * b.unit * speed));
    if (mpqn > 16777215) throw Error("MIDI のテンポ範囲を下回っています。");
    if (tempo !== mpqn) {
      event(t, 255, 81, 3, ...bytes(mpqn, 3));
      tempo = mpqn;
    }
    const key = beat.accent ? 76 : 77;
    event(t, 153, key, beat.accent ? 112 : 78);
    cursor += beat.quarters * 960;
    event(Math.min(Math.round(cursor), t + 48), 137, key, 0);
  }
  event(Math.round(cursor), 255, 47, 0);
  const head = [
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    0,
    0,
    1,
    ...bytes(960, 2),
    77,
    84,
    114,
    107,
    ...bytes(data.length, 4),
  ];
  return new Uint8Array([...head, ...data]);
}
export function wav(line: Timeline, s: PracticeSettings) {
  const rate = 22050,
    size = Math.ceil((rate * line.duration) / s.speed);
  if (size > 80_000_000) throw Error("WAV の長さが上限を超えます。");
  const buf = new ArrayBuffer(44 + size * 2),
    view = new DataView(buf);
  const set = (offset: number, value: number) =>
    view.setUint32(offset, value, true);
  const str = (offset: number, value: string) =>
    Array.from(value).forEach((c, i) =>
      view.setUint8(offset + i, c.charCodeAt(0)),
    );
  str(0, "RIFF");
  set(4, size * 2 + 36);
  str(8, "WAVEfmt ");
  set(16, 16);
  set(20, 65537);
  set(24, rate);
  set(28, rate * 2);
  set(32, 16 * 65536 + 2);
  str(36, "data");
  set(40, size * 2);
  const pcm = new Int16Array(buf, 44),
    sounds = [false, true].map((high) => samples(rate, s.voice, high));
  for (const beat of line.beats) {
    const idx = Math.round((beat.at * rate) / s.speed),
      sound = sounds[+(s.accent && beat.accent)];
    for (let i = 0; i < sound.length && idx + i < size; i++)
      pcm[idx + i] = clamp(
        pcm[idx + i] + Math.round(sound[i] * 32767 * s.volume),
        -32768,
        32767,
      );
  }
  return buf;
}
