import { test, expect, type Page } from "@playwright/test";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
const artifacts = resolve(process.env.ARTIFACTS || "test-results/downloads");
mkdirSync(artifacts, { recursive: true });
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const ready = async (p: Page) =>
  p.waitForFunction(
    () => document.querySelector<HTMLImageElement>(".notation")?.naturalWidth,
  );
async function importSelected(p: Page) {
  await btn(p, "読み込む").click();
  await expect(
    p.getByRole("dialog").or(p.locator(".toast")).first(),
  ).toBeVisible({ timeout: 30000 });
  const message = await p.locator(".toast").allInnerTexts();
  if (message.length) throw Error("楽譜の取込に失敗: " + message.join(" "));
  await expect(btn(p, "解析を開始")).toBeVisible({ timeout: 10000 });
}
async function stroke(p: Page) {
  const r = (await p.locator(".sheet").first().boundingBox())!;
  const x = r.x + r.width * 0.3,
    y = r.y + r.height * 0.4;
  await btn(p, "ペン").click();
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 72, y + 21, { steps: 16 });
  await p.mouse.up();
  await p.waitForTimeout(240);
}
async function black(p: Page) {
  return p.evaluate(() => {
    const c = document.querySelector("canvas")!;
    return c
      .getContext("2d")!
      .getImageData(0, 0, c.width, c.height)
      .data.some((v, i) => i % 4 === 3 && v > 0);
  });
}
async function download(p: Page, title: string, name: string) {
  await btn(p, "書き出し").click();
  const waiting = p.waitForEvent("download", { timeout: 20000 });
  await btn(p, title).click();
  const d = await waiting;
  await d.saveAs(resolve(artifacts, name));
}
test("画像2枚 → 実モデル → 拍子編集 → 譜めくり → 注釈 → 復元・書き出し", async ({
  page: p,
  context,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => {
    console.log(e);
    errors.push(e.message);
  });
  p.on("console", (m) => {
    if (m.type() === "error") console.log("console", m.text().slice(0, 130));
  });
  await p.goto("./");
  await ready(p);
  console.log("initial", await p.evaluate(() => performance.now()));
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await btn(p, "楽譜を追加").click();
  await p
    .locator('input[type=file][accept*="scoreflow"]')
    .setInputFiles([
      "../backend/tests/mixed.png",
      "../backend/tests/mixed.png",
    ]);
  await importSelected(p);
  await btn(p, "解析を開始").click();
  await expect(p.locator(".progress")).toBeVisible();
  await stroke(p);
  await expect.poll(() => black(p)).toBe(true);
  await expect(p.locator(".progress")).toHaveCount(0, { timeout: 140000 });
  console.log(
    "after analysis",
    await p.locator("footer").innerText(),
    await p.locator(".toast,dialog").allInnerTexts(),
  );
  await expect.poll(() => black(p)).toBe(true);
  await expect(p.locator(".measure")).toHaveCount(8);
  await expect(p.locator(".meter")).toHaveText("7/8");
  await expect(p.locator(".measure").nth(2)).toContainText("3/4");
  await expect(p.locator(".speed strong")).toHaveText("96");
  console.log(
    "generation",
    await p.evaluate(
      () => performance.getEntriesByName("tempo-generation").at(-1)?.duration,
    ),
  );
  await btn(p, "編集").click();
  for (const [label, value] of [
    ["BPM", "240"],
    ["分子", "5"],
    ["分母", "8"],
    ["グループ", "2+3"],
  ]) {
    const field = p.getByLabel(label, { exact: true });
    await field.fill(value);
    await field.blur();
  }
  await btn(p, "変更を保存").click();
  await expect(p.locator(".meter")).toHaveText("5/8");
  await expect(p.locator(".speed strong")).toHaveText("240");
  await p
    .locator(".measure")
    .nth(3)
    .click({ position: { x: 4, y: 18 } });
  await btn(p, "再生").click();
  await expect(p.locator(".chosen .caption")).toContainText("2", {
    timeout: 4800,
  });
  await btn(p, "一時停止").click();
  await expect(p.locator(".measure.current .mLabel")).toHaveText("5");
  await btn(p, "停止").click();
  await ready(p);
  await p.waitForTimeout(150);
  await p.reload();
  await ready(p);
  console.log("saved display", await p.evaluate(() => performance.now()));
  await expect.poll(() => black(p)).toBe(true);
  await expect(p.locator(".meter")).toHaveText("5/8");
  await expect(p.locator(".speed strong")).toHaveText("240");
  for (const [title, name] of [
    ["元のPDF", "original.pdf"],
    ["書き込み済みPDF", "ink.pdf"],
    ["MIDI テンポマップ", "track.mid"],
    ["WAV クリック音", "click.wav"],
    ["テンポトラック JSON", "track.json"],
    ["バックアップ（.scoreflow）", "backup.scoreflow"],
  ])
    await download(p, title, name);
  await btn(p, "楽譜を追加").click();
  await p
    .locator('input[type=file][accept*="scoreflow"]')
    .setInputFiles(resolve(artifacts, "backup.scoreflow"));
  await expect(p.locator(".toast")).toContainText("復元");
  await expect.poll(() => black(p)).toBe(true);
  await btn(p, "ライブラリ").click();
  await expect(p.locator("article")).toHaveCount(3);
  await btn(p, "閉じる").click();
  await context.setOffline(true);
  await p.reload();
  await ready(p);
  await expect.poll(() => black(p)).toBe(true);
  await btn(p, "AI解析").click();
  await p.getByRole("switch", { name: "結果を再利用" }).click();
  await btn(p, "解析を開始").click();
  await expect(p.locator("dialog .error")).toContainText("オフライン");
  await btn(p, "閉じる").click();
  await p
    .locator(".measure")
    .nth(3)
    .click({ position: { x: 4, y: 18 } });
  await btn(p, "再生").click();
  await expect(p.locator(".chosen .caption")).toContainText("2", {
    timeout: 4800,
  });
  await btn(p, "停止").click();
  await stroke(p);
  expect(errors).toEqual([]);
});
test("PDF読み込み・見開き・回転・Undo", async ({ page: p }) => {
  await p.goto("./");
  await ready(p);
  await btn(p, "楽譜を追加").click();
  await p
    .locator('input[type=file][accept*="scoreflow"]')
    .setInputFiles("public/canon.pdf");
  await importSelected(p);
  await btn(p, "あとで").click();
  await ready(p);
  await stroke(p);
  await btn(p, "1ページの操作").click();
  await btn(p, "右に90°回転").click();
  await expect(p.locator("dialog")).toHaveCount(0);
  await expect.poll(() => black(p)).toBe(true);
  await btn(p, "元に戻す").click();
  await btn(p, "表示形式").click();
  await p.locator("dialog select").selectOption("spread");
  await btn(p, "閉じる").click();
  await expect(p.locator(".sheet img")).toHaveCount(2);
  await btn(p, "次のページ").click();
  await expect(p.locator(".chosen .caption")).toContainText("3");
});
