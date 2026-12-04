/* V138 探针：发保温杯找工厂消息，每 10s dump 一次页面状态 */
import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
page.on("console", (m) => { if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 200)); });
page.on("requestfailed", (r) => console.log("[reqfail]", r.url().slice(0, 120), r.failure()?.errorText));
await page.goto("http://127.0.0.1:3000/buyer", { waitUntil: "networkidle" });
await page.fill("textarea", "找做保温杯的工厂，预算到手价 $4 以内，1000个");
await page.press("textarea", "Enter");
for (let i = 0; i < 24; i++) {
  await page.waitForTimeout(10_000);
  const st = {
    t: (i + 1) * 10,
    big: await page.locator('[data-testid="sourcing-process"]').count(),
    lite: await page.locator("text=正在看").count(),
    confirm: await page.locator('[data-testid="confirm-card"]').count(),
    tabs: await page.locator('[data-testid="result-tabs"]').count(),
    done: await page.locator('[data-testid="process-done"]').count(),
    turns: await page.locator(".space-y-6 > div").count(),
  };
  console.log(JSON.stringify(st));
  if (st.tabs > 0 || st.confirm > 0) break;
}
await page.screenshot({ path: "/tmp/v138-probe.png" });
await browser.close();
