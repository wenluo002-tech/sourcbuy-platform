// V136 目检截图 + 断言：AI对话页空态 hero（设计包9）——四态问候语矩阵 × 桌面1440/移动390，
// 登录态走 tRPC mock（auth.me + threads.hasAny），CTA 与 chips 真实点击测试
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:3000";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log("PASS", label); } else { fail++; console.log("FAIL", label); } };

// tRPC httpBatch + superjson 响应 mock：按 URL 里的过程列表逐个回填
async function mockTrpc(page, values) {
  await page.route("**/api/trpc/**", (route) => {
    const u = new URL(route.request().url());
    const procs = u.pathname.replace(/^\/api\/trpc\//, "").split(",");
    if (!procs.some((p) => p in values)) return route.continue();
    const body = procs.map((p) =>
      p in values
        ? { result: { data: { json: values[p] } } }
        : { result: { data: { json: null } } }
    );
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });
}

const heroProbe = async (page) =>
  await page.evaluate(() => {
    const h1 = document.querySelector("h1")?.textContent ?? "";
    const eyebrow = Array.from(document.querySelectorAll("p")).find((p) => p.textContent.includes("AI BUYER"))?.textContent ?? "";
    const sub = document.querySelector("h1")?.nextElementSibling?.textContent ?? "";
    const ta = document.querySelector("textarea");
    const chips = Array.from(document.querySelectorAll("button")).filter((b) => b.textContent.endsWith("→") && !b.textContent.includes("采购")).map((b) => b.textContent);
    const cta = Array.from(document.querySelectorAll("button")).find((b) => b.textContent.includes("开始 AI 采购")) ?? null;
    return {
      h1, eyebrow, sub,
      placeholder: ta?.getAttribute("placeholder") ?? "",
      chips,
      ctaText: cta?.textContent ?? "",
    };
  });

// ---- 场景 1/2：未登录（无/有称谓记忆）×双端 ----
for (const vp of [{ name: "desktop", width: 1440, height: 900 }, { name: "mobile", width: 390, height: 844 }]) {
  // 未登录无称谓
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  const d = await heroProbe(page);
  check(d.h1 === "你好，我是你的 AI 采购买手", `${vp.name} 未登录 heroTitle=自我介绍（实际：${d.h1}）`);
  check(d.sub === "找货、比价、验厂、下单，我都在行。说出你要的品、数量和目的地，我直接开干。", `${vp.name} 未登录 heroSub 自我介绍`);
  check(d.eyebrow.includes("AI BUYER · SOURCBUY"), `${vp.name} 眉题`);
  check(d.placeholder === "告诉我你想采购什么，或粘贴商品链接，也可以上传图片…", `${vp.name} placeholder 新文案（实际：${d.placeholder}）`);
  check(d.chips.length === 3, `${vp.name} 建议 chips=3 条（实际 ${d.chips.length}）`);
  check(d.ctaText.includes("开始 AI 采购 →"), `${vp.name} CTA 胶囊（实际：${d.ctaText}）`);
  await page.screenshot({ path: `/tmp/v136-${vp.name}-anon.png`, fullPage: true });
  await ctx.close();

  // V136.1（罗总 12-04 拍板）：未登录+localStorage 称谓也必须显示自我介绍（不认本地称谓）
  const ctx2 = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: "zh-CN" });
  const page2 = await ctx2.newPage();
  await page2.addInitScript(() => { localStorage.setItem("sb.salutation", "老王"); });
  await page2.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await page2.waitForSelector("h1");
  const d2 = await heroProbe(page2);
  check(d2.h1 === "你好，我是你的 AI 采购买手", `${vp.name} 匿名+本地称谓仍显示自我介绍（V136.1，实际：${d2.h1}）`);
  check(d2.sub === "找货、比价、验厂、下单，我都在行。说出你要的品、数量和目的地，我直接开干。", `${vp.name} 匿名+本地称谓 heroSubAnon`);
  await ctx2.close();
}

// ---- 场景 3-6：登录态 mock ×桌面 ----
const vpD = { name: "desktop", width: 1440, height: 900 };
const states = [
  { tag: "first-name", name: "罗总", hasAny: false, wantTitle: "罗总，你好！我是你的 AI 采购买手", wantSub: "找货、比价、验厂、下单，我都在行。说出你要的品、数量和目的地，我直接开干。" },
  { tag: "first-nickless", name: null, hasAny: false, wantTitle: "你好，我是你的 AI 采购买手", wantSub: "找货、比价、验厂、下单，我都在行。说出你要的品、数量和目的地，我直接开干。" },
  { tag: "back-name", name: "罗总", hasAny: true, wantTitle: "罗总，欢迎回来！", wantSub: "这次想看什么货？品类、数量、目的地报给我，直接开干。" },
  { tag: "back-nickless", name: null, hasAny: true, wantTitle: "欢迎回来", wantSub: "这次想看什么货？品类、数量、目的地报给我，直接开干。" },
];
for (const s of states) {
  const ctx = await browser.newContext({ viewport: { width: vpD.width, height: vpD.height }, locale: "zh-CN" });
  const page = await ctx.newPage();
  const me = { id: 888001, email: "v136-test@example.com", displayName: s.name, isAdmin: false };
  await mockTrpc(page, { "auth.me": me, "threads.hasAny": s.hasAny });
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  await page.waitForTimeout(400); // 等 mock 查询到达后 hero 换态
  const d = await heroProbe(page);
  check(d.h1 === s.wantTitle, `登录态 ${s.tag} heroTitle（实际：${d.h1}）`);
  check(d.sub === s.wantSub, `登录态 ${s.tag} heroSub`);
  await page.screenshot({ path: `/tmp/v136-desktop-${s.tag}.png`, fullPage: true });
  await ctx.close();
}

// ---- 交互：CTA 空输入聚焦 / 有内容发送 / chip 发送（桌面） ----
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  const cta = page.locator('button:has-text("开始 AI 采购 →")');
  // 空输入点 CTA → 聚焦 textarea
  await cta.click();
  const focused = await page.evaluate(() => document.activeElement?.tagName === "TEXTAREA");
  check(focused, "CTA 空输入点击=聚焦输入框");
  // 有内容点 CTA → 发送，hero 消失、用户气泡出现、圆形发送钮回归
  await page.fill("textarea", "测试灯串 500 条，发往美国");
  await cta.click();
  await page.waitForSelector("h1", { state: "detached", timeout: 5000 }).catch(() => {});
  const afterSend = await page.evaluate(() => ({
    heroGone: !document.querySelector("h1"),
    bubble: Array.from(document.querySelectorAll("div")).some((d) => d.textContent === "测试灯串 500 条，发往美国"),
    roundBtn: !!document.querySelector('button[title][aria-label] svg'),
    placeholder2: document.querySelector("textarea")?.getAttribute("placeholder") ?? "",
  }));
  check(afterSend.heroGone, "CTA 发送后 hero 消失（会话流接管）");
  check(afterSend.bubble, "CTA 发送后用户气泡出现");
  check(afterSend.placeholder2 === "继续询问后续…", `发送后 placeholder 换追问态（实际：${afterSend.placeholder2}）`);
  await page.screenshot({ path: `/tmp/v136-desktop-after-send.png`, fullPage: true });
  await ctx.close();
}

// chip 点击发送（移动端）
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/buyer", { waitUntil: "networkidle" });
  await page.waitForSelector("h1");
  await page.locator('button:has-text("瑜伽裤 500 条，发德国")').click();
  await page.waitForTimeout(600);
  const gone = await page.evaluate(() => !document.querySelector("h1"));
  check(gone, "移动端 chip 点击发送后 hero 消失");
  await page.screenshot({ path: `/tmp/v136-mobile-after-chip.png`, fullPage: true });
  await ctx.close();
}

console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`);
await browser.close();
process.exit(fail ? 1 : 0);
