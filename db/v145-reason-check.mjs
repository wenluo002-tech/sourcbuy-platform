// V145 AI优选卡推荐理由双端测试（罗总硬规矩：交互按钮改动必须双端真实点击）
// 真实发起一轮寻源对话（保温杯 1000 个）→ AI优选横卡理由行断言：
// 每张卡有理由/理由非空/六种口径之一/销量王≤1张/价格类理由含 ¥/无 undefined-NaN 泄漏
import { chromium } from "playwright-core";

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log("PASS", label); } else { fail++; console.log("FAIL", label); } };

// 六种规则口径的中文前缀（zh 基准，理由必须命中其一——保证无计划外话术混入）
const PREFIXES = ["严选库验过的厂", "这批里走量最大的", "出厂价低于这批主流带", "眼下有促销价", "好几个采购词", "在册在售货源"];

async function runViewport(width, height, tag) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await page.waitForTimeout(800);

  // 发起一轮真实寻源：填需求 → 点「开始 AI 采购」CTA（空态 hero 口径 V136）
  await page.fill("textarea", "保温杯 1000 个");
  await page.click('button:has-text("开始 AI 采购")');
  // LLM+搜索 30-90s，宽限到 150s 等结果横卡
  await page.waitForSelector('[data-testid="product-strip"]', { timeout: 150000 });
  await page.waitForTimeout(2500); // 渲染稳定后再断言+截图（目检纪律）

  const data = await page.evaluate(() => {
    const strip = document.querySelector('[data-testid="product-strip"]');
    const cards = [...strip.querySelectorAll(".group")];
    const reasons = cards.map((c) => {
      const r = c.querySelector('[data-testid="offer-reason"]');
      return r ? r.textContent.trim() : null;
    });
    return { count: cards.length, reasons };
  });

  check(data.count >= 4, `${tag} AI优选横卡 ≥4 张（实际 ${data.count}）`);
  check(data.reasons.every((r) => r !== null), `${tag} 每张卡都有推荐理由行`);
  const empty = data.reasons.filter((r) => !r || r.length < 4).length;
  check(empty === 0, `${tag} 理由全部非空（空 ${empty} 条）`);
  const bad = data.reasons.filter((r) => r && !PREFIXES.some((p) => r.startsWith(p)));
  check(bad.length === 0, `${tag} 理由全部命中六种规则口径（异常 ${bad.length} 条${bad[0] ? "：" + bad[0].slice(0, 20) : ""}）`);
  const kings = data.reasons.filter((r) => r && r.startsWith("这批里走量最大的")).length;
  check(kings <= 1, `${tag} 销量王理由 ≤1 张（实际 ${kings}）`);
  const priceBad = data.reasons.filter((r) => r && (r.startsWith("出厂价低于") || r.startsWith("眼下有促销价")) && !r.includes("¥"));
  check(priceBad.length === 0, `${tag} 价格类理由均带 ¥ 金额`);
  const leak = data.reasons.filter((r) => r && /undefined|NaN|null/.test(r)).length;
  check(leak === 0, `${tag} 无 undefined/NaN/null 参数泄漏`);

  await page.screenshot({ path: `/tmp/v145-${tag}-reason.png`, fullPage: false });
  await ctx.close();
}

await runViewport(1440, 900, "desktop");
await runViewport(390, 844, "mobile");

console.log(`\n${pass} PASS / ${fail} FAIL`);
await browser.close();
process.exit(fail ? 1 : 0);
