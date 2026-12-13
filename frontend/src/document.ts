import { asset } from "./paths";
import { uid, type ScorePage, type Score } from "./model";
import { storeAssets, file, limit } from "./storage";
import { composite } from "./ink";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy } from "pdfjs-dist";
const documents = new Map<string, Promise<PDFDocumentProxy>>();
async function pdf(id: string, blob?: Blob) {
  if (!documents.has(id)) {
    const doc = (async () => {
      const lib = await import("pdfjs-dist");
      lib.GlobalWorkerOptions.workerSrc = workerUrl;
      return lib.getDocument({
        data: await (blob ?? (await file(id))).arrayBuffer(),
        isEvalSupported: false,
        cMapUrl: asset("/cmaps/"),
        cMapPacked: true,
        standardFontDataUrl: asset("/standard_fonts/"),
        wasmUrl: asset("/wasm/"),
      }).promise;
    })();
    documents.set(id, doc);
    doc.catch(() => documents.delete(id));
    if (documents.size > 5) {
      const key = documents.keys().next().value!;
      documents
        .get(key)
        ?.then((d) => d.cleanup())
        .catch(() => {});
      documents.delete(key);
    }
  }
  return documents.get(id)!;
}
export function canvas(width: number, height: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}
export function toBlob(
  c: HTMLCanvasElement,
  type = "image/png",
  quality = 0.93,
) {
  return new Promise<Blob>((ok, bad) =>
    c.toBlob(
      (b) => (b ? ok(b) : bad(Error("画像変換に失敗しました。"))),
      type,
      quality,
    ),
  );
}
async function raster(page: ScorePage, requested: number, raw?: Blob) {
  const width = Math.min(
    requested,
    Math.sqrt(9e6 / page.ratio),
    7500 / page.ratio,
  );
  const c = canvas(width, width * page.ratio),
    ctx = c.getContext("2d")!;
  const [x, y, w, h] = page.crop;
  const W = c.width / w,
    H = c.height / h;
  const turn = page.rotation;
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  if (page.edition && requested <= 1600 && w === 1 && h === 1 && turn === 0) {
    const img = new Image();
    img.src = asset("/p" + page.edition + ".png");
    await img.decode();
    ctx.drawImage(img, 0, 0, c.width, c.height);
  } else if (page.original) {
    const img = await createImageBitmap(raw ?? (await file(page.original)));
    ctx.translate(-x * W, -y * H);
    ctx.translate([0, W, W, 0][turn], [0, 0, H, H][turn]);
    ctx.rotate((turn * Math.PI) / 2);
    ctx.drawImage(img, 0, 0, turn % 2 ? H : W, turn % 2 ? W : H);
    img.close();
  } else {
    const pdfPage = await (await pdf(page.source, raw)).getPage(page.index);
    const rotation = pdfPage.rotate + turn * 90;
    const scale = W / pdfPage.getViewport({ scale: 1, rotation }).width;
    await pdfPage.render({
      canvas: c,
      viewport: pdfPage.getViewport({
        scale,
        rotation,
        offsetX: -x * W,
        offsetY: -y * H,
      }),
    }).promise;
    pdfPage.cleanup();
  }
  return c;
}
const rendered = new Map<string, Promise<Blob>>();
export function renderPage(page: ScorePage, width = 1500) {
  const key = [
    page.source,
    page.index,
    page.rotation,
    ...page.crop,
    width,
  ].join(":");
  if (!rendered.has(key)) {
    const promise = raster(page, width).then((c) => toBlob(c));
    rendered.set(key, promise);
    promise.catch(() => rendered.delete(key));
    if (rendered.size > 6) rendered.delete(rendered.keys().next().value!);
  }
  return rendered.get(key)!;
}
export async function thumbnail(p: ScorePage, raw?: Blob) {
  return (await raster(p, 246, raw)).toDataURL("image/jpeg", 0.81);
}
export async function readPages(files: File[], progress: (s: string) => void) {
  if (!files.length || files.reduce((a, f) => a + f.size, 0) > limit)
    throw Error("まとめて読み込める容量は180 MBまでです。");
  const pages: ScorePage[] = [],
    assets: { id: string; blob: Blob }[] = [];
  for (const raw of files) {
    const source = uid();
    const make = (index: number, ratio: number): ScorePage => ({
      id: uid(),
      source,
      index,
      ratio,
      rotation: 0,
      crop: [0, 0, 1, 1],
      thumb: "",
      ink: [],
    });
    if ((await raw.slice(0, 5).text()) === "%PDF-") {
      const doc = await pdf(source, raw);
      if (pages.length + doc.numPages > 800)
        throw Error("一度に800ページまで読み込めます。");
      for (let index = 1; index <= doc.numPages; index++) {
        progress(index + " / " + doc.numPages + " ページ");
        const v = (await doc.getPage(index)).getViewport({ scale: 1 });
        if (v.height / v.width > 20 || v.width / v.height > 20)
          throw Error("ページの縦横比が範囲外です。");
        const p = make(index, v.height / v.width);
        p.thumb = await thumbnail(p, raw);
        pages.push(p);
      }
      assets.push({
        id: source,
        blob: raw.slice(0, raw.size, "application/pdf"),
      });
    } else {
      if (!/^image\/(jpeg|png|webp|avif|gif|bmp)$/.test(raw.type))
        throw Error("PDF または画像を選んでください。");
      progress(raw.name);
      const bitmap = await createImageBitmap(raw);
      if (
        bitmap.width * bitmap.height > 55e6 ||
        bitmap.height > bitmap.width * 20 ||
        bitmap.width > bitmap.height * 20
      ) {
        bitmap.close();
        throw Error("画像サイズが大きすぎます。");
      }
      const p = make(1, bitmap.height / bitmap.width);
      bitmap.close();
      p.original = uid();
      p.thumb = await thumbnail(p, raw);
      pages.push(p);
      assets.push({ id: p.original, blob: raw });
    }
  }
  const images = pages.filter((p) => p.original);
  if (images.length) {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.create(),
      key = uid();
    for (const p of images) {
      const image = await raster(
        p,
        2200,
        assets.find((a) => a.id === p.original)!.blob,
      );
      const data = await doc.embedJpg(image.toDataURL("image/jpeg", 0.96));
      const width = 595,
        height = p.ratio * 595;
      doc
        .addPage([width, height])
        .drawImage(data, { x: 0, y: 0, width, height });
      p.source = key;
      p.index = doc.getPageCount();
    }
    assets.push({
      id: key,
      blob: new Blob([new Uint8Array(await doc.save())], {
        type: "application/pdf",
      }),
    });
  }
  await storeAssets(assets);
  return pages;
}
export async function exportPDF(
  s: Score,
  ink: boolean,
  progress: (v: string) => void,
) {
  if (!ink && new Set(s.pages.map((p) => p.source)).size === 1)
    return file(s.pages[0].source);
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const inputs = new Map<
    string,
    Awaited<ReturnType<typeof PDFDocument.load>>
  >();
  for (const [i, p] of s.pages.entries()) {
    progress(i + 1 + " / " + s.pages.length + " ページ");
    if (!inputs.has(p.source))
      inputs.set(
        p.source,
        await PDFDocument.load(await (await file(p.source)).arrayBuffer()),
      );
    const src = inputs.get(p.source)!;
    const original = src.getPage(p.index - 1);
    const intact =
      !p.rotation &&
      p.crop[2] === 1 &&
      p.crop[3] === 1 &&
      !original.getRotation().angle &&
      !original.getCropBox().x &&
      !original.getCropBox().y;
    const out = intact
      ? doc.addPage((await doc.copyPages(src, [p.index - 1]))[0])
      : doc.addPage([595, 595 * p.ratio]);
    const { width, height } = out.getSize();
    if (!intact)
      out.drawImage(
        await doc.embedPng(await (await renderPage(p, 2100)).arrayBuffer()),
        { width, height, x: 0, y: 0 },
      );
    if (ink && p.ink.length) {
      const w = Math.min(2400, 6500 / p.ratio);
      const overlay = canvas(w, w * p.ratio);
      composite(overlay, p, s);
      out.drawImage(
        await doc.embedPng(await (await toBlob(overlay)).arrayBuffer()),
        { x: 0, y: 0, width, height },
      );
    }
  }
  return new Blob([new Uint8Array(await doc.save())], {
    type: "application/pdf",
  });
}
