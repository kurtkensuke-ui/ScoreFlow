import { test, expect } from "@playwright/test";

test("キャッシュ・ペン・AudioContext時刻を計測", async ({ page: p }) => {
  await p.addInitScript(() => {
    const w = window as any;
    w.sounds = [];
    w.ink = [];
    w.releases = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when = 0) {
      w.sounds.push([when, this.context.currentTime]);
      return start.call(this, when);
    };
    let origin = 0;
    document.addEventListener(
      "pointermove",
      (e) => {
        if (e.buttons === 1) origin = e.timeStamp;
      },
      true,
    );
    const stroke = CanvasRenderingContext2D.prototype.stroke;
    CanvasRenderingContext2D.prototype.stroke = function (...args: any[]) {
      if (origin && this.canvas.closest(".sheet")) {
        w.ink.push(performance.now() - origin);
        origin = 0;
      }
      Reflect.apply(stroke, this, args);
    };
  });
  const wait = () =>
    p.waitForFunction(
      () =>
        document.querySelector<HTMLImageElement>(".sheet img")?.naturalWidth,
    );
  await p.goto("./");
  await wait();
  const load = await p.evaluate(() => performance.now());
  await p.getByTitle("次のページ").click();
  await wait();
  await p.getByTitle("前のページ").click();
  await wait();
  const switches: number[] = [];
  for (let i = 0; i < 8; i++)
    switches.push(
      await p.evaluate(
        async (side) => {
          const el = document.querySelector<HTMLButtonElement>(
            ".turn." + side,
          )!;
          const old = document.querySelector(".sheet");
          const t = performance.now();
          el.click();
          while (
            old === document.querySelector(".sheet") ||
            !document.querySelector(".sheet img")
          ) {
            if (performance.now() - t > 3000) throw Error("page did not open");
            await new Promise<void>((r) => requestAnimationFrame(() => r()));
          }
          await document
            .querySelector<HTMLImageElement>(".sheet img")!
            .decode();
          return performance.now() - t;
        },
        i % 2 ? "left" : "right",
      ),
    );
  await p.getByTitle("ペン", { exact: true }).click();
  const r = (await p.locator(".sheet").boundingBox())!;
  await p.mouse.move(r.x + 100, r.y + 170);
  await p.mouse.down();
  await p.mouse.move(r.x + 300, r.y + 200, { steps: 30 });
  await p.mouse.up();
  await p.getByTitle("再生", { exact: true }).click();
  await p.waitForFunction(() => (window as any).sounds.length >= 6);
  await p.getByTitle("一時停止").click();
  const metrics = await p.evaluate(() => {
    const w = window as any,
      arr = w.ink.sort((a: number, b: number) => a - b);
    return {
      inkN: arr.length,
      inkMedian: arr[Math.floor(0.5 * arr.length)],
      inkP95: arr[Math.floor(0.95 * arr.length)],
      audioMinimumLookahead: Math.min(
        ...w.sounds.map(([a, b]: number[]) => 1000 * (a - b)),
      ),
      audioMaxTimeError: Math.max(
        ...w.sounds.map(([a]: number[], i: number) =>
          Math.abs((a - w.sounds[0][0] - 0.75 * i) * 1000),
        ),
      ),
    };
  });
  console.log({ load, switches, ...metrics });
  expect(metrics.inkN).toBeGreaterThan(5);
  expect(metrics.audioMaxTimeError).toBeLessThan(5);
});
for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [844, 390],
  [360, 740],
]) {
  test(width + "x" + height, async ({ page: p }) => {
    await p.setViewportSize({ width, height });
    await p.goto("./");
    await p.waitForSelector(".notation");
    const sizes = await p.evaluate(() =>
      Array.from(
        document.querySelectorAll(".workspace,.top,.toolbar,.player,.viewport"),
      ).map((e) => e.scrollWidth - e.clientWidth),
    );
    console.log(width, sizes);
    expect(Math.max(...sizes)).toBeLessThan(3);
    await p.getByTitle("設定", { exact: true }).click();
    await p.getByLabel("外観").selectOption("dark");
    await p.getByTitle("閉じる").click();
    await expect(p.locator("html")).toHaveAttribute("data-dark", "true");
    await p.getByTitle("練習モード", { exact: true }).click();
    await expect(p.locator(".workspace")).toHaveClass(/focus/);
  });
}
