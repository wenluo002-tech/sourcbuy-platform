// 发网址前体检：以陌生人视角走主页面，截图+收集控制台错误
import { chromium } from "playwright-core";
const BASE = "http://localhost:3200";
const pages = [
  ["home", "/"], ["radar", "/radar"], ["factories", "/factories"],
  ["product", "/products/840699102922"], ["factory", "/factories/208"],
  ["verify", "/verify"], ["buyer", "/buyer"], ["calculator", "/calculator"],
  ["login", "/login"],
];
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });
for (const vp of [{ width: 1280, height: 900, tag: "pc" }, { width: 390, height: 844, tag: "m" }]) {
  const page = await browser.newPage({ viewport: vp });
  const errs: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 120)); });
  page.on("pageerror", (e) => errs.push("PAGEERROR " + String(e).slice(0, 120)));
  for (const [name, path] of pages) {
    const t0 = Date.now();
    const resp = await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((e) => null);
    if (!resp) { console.log(`[${vp.tag}] ${name} LOAD-FAIL`); continue; }
    await page.waitForTimeout(2500);
    // 慢速滚屏触发 reveal
    for (let y = 0; y < 3; y++) { await page.mouse.wheel(0, 700); await page.waitForTimeout(400); }
    await page.evaluate("window.scrollTo(0,0)");
    await page.waitForTimeout(500);
    await page.screenshot({ path: `/tmp/walk-${vp.tag}-${name}.png`, fullPage: false });
    const broken = await page.evaluate(`Array.from(document.images).filter(i=>i.complete&&i.naturalWidth===0&&i.src&&!i.src.startsWith("data:")).length`);
    const bodyLen = await page.evaluate(`document.body.innerText.length`);
    console.log(`[${vp.tag}] ${name} http=${resp.status()} ${Date.now() - t0}ms body=${bodyLen} brokenImg=${broken}`);
  }
  if (errs.length) console.log(`[${vp.tag}] console errors:`, [...new Set(errs)].slice(0, 5));
  await page.close();
}
await browser.close();
console.log("WALKTHROUGH-DONE");
process.exit(0);
