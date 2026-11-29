import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto("http://localhost:3200/radar", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3000);
for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(600); }
const r = await page.evaluate(`(() => { const imgs = Array.from(document.images).filter(i=>i.src&&!i.src.startsWith("data:")); return { total: imgs.length, broken: imgs.filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src.slice(-50)), pending: imgs.filter(i=>!i.complete).length }; })()`);
console.log(JSON.stringify(r, null, 1));
await browser.close();
process.exit(0);
