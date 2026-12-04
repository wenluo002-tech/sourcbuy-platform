// V139 语言入口迁移验收：pill 只留首页；其余侧边栏页收进 ···浮窗「切换语言」（展开态+收起态）；
// 移动端/非侧边栏页保留头部原生 select（无浮窗可放，物理兜底）。真实点击，双端。
import { chromium } from "playwright-core";

const BASE = process.env.V139_BASE || "http://localhost:3000";
let pass = 0, fail = 0;
const ok = (cond, name) => {
  if (cond) { pass++; console.log("  ✓", name); }
  else { fail++; console.log("  ✗ FAIL:", name); }
};

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });

// ── 桌面端（zh-CN）────────────────────────────
const dctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
const d = await dctx.newPage();
const pill = 'div.fixed button[aria-label="Switch language"]';

console.log("[A] 首页桌面：pill 保留");
await d.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await d.waitForTimeout(1200);
ok(await d.locator(pill).isVisible(), "A1 首页右上语言 pill 可见");

console.log("[B] 对话页桌面（展开态）：pill 撤下 + 浮窗内切换语言全链路");
await d.goto(BASE + "/buyer", { waitUntil: "domcontentloaded" });
await d.waitForTimeout(1200);
ok(!(await d.locator(pill).isVisible()), "B1 /buyer 右上 pill 已撤");
const moreBtn = d.locator('aside button[aria-label="更多"]');
await moreBtn.click(); // 钉住浮窗
await d.waitForTimeout(300);
const langItem = d.locator("aside button", { hasText: "切换语言" });
ok(await langItem.isVisible(), "B2 ···浮窗内有「切换语言」项");
await langItem.click();
await d.waitForTimeout(200);
const opts = d.locator('aside [role="listbox"] [role="option"]');
ok((await opts.count()) === 6, "B3 展开六个语言选项");
ok((await d.locator('aside [role="option"][aria-selected="true"]').textContent())?.includes("中文简体"), "B4 当前语言=中文简体带✓");
await d.locator('aside [role="option"]', { hasText: "English" }).click();
await d.waitForTimeout(500);
ok((await d.evaluate(() => localStorage.getItem("sb-lang"))) === "en", "B5 点 English 后 sb-lang=en");
ok(!(await langItem.isVisible()), "B6 选定后浮窗自动关闭");
// 重开浮窗验证语言已切且英文 UI 生效
await d.locator('aside button[aria-label="More"]').click();
await d.waitForTimeout(300);
ok(await d.locator("aside button", { hasText: "Switch language" }).isVisible(), "B7 浮窗项文案随语言切成英文");
await d.locator("aside button", { hasText: "Switch language" }).click();
await d.waitForTimeout(200);
ok((await d.locator('aside [role="option"][aria-selected="true"]').textContent())?.includes("English"), "B8 当前语言=English带✓");
// 切回中文，别污染环境
await d.locator('aside [role="option"]', { hasText: "中文简体" }).click();
await d.waitForTimeout(400);

console.log("[C] 雷达页桌面（收起态）：pill 撤下 + 收起态 ··· 入口");
const cctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
const c = await cctx.newPage();
await c.goto(BASE + "/radar", { waitUntil: "domcontentloaded" });
await c.waitForTimeout(1200);
ok(!(await c.locator(pill).isVisible()), "C1 /radar 右上 pill 已撤");
const cAside = c.locator("aside");
ok((await cAside.evaluate((el) => el.className)).includes("w-16"), "C2 雷达页侧边栏默认收起态");
const cMore = c.locator('aside button[aria-label="更多"]');
ok(await cMore.isVisible(), "C3 收起态底部有 ··· 入口");
await cMore.click();
await c.waitForTimeout(300);
ok(await c.locator("aside button", { hasText: "切换语言" }).isVisible(), "C4 收起态浮窗内有「切换语言」");
await c.locator("aside button", { hasText: "切换语言" }).click();
await c.waitForTimeout(200);
ok((await c.locator('aside [role="listbox"] [role="option"]').count()) === 6, "C5 收起态浮窗展开六语言");

console.log("[D] 工厂库页桌面：pill 撤下");
await c.goto(BASE + "/factories", { waitUntil: "domcontentloaded" });
await c.waitForTimeout(1000);
ok(!(await c.locator(pill).isVisible()), "D1 /factories 右上 pill 已撤");

console.log("[E] 非侧边栏页（/dashboard）：头部原生 select 保留（无浮窗可放的物理兜底）");
await c.goto(BASE + "/dashboard", { waitUntil: "domcontentloaded" });
await c.waitForTimeout(800);
ok(await c.locator('header select[aria-label="Switch language"]').isVisible(), "E1 /dashboard 头部语言 select 保留");

// ── 移动端（390px，zh-CN）─────────────────────
console.log("[F] 移动端对话页：无侧边栏，头部原生 select 保留");
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN", hasTouch: true });
const m = await mctx.newPage();
await m.goto(BASE + "/buyer", { waitUntil: "domcontentloaded" });
await m.waitForTimeout(1200);
ok(!(await m.locator("aside").first().isVisible().catch(() => false)), "F1 移动端无桌面侧边栏");
ok(await m.locator('header select[aria-label="Switch language"]').isVisible(), "F2 移动端头部语言 select 保留");
ok(!(await m.locator(pill).isVisible()), "F3 移动端本就无 pill");

console.log(`\n═══ V139 验收：${pass} PASS / ${fail} FAIL ═══`);
await browser.close();
process.exit(fail ? 1 : 0);
