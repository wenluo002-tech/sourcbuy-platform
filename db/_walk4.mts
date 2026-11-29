import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const bad404: string[] = [];
page.on("response", (r) => { if (r.status() === 404) bad404.push(r.url().slice(0, 110)); });
await page.goto("http://localhost:3200/radar", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(3000);
for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(700); }
const r = await page.evaluate(`Array.from(document.images).filter(i=>i.complete&&i.naturalWidth===0&&i.src&&!i.src.startsWith("data:")).map(i=>i.src)`);
console.log("broken:", JSON.stringify(r, null, 1));
console.log("404s:", JSON.stringify([...new Set(bad404)], null, 1));
await browser.close();
process.exit(0);
