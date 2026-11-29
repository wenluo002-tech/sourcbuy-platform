import { chromium } from "playwright-core";
const BASE = "http://localhost:3200";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
// product 页：等价格符号出现（内容就绪标志）
let t0 = Date.now();
await page.goto(BASE + "/products/840699102922", { waitUntil: "domcontentloaded" });
const ok = await page.waitForSelector("text=¥", { timeout: 60000 }).then(() => true).catch(() => false);
console.log("product content:", ok ? `OK ${Date.now() - t0}ms` : "TIMEOUT-60s");
await page.screenshot({ path: "/tmp/walk2-product.png" });
t0 = Date.now();
await page.goto(BASE + "/factories/208", { waitUntil: "domcontentloaded" });
const ok2 = await page.waitForSelector("h1", { timeout: 60000 }).then(() => true).catch(() => false);
await page.waitForTimeout(2000);
console.log("factory content:", ok2 ? `OK ${Date.now() - t0}ms` : "TIMEOUT-60s");
await page.screenshot({ path: "/tmp/walk2-factory.png" });
// radar 页 broken 图细查
await page.goto(BASE + "/radar", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3000);
for (let i = 0; i < 3; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(500); }
const imgs = await page.evaluate(`Array.from(document.images).filter(i=>i.src&&!i.src.startsWith("data:")).map(i=>({ok:i.complete&&i.naturalWidth>0, src:i.src.slice(0,100)}))`);
const bad = (imgs as any[]).filter((i) => !i.ok);
console.log("radar images total:", (imgs as any[]).length, "broken:", bad.length);
bad.forEach((b) => console.log("  BAD:", b.src));
await browser.close();
process.exit(0);
