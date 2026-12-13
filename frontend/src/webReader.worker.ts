import { asset } from "./paths";
// Same segmentation model as the Docker API. The JS decoder is optimized for printed practice scores.
import { loadLiteRt, loadAndCompile, Tensor } from "@litertjs/core";
import { decode } from "./webScore";
const sha = "92ab7c34c27cb704d95f0cde247b3611d1563fdf1c114b9f9817abb18a7b6a93";
const edge = 320;
function offsets(size: number) {
  const result = [];
  for (let i = 0; i < size - edge; i += 192) result.push(i);
  return [...result, Math.max(0, size - edge)];
}
function progress(progress: number, stage: string) {
  self.postMessage({ progress, stage });
}
self.onmessage = async ({
  data: { gray, width, height, page },
}: MessageEvent<{
  gray: Uint8Array;
  width: number;
  height: number;
  page: number;
}>) => {
  try {
    const start = performance.now();
    progress(4, "解析モデルを取得中");
    const base = self.location.origin + asset("/online/");
    const res = await fetch(base + "music_sheets_v4_float16.tflite", {
      cache: "no-store",
      redirect: "error",
      credentials: "omit",
    });
    if (!res.ok) throw Error("モデルの取得に失敗しました。");
    const data = await res.arrayBuffer();
    const hash = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("");
    if (hash !== sha)
      throw Error(
        "モデルの検証に失敗しました。アプリを再読み込みしてください。",
      );
    Object.assign(self, {
      Module: { locateFile: (name: string) => base + name },
    });
    await loadLiteRt(base + "litert_wasm_compat_internal.js");
    const model = await loadAndCompile(new Uint8Array(data), {
      accelerator: "wasm",
    });
    const labels = new Uint8Array(width * height),
      margin = new Uint8Array(width * height);
    const cols = offsets(width),
      rows = offsets(height);
    const input = new Float32Array(3 * edge * edge);
    let num = 0;
    for (const y of rows)
      for (const x of cols) {
        const w = Math.min(width, edge),
          h = Math.min(height, edge);
        progress(
          10 + Math.floor((82 * num++) / (rows.length * cols.length)),
          "五線・小節線・音符を認識中",
        );
        input.fill(255);
        let dark = 0;
        for (let j = 0; j < h; j++) {
          const s = (y + j) * width + x;
          for (let i = 0; i < w; i++) {
            const value = gray[s + i];
            input[j * edge + i] = value;
            if (value < 200) dark++;
          }
        }
        if (dark < 8) continue;
        input.copyWithin(edge * edge, 0, edge * edge);
        input.copyWithin(2 * edge * edge, 0, edge * edge);
        const tensor = new Tensor(input, [1, 3, edge, edge]);
        const outputs = await model.run(tensor);
        const map = outputs[0].toTypedArray();
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const p = (y + j) * width + x + i;
            const score = Math.min(j + 1, i + 1, edge - i, edge - j);
            if (score > margin[p]) {
              margin[p] = score;
              labels[p] = Number(map[j * edge + i]);
            }
          }
        outputs.forEach((t) => t.delete());
        tensor.delete();
      }
    model.delete();
    progress(95, "拍子とテンポを確認中");
    const score = decode(gray, labels, width, height);
    self.postMessage({
      result: {
        ...score,
        page,
        sha,
        seconds: Math.round((performance.now() - start) / 10) / 100,
      },
    });
  } catch (e) {
    console.error(e);
    self.postMessage({
      error:
        e instanceof Error && /[ぁ-龯]/.test(e.message)
          ? e.message
          : "端末で解析を実行できませんでした。通信と空きメモリを確認し、最新のブラウザでお試しください。",
    });
  }
};
