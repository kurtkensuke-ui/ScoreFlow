import { test, expect } from "@playwright/test";

test("インストール案内、OS切替、オフライン起動、再接続", async ({
  page,
  context,
}) => {
  await page.goto("./");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const open = page.getByRole("button", {
    name: "アプリをインストール",
    exact: true,
  });
  await open.click();
  const dlg = page.getByRole("dialog");
  await expect(dlg.getByText("オフラインで練習できます")).toBeVisible();
  for (const [os, keyword] of [
    ["iPhone", "Safari"],
    ["iPad", "共有"],
    ["Android", "Chrome"],
    ["macOS", "Dock"],
    ["Windows", "Edge"],
  ]) {
    await dlg.getByRole("button", { name: os, exact: true }).click();
    await expect(dlg.locator("ol")).toContainText(keyword);
  }
  const manifest = await page.evaluate(
    async () => await (await fetch("./manifest.webmanifest")).json(),
  );
  expect(manifest.display).toBe("standalone");
  const base = new URL("./", page.url()).href;
  expect(new URL(manifest.start_url, base).href).toBe(base);
  expect(new URL(manifest.scope, base).href).toBe(base);
  expect(
    await page.evaluate(
      async () => (await navigator.serviceWorker.ready).scope,
    ),
  ).toBe(base);
  for (const icon of manifest.icons) {
    const dimensions = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return img.naturalWidth + "x" + img.naturalHeight;
    }, icon.src);
    expect(dimensions).toBe(icon.sizes);
  }
  expect(
    await page.evaluate(async () => {
      const cache = await caches.open(
        (await caches.keys()).find((x) => x.startsWith("sf-"))!,
      );
      const base = new URL("./", location.href).href;
      return (await cache.keys()).filter(
        (r) =>
          !r.url.startsWith(base) ||
          /^(api|online)\//.test(r.url.slice(base.length)),
      ).length;
    }),
  ).toBe(0);
  await context.setOffline(true);
  await page.goto("./?open=pwa");
  await expect(page.locator(".connection")).toBeVisible();
  await expect(page.locator(".notation").first()).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator(".connection")).toHaveCount(0);
});

test("iPadOS判定と設定からの導線", async ({ browser, baseURL }) => {
  const p = await browser.newPage({
    baseURL,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
  });
  await p.goto("./");
  await p.getByRole("button", { name: "設定", exact: true }).click();
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "アプリをインストール" })
    .click();
  await expect(p.locator(".devices button[aria-pressed=true]")).toHaveText(
    "iPad",
  );
  expect(
    await p
      .locator(".installSteps")
      .evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBe(true);
  await p.close();
});

test("Chromeのインストール要求は利用者が押した時だけ発火", async ({ page }) => {
  await page.goto("./");
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        document.body.dataset.prompted = "yes";
      },
      userChoice: Promise.resolve({ outcome: "accepted" }),
    });
    window.dispatchEvent(event);
  });
  await page
    .getByRole("button", { name: "アプリをインストール", exact: true })
    .click();
  expect(await page.locator("body").getAttribute("data-prompted")).toBeNull();
  await page.getByText("この端末にインストール").click();
  await expect(page.locator("body")).toHaveAttribute("data-prompted", "yes");
  await expect(
    page.getByText("インストール済み", { exact: true }),
  ).toBeVisible();
});
