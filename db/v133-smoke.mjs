// V133 双端真实点击测试：···浮窗三入口+帮助中心二级、footer 六链接、AuthModal 协议链接、七页截图目检
import { chromium } from "playwright-core";

const BASE = "http://127.0.0.1:18081";
const results = [];
const ok = (name, pass, extra = "") => {
  results.push({ name, pass, extra });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${extra ? "  | " + extra : ""}`);
};

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });

async function newPage(viewport) {
  const ctx = await browser.newContext({ locale: "zh-CN", viewport });
  await ctx.addInitScript(() => {
    localStorage.setItem("sb-lang", "zh");
    localStorage.setItem("sb.sidebar", "expanded");
  });
  return ctx.newPage();
}

async function scrollFull(page) {
  await page.evaluate(async () => {
    const h = document.body.scrollHeight;
    for (let y = 0; y < h; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(400);
}

/* ---------- 桌面端 ---------- */
const d = await newPage({ width: 1440, height: 900 });

// 1. 浮窗开合 + 关于我们跳转
await d.goto(BASE + "/", { waitUntil: "networkidle" });
const moreBtn = d.locator('button[aria-label="更多"]');
await moreBtn.hover();
await d.waitForTimeout(250);
const popup = d.locator("text=帮助中心").first();
ok("桌面 ···浮窗打开", await popup.isVisible());
await d.locator('a:has-text("关于我们")').first().click();
await d.waitForURL("**/about");
ok("桌面 浮窗→关于我们 跳转", d.url().endsWith("/about"));

// 2. 帮助中心手风琴 + 二级跳转（服务条款）
await d.goto(BASE + "/", { waitUntil: "networkidle" });
await moreBtn.hover();
await d.waitForTimeout(250);
await d.locator('button:has-text("帮助中心")').click();
await d.waitForTimeout(150);
const sub = d.locator('a:has-text("服务条款")').first();
ok("桌面 帮助中心展开二级", await sub.isVisible());
await sub.click();
await d.waitForURL("**/terms");
ok("桌面 帮助中心→服务条款 跳转", d.url().endsWith("/terms"));
await d.waitForSelector('h1:has-text("服务条款")', { timeout: 10000 });
const h1 = await d.locator("h1").first().textContent();
ok("服务条款页标题", h1?.trim() === "服务条款", h1?.trim());

// 3. footer 六链接逐一真实点击
const footerLinks = [
  ["关于我们", "/about"], ["联系我们", "/contact"], ["服务条款", "/terms"],
  ["隐私政策", "/privacy"], ["使用条款", "/use"], ["退换货政策", "/returns"],
];
for (const [label, path] of footerLinks) {
  await d.goto(BASE + "/", { waitUntil: "networkidle" });
  const link = d.locator(`footer a:has-text("${label}")`).first();
  const vis = await link.isVisible();
  if (!vis) { ok(`footer ${label}`, false, "不可见"); continue; }
  await link.click();
  await d.waitForURL(`**${path}`);
  ok(`footer ${label} → ${path}`, d.url().endsWith(path));
}

// 4. AuthModal 注册协议链接（新窗打开）
await d.goto(BASE + "/", { waitUntil: "networkidle" });
await d.locator('button:has-text("登录")').first().click();
await d.waitForTimeout(300);
await d.locator('div[role="dialog"] button:has-text("注册")').first().click();
await d.waitForTimeout(200);
const agreeLink = d.locator('a[href="/agreement"]');
ok("AuthModal 注册协议链接出现", await agreeLink.isVisible());
const [newTab] = await Promise.all([
  d.context().waitForEvent("page"),
  agreeLink.click(),
]);
await newTab.waitForURL("**/agreement", { timeout: 30000 });
ok("注册协议新窗打开 /agreement", newTab.url().endsWith("/agreement"));
await newTab.close();

// 5. 七页桌面截图（滚屏触发 reveal）
for (const p of ["/about", "/contact", "/terms", "/privacy", "/use", "/returns", "/agreement"]) {
  await d.goto(BASE + p, { waitUntil: "networkidle" });
  await scrollFull(d);
  await d.screenshot({ path: `/tmp/v133-d${p.replace(/\//g, "_")}.png`, fullPage: true });
}
console.log("桌面截图完成");

/* ---------- 移动端 ---------- */
const m = await newPage({ width: 390, height: 844 });
// 移动端无侧边栏 → footer 是入口（拍板默认方案）
await m.goto(BASE + "/", { waitUntil: "networkidle" });
const mLink = m.locator('footer a:has-text("隐私政策")').first();
await mLink.scrollIntoViewIfNeeded();
ok("移动端 footer 隐私政策可见", await mLink.isVisible());
await mLink.click();
await m.waitForURL("**/privacy");
ok("移动端 footer→隐私政策 跳转", m.url().endsWith("/privacy"));

for (const p of ["/about", "/contact", "/terms"]) {
  await m.goto(BASE + p, { waitUntil: "networkidle" });
  await scrollFull(m);
  await m.screenshot({ path: `/tmp/v133-m${p.replace(/\//g, "_")}.png`, fullPage: true });
}
console.log("移动端截图完成");

await browser.close();
const fails = results.filter((r) => !r.pass);
console.log(`\n===== ${results.length - fails.length}/${results.length} PASS =====`);
process.exit(fails.length ? 1 : 0);
