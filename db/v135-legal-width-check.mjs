// V135 目检截图：法律页 banner 与正文同宽（1000px）验证，桌面 1440 + 移动端 390
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3000";
const pages = ["/terms", "/privacy", "/use", "/returns", "/agreement"];

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log("PASS", label); } else { fail++; console.log("FAIL", label); } };

for (const vp of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: "zh-CN" });
  const page = await ctx.newPage();
  for (const p of pages) {
    await page.goto(BASE + p, { waitUntil: "networkidle" });
    await page.waitForSelector("article h2");
    const dims = await page.evaluate(() => {
      const bannerBox = document.querySelector("article").parentElement.children[0].getBoundingClientRect();
      const articleBox = document.querySelector("article").getBoundingClientRect();
      return { bannerLeft: bannerBox.left, bannerWidth: bannerBox.width, artLeft: articleBox.left, artWidth: articleBox.width };
    });
    const aligned = Math.abs(dims.bannerLeft - dims.artLeft) < 2 && Math.abs(dims.bannerWidth - dims.artWidth) < 2;
    check(aligned, `${vp.name} ${p} banner/正文同宽同左缘 (banner=${dims.bannerWidth.toFixed(0)}px, article=${dims.artWidth.toFixed(0)}px)`);
    if (vp.name === "desktop" && p === "/terms") {
      check(Math.abs(dims.bannerWidth - 1000) < 2, "desktop 容器宽度=1000px");
    }
    await page.screenshot({ path: `/tmp/v135-${vp.name}-${p.slice(1)}.png` });
  }
  await ctx.close();
}
console.log(`\n${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
