import { renderPage } from "./document";
import {
  parseRecognition,
  type ScorePage,
  type TimeSignatureEvent,
} from "./model";
const api = import.meta.env.VITE_API_ORIGIN?.trim().replace(/\/$/, "") || "";
export const webAI = !api && import.meta.env.VITE_AI_MODE === "browser";
export const apiHost = api ? new URL(api).host : location.host;
const url = api + "/api/analysis/jobs";
async function onDevice(
  page: ScorePage,
  index: number,
  signal: AbortSignal,
  progress: (job: AnalysisJob) => void,
) {
  const image = await createImageBitmap(await renderPage(page, 1152));
  const { width, height } = image;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  image.close();
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const gray = new Uint8Array(width * height);
  for (let p = 0; p < gray.length; p++)
    gray[p] =
      (pixels[p * 4] * 77 + pixels[p * 4 + 1] * 150 + pixels[p * 4 + 2] * 29) >>
      8;
  c.width = 0;
  signal.throwIfAborted();
  const worker = new Worker(new URL("./webReader.worker.ts", import.meta.url));
  let cancel: () => void = () => {};
  try {
    const data = await new Promise<unknown>((resolve, reject) => {
      cancel = () => reject(new DOMException("中止", "AbortError"));
      signal.addEventListener("abort", cancel);
      worker.onmessage = ({ data }) => {
        if (data.error) reject(Error(data.error));
        else if (data.result) resolve(data.result);
        else progress(data);
      };
      worker.onerror = () =>
        reject(
          Error("解析処理を開始できません。最新のブラウザでお試しください。"),
        );
      worker.postMessage({ gray, width, height, page: index }, [gray.buffer]);
    });
    return parseRecognition(data);
  } finally {
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
async function json(path: string, opts: RequestInit) {
  const r = await fetch(path, {
    ...opts,
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
  }).catch((e) => {
    if (opts.signal?.aborted) throw e;
    throw Error("解析サーバーに接続できません。通信状況を確認してください。");
  });
  if (!r.ok)
    throw Error(
      (await r.json().catch(() => null))?.detail ||
        "AI 解析サーバーに接続できません。",
    );
  return r.json();
}
export interface AnalysisJob {
  stage: string;
  progress: number;
  status: string;
  error?: string;
}
export async function analyze(
  page: ScorePage,
  index: number,
  meter: TimeSignatureEvent,
  signal: AbortSignal,
  progress: (job: AnalysisJob) => void,
) {
  if (!navigator.onLine)
    throw Error("AI 解析にはインターネット接続が必要です。");
  if (webAI) return onDevice(page, index, signal, progress);
  const body = await renderPage(page, 1760);
  const { id } = await json(
    url +
      "?page=" +
      index +
      "&n=" +
      Math.min(32, meter.n) +
      "&d=" +
      ([1, 2, 4, 8, 16, 32].includes(meter.d) ? meter.d : 4),
    { method: "POST", body, signal },
  );
  const path = url + "/" + id;
  try {
    const deadline = Date.now() + 12 * 60 * 1000;
    for (;;) {
      if (Date.now() > deadline) throw Error("解析の待機時間を超えました。");
      const job: AnalysisJob = await json(path, { signal });
      progress(job);
      if (job.status === "done")
        return parseRecognition(await json(path + "/result", { signal }));
      if (job.status === "error") throw Error(job.error);
      await new Promise((resolve) => setTimeout(resolve, 440));
    }
  } finally {
    fetch(path, {
      method: "DELETE",
      keepalive: true,
      credentials: "omit",
      redirect: "error",
    }).catch(() => {});
  }
}
