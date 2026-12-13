import "fake-indexeddb/auto";
import { describe, it, expect, vi } from "vitest";
import { parseMidi } from "midi-file";
import {
  compile,
  midi,
  wav,
  expand,
  locate,
  beatTime,
  grouping,
} from "../src/tempo";
import {
  bar,
  included,
  convertAnalysis,
  parseRecognition,
  uid,
  type Point,
} from "../src/model";
import { reshape, bounds, inside, near } from "../src/ink";
import { db, backup, restore, storeAssets, file } from "../src/storage";
const s = included();
const b = bar("page", undefined, 120);
describe("音楽時間軸", () => {
  it("四分と八分と付点四分", () => {
    expect(beatTime(120, 1, 4)).toBe(0.5);
    expect(beatTime(120, 0.5, 8)).toBe(0.5);
    expect(beatTime(120, 1.5, 8)).toBeCloseTo(1 / 6);
  });
  it.each([2, 3, 4, 5, 6, 7, 9, 11, 13, 17])("%i/8", (n) => {
    expect(compile([{ ...b, n, d: 8 }]).duration).toBe(n / 4);
  });
  it("テンポ変更・演奏位置からページへ", () => {
    const t = compile([b, { ...b, page: "next", bpm: 60 }]);
    expect(t.duration).toBe(6);
    expect(t.visits[t.beats[locate(t, 2)].visit].bar.page).toBe("next");
  });
  it("段階的な加速と弱起", () => {
    const t = compile([
      { ...b, pickup: 1.5 },
      { ...b, to: 180 },
    ]);
    expect(t.visits[0].end).toBe(0.75);
    expect(t.beats.slice(2).map((a) => a.bpm)).toEqual([120, 140, 160, 180]);
  });
  it("7/8 グループ", () => {
    expect(grouping({ ...b, group: "2+2+3", n: 7 })).toEqual([0, 2, 4]);
  });
  it("反復と1番・2番", () => {
    expect(
      expand([
        b,
        { ...b, sign: "start" },
        b,
        { ...b, ending: 1, sign: "end" },
        { ...b, ending: 2 },
        b,
      ]),
    ).toEqual([0, 1, 2, 3, 1, 2, 4, 5]);
  });
  it("D.S. al Fine", () => {
    expect(
      expand([
        b,
        { ...b, sign: "segno" },
        { ...b, sign: "fine" },
        { ...b, sign: "ds" },
      ]),
    ).toEqual([0, 1, 2, 3, 1, 2]);
  });
  it("D.C. al Coda", () => {
    expect(
      expand([
        b,
        { ...b, sign: "toCoda" },
        { ...b, sign: "dc" },
        { ...b, sign: "coda" },
      ]),
    ).toEqual([0, 1, 2, 0, 1, 3]);
  });
  it("拍子・テンポ・記号の変換", () => {
    const a = parseRecognition({
      page: 1,
      sha: "test",
      boxes: [
        [0, 0, 0.4, 0.4],
        [0.4, 0, 0.3, 0.4],
      ],
      meters: { 0: [7, 8], 1: [5, 4] },
      staffs: [],
      beats: [3.5, 5],
      pickup: false,
      first: null,
      tempos: [
        { measureIndex: 0, positionInMeasure: 0, bpm: 60, beatUnit: 0.5 },
      ],
      directions: [{ kind: 5, measureBoundary: 2 }],
      expressions: [],
      notes: [],
      rests: [],
      events: [],
      warnings: [],
      seconds: 1,
    });
    const xs = convertAnalysis("page", a, b);
    expect(xs[0].bpm).toBe(120);
    expect(xs[1].d).toBe(4);
    expect(compile(xs).visits).toHaveLength(4);
  });
});
describe("ファイル出力と保存", () => {
  const t = compile([b, { ...b, n: 7, d: 8, bpm: 90 }]);
  it("MIDIを別実装で読み取る", () => {
    const doc = parseMidi(midi(t));
    const tr = doc.tracks[0];
    expect(
      tr
        .filter((e) => e.type === "timeSignature")
        .map((e) => [e.numerator, e.denominator]),
    ).toEqual([
      [4, 4],
      [7, 8],
    ]);
    expect(
      tr.filter((e) => e.type === "setTempo").map((e) => e.microsecondsPerBeat),
    ).toEqual([500000, 666667]);
    expect(tr.filter((e) => e.type === "noteOn")).toHaveLength(11);
  });
  it("WAVのPCM長と発音位置", () => {
    const buf = wav(t, s.settings);
    expect(new TextDecoder().decode(buf.slice(0, 4))).toBe("RIFF");
    const data = new Int16Array(buf, 44);
    expect(Math.abs(data.length / 22050 - t.duration)).toBeLessThan(1 / 22050);
    for (const e of t.beats)
      expect(Math.abs(data[Math.round(e.at * 22050) + 1])).toBeGreaterThan(20);
  });
  it("回転・トリミングと筆跡", () => {
    const doc = included(),
      page = doc.pages[0],
      pt: Point = [0.3, 0.2, 0.6];
    page.ink = [
      {
        id: uid(),
        layer: doc.layers[0].id,
        color: "#223344",
        tool: "pen",
        pts: [pt],
        width: 3,
        opacity: 1,
      },
    ];
    reshape(doc, page.id);
    expect(page.ink[0].pts[0]).toEqual([0.8, 0.3, 0.6]);
    reshape(doc, page.id, [0.4, 0.1, 0.6, 0.8]);
    expect(page.ink[0].pts[0][1]).toBeCloseTo(0.25);
    expect(
      inside(
        [0.5, 0.5, 1],
        [
          [0, 0, 1],
          [1, 0, 1],
          [1, 1, 1],
          [0, 1, 1],
        ],
      ),
    ).toBe(true);
    expect(near(page.ink[0].pts[0], page.ink[0])).toBe(true);
    expect(
      bounds([
        [0, 0, 1],
        [0.5, 0.5, 1],
      ]),
    ).toEqual([0, 0, 0.5, 0.5]);
  });
  it("IndexedDBへバックアップから復元", async () => {
    const doc = included(),
      id = uid();
    await db.files.put({
      id,
      blob: new Blob(["%PDF-1.7"], { type: "application/pdf" }),
    });
    for (const p of doc.pages) p.source = id;
    const data = await backup(doc);
    const copy = await restore(data);
    expect((await db.scores.get(copy.id))?.tracks).toEqual(doc.tracks);
    expect(copy.pages[0].source).not.toBe(id);
    await expect(restore(data.slice(0, data.size - 1))).rejects.toThrow();
  });
});

it("IndexedDBがBlob保存を拒否したときも元ファイルとノートを復元できる", async () => {
  const id = uid(),
    score = included(),
    data = new Blob(["%PDF-1.7"], { type: "application/pdf" });
  score.pages.forEach((p) => (p.source = id));
  const put = vi
    .spyOn(db.files, "bulkPut")
    .mockRejectedValueOnce(
      new DOMException("Cannot store Blob", "DataCloneError"),
    );
  try {
    await storeAssets([{ id, blob: data }], score);
    const stored = await file(id);
    expect(stored.type).toBe(data.type);
    expect(await stored.text()).toBe(await data.text());
    const doc = await restore(await backup(score));
    expect((await db.scores.get(doc.id))?.tracks).toEqual(score.tracks);
    expect(await (await file(doc.pages[0].source)).text()).toBe(
      await data.text(),
    );
  } finally {
    put.mockRestore();
  }
});
