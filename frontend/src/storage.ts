import { asset } from "./paths";
import Dexie, { type Table } from "dexie";
import {
  defaults,
  included,
  schema,
  uid,
  type Preferences,
  type Score,
} from "./model";
type Asset = { id: string; blob: Blob };
type RecordData = Asset | { id: string; bytes: ArrayBuffer; type: string };
class Store extends Dexie {
  scores!: Table<Score, string>;
  prefs!: Table<Preferences, string>;
  files!: Table<RecordData, string>;
  constructor() {
    super("scoreflow");
    this.version(1).stores({ scores: "id,updated", files: "id", prefs: "key" });
    this.version(2)
      .stores({ scores: "id,updated,recent" })
      .upgrade((tx) =>
        tx
          .table("scores")
          .toCollection()
          .modify((item) => {
            item.recent ??= item.updated;
          }),
      );
  }
}
export const db = new Store();
export async function boot() {
  let prefs = await db.prefs.get("app");
  const list = await db.scores.orderBy("recent").reverse().toArray();
  if (!prefs) {
    const score = included();
    prefs = { ...defaults, current: score.id };
    await db.transaction("rw", db.scores, db.prefs, async () => {
      await db.scores.put(score);
      await db.prefs.put(prefs!);
    });
    list.push(score);
  }
  return { prefs, list };
}
export const sources = (s: Score) =>
  new Set(
    s.pages.flatMap((p) => [p.source, ...(p.original ? [p.original] : [])]),
  );
export async function clean() {
  await db.transaction("rw", db.scores, db.files, async () => {
    const keys = new Set(
      (await db.scores.toArray()).flatMap((s) => [...sources(s)]),
    );
    await db.files
      .where("id")
      .noneOf([...keys])
      .delete();
  });
}
export async function file(id: string) {
  if (id === "canon") return (await fetch(asset("/canon.pdf"))).blob();
  const result = await db.files.get(id);
  if (!result) throw Error("元データが見つかりません。");
  return "blob" in result
    ? result.blob
    : new Blob([result.bytes], { type: result.type });
}

// Some WebKit data stores reject Blob values (notably nonpersistent profiles).
// Keep the original binary records readable. Convert *before* opening the
// retry transaction, otherwise Blob.arrayBuffer() can auto-commit IndexedDB.
let preferBytes = false;
export async function storeAssets(assets: Asset[], score?: Score) {
  const commit = (values: RecordData[]) =>
    db.transaction("rw", db.files, db.scores, async () => {
      await db.files.bulkPut(values);
      if (score) await db.scores.put(score);
    });
  if (!preferBytes) {
    try {
      await commit(assets);
      return;
    } catch (error) {
      if (
        error instanceof Error &&
        /QuotaExceeded|SecurityError|DatabaseClosed/.test(
          error.name + " " + error.message,
        )
      )
        throw error;
    }
  }
  const buffers: RecordData[] = [];
  for (const { id, blob } of assets)
    buffers.push({ id, type: blob.type, bytes: await blob.arrayBuffer() });
  await commit(buffers);
  preferBytes = true;
}
export const limit = 180 * 1024 * 1024;
// A length-prefixed manifest followed by the source files; no base64 copies of PDFs.
export async function backup(score: Score) {
  const blobs = await Promise.all(
    [...sources(score)].map(async (key) => ({ key, blob: await file(key) })),
  );
  const manifest = JSON.stringify({
    format: "scoreflow",
    version: 1,
    score,
    files: blobs.map(({ key, blob }) => ({
      key,
      size: blob.size,
      type: blob.type,
    })),
  });
  const bytes = new TextEncoder().encode(manifest);
  const header = new DataView(new ArrayBuffer(4));
  header.setUint32(0, bytes.length);
  return new Blob([header, bytes, ...blobs.map((x) => x.blob)], {
    type: "application/octet-stream",
  });
}
export async function restore(blob: Blob) {
  if (blob.size > limit * 3) throw Error("ファイル容量が大きすぎます。");
  let offset =
    new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0) + 4;
  if (offset > blob.size || offset > limit)
    throw Error("バックアップの形式が正しくありません。");
  const obj = JSON.parse(await blob.slice(4, offset).text());
  if (
    obj.version !== 1 ||
    obj.format !== "scoreflow" ||
    !Array.isArray(obj.files)
  )
    throw Error("未対応の形式です。");
  const s = schema.parse(obj.score),
    remap = new Map<string, string>();
  const files: { id: string; blob: Blob }[] = [];
  for (const f of obj.files) {
    if (
      !Number.isSafeInteger(f.size) ||
      f.size < 1 ||
      offset + f.size > blob.size ||
      !/^application\/pdf$|^image\/(jpeg|webp|png|gif|bmp|avif)$/.test(f.type)
    )
      throw Error("ファイルが破損しています。");
    const id = uid();
    files.push({ id, blob: blob.slice(offset, (offset += f.size), f.type) });
    remap.set(f.key, id);
  }
  if ([...sources(s)].some((k) => !remap.has(k)) || offset !== blob.size)
    throw Error("元ファイルが不足しています。");
  s.id = uid();
  s.recent = Date.now();
  for (const p of s.pages) {
    p.source = remap.get(p.source)!;
    if (p.original) p.original = remap.get(p.original)!;
    delete p.edition;
  }
  await storeAssets(files, s);
  return s;
}
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
