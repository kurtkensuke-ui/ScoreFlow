import { renderPage } from "./document";
import {
  parseRecognition,
  type ScorePage,
  type TimeSignatureEvent,
} from "./model";
const url = "/api/analysis/jobs";
async function json(path: string, opts: RequestInit) {
  const r = await fetch(path, opts);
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
    for (;;) {
      const job: AnalysisJob = await json(path, { signal });
      progress(job);
      if (job.status === "done")
        return parseRecognition(await json(path + "/result", { signal }));
      if (job.status === "error") throw Error(job.error);
      await new Promise((resolve) => setTimeout(resolve, 440));
    }
  } finally {
    fetch(path, { method: "DELETE", keepalive: true }).catch(() => {});
  }
}
