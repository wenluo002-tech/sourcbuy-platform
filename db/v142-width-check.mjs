// V142 宽度收口断言：联系我们页 banner/卡片统一 960px、关于我们页 banner/各区块/蓝带统一 1020px
// 桌面 1440 断言容器宽度+各子块同宽同左缘；移动端 390 断言同宽（358px）+截图目检
import { chromium } from "playwright-core";

const BASE = process.env.BASE || "http://127.0.0.1:3000";

const browser = await chromium.launch({
  executablePath: "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log("PASS", label); } else { fail++; console.log("FAIL", label); } };

// target: 目标内层容器宽度（桌面）；blocks: 预期直接子块数量
const cases = [
  { path: "/contact", innerW: 960, blocks: 2, names: ["banner", "卡片区"] },
  { path: "/about", innerW: 1020, blocks: 7, names: ["banner", "Lead", "Mission", "How", "Promises", "Contact", "蓝带"] },
];

for (const vp of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: "zh-CN" });
  const page = await ctx.newPage();
  for (const c of cases) {
    await page.goto(BASE + c.path, { waitUntil: "networkidle" });
    await page.waitForSelector("h1");
    // 滚屏触发 sb-reveal，避免目检截图出现未显现区块
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    const dims = await page.evaluate((targetW) => {
      const inner = [...document.querySelectorAll("div")].find(d => d.className.includes(`max-w-[${targetW}px]`));
      if (!inner) return null;
      const ir = inner.getBoundingClientRect();
      const kids = [...inner.children].map(el => {
        const r = el.getBoundingClientRect();
        return { tag: el.tagName, left: r.left, width: r.width };
      });
      return { innerLeft: ir.left, innerWidth: ir.width, kids };
    }, c.innerW);
    check(!!dims, `${vp.name} ${c.path} 内层容器存在`);
    if (!dims) continue;
    const expectedW = vp.name === "desktop" ? c.innerW : vp.width - 32;
    check(Math.abs(dims.innerWidth - expectedW) < 2, `${vp.name} ${c.path} 容器宽=${expectedW}px (实=${dims.innerWidth.toFixed(0)})`);
    check(dims.kids.length === c.blocks, `${vp.name} ${c.path} 子块数=${c.blocks} (实=${dims.kids.length})`);
    dims.kids.forEach((k, i) => {
      const aligned = Math.abs(k.left - dims.innerLeft) < 2 && Math.abs(k.width - dims.innerWidth) < 2;
      check(aligned, `${vp.name} ${c.path} ${c.names[i] || k.tag} 同宽同左缘 (宽=${k.width.toFixed(0)})`);
    });
    await page.screenshot({ path: `/tmp/v142-${vp.name}-${c.path.slice(1)}.png`, fullPage: true });
  }
  await ctx.close();
}
console.log(`\n${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
