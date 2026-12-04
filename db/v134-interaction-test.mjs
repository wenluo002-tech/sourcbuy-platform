// V134 交互修复验证：···浮窗 hover意图/桥区不闪关/点击钉住/外部关闭 + 帮助中心新banner + 截图目检
import { chromium } from "playwright-core";

const BASE = "https://sourcbuyai.com";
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

const d = await newPage({ width: 1440, height: 900 });
await d.goto(BASE + "/", { waitUntil: "networkidle" });
const moreBtn = d.locator('button[aria-label="更多"]');
// 选择器必须钉在 aside 内：footer 也有「关于我们」链接（v133 冒烟曾因此误中 footer 链接），isVisible 不受视口影响会假阳性
const aboutLink = d.locator('aside a:has-text("关于我们")').first();

// 1. hover 打开 → 鼠标经桥区移入浮窗本体（V133 痛点：mb-2 间隙触发闪关）
await moreBtn.hover();
await d.waitForTimeout(200);
ok("hover 打开浮窗", await aboutLink.isVisible());
await aboutLink.hover(); // 从按钮划过 8px 桥区进入浮窗
await d.waitForTimeout(150);
ok("经桥区移入浮窗不闪关", await aboutLink.isVisible());

// 2. 移出延迟关闭（250ms 意图缓冲内仍可见，缓冲后关闭）
await d.hover("nav");
await d.waitForTimeout(100);
ok("移出100ms内仍可见（意图缓冲）", await aboutLink.isVisible());
await d.waitForTimeout(400);
ok("移出后延迟关闭", !(await aboutLink.isVisible().catch(() => false)));

// 3. 点击钉住：钉住后移出鼠标不关；点击外部关闭
await moreBtn.click();
await d.waitForTimeout(150);
ok("点击钉住打开", await aboutLink.isVisible());
await d.hover("nav");
await d.waitForTimeout(500);
ok("钉住后移出保持打开", await aboutLink.isVisible());
await d.mouse.click(700, 300); // 点击页面空白（文档 mousedown 外部关闭）
await d.waitForTimeout(200);
ok("点击外部关闭", !(await aboutLink.isVisible().catch(() => false)));

// 4. 钉住态再点 ··· 取消钉住并关闭
await moreBtn.click();
await d.waitForTimeout(150);
await moreBtn.click();
await d.waitForTimeout(150);
ok("再点 ··· 取消钉住关闭", !(await aboutLink.isVisible().catch(() => false)));

// 5. 截图：浮窗打开状态（含钉住）
await moreBtn.click();
await d.waitForTimeout(300);
await d.screenshot({ path: "/tmp/v134-popover.png" });

// 6. 帮助中心新 banner：/contact 与法律页图片加载成功
await d.goto(BASE + "/contact", { waitUntil: "networkidle" });
const banner = d.locator('img[src*="legal-banner"]').first();
ok("联系我们新banner存在", (await banner.count()) > 0);
const natural = await banner.evaluate((img) => img.naturalWidth);
ok("联系我们新banner加载成功", natural > 0, `naturalWidth=${natural}`);
await d.screenshot({ path: "/tmp/v134-contact.png" });

await d.goto(BASE + "/terms", { waitUntil: "networkidle" });
const banner2 = d.locator('img[src*="legal-banner"]').first();
ok("法律页同banner加载成功", (await banner2.evaluate((img) => img.naturalWidth).catch(() => 0)) > 0);
await d.screenshot({ path: "/tmp/v134-terms.png" });

// 7. 移动端 banner
const m = await newPage({ width: 390, height: 844 });
await m.goto(BASE + "/contact", { waitUntil: "networkidle" });
const bm = m.locator('img[src*="legal-banner"]').first();
ok("移动端 banner 加载成功", (await bm.evaluate((img) => img.naturalWidth).catch(() => 0)) > 0);
await m.screenshot({ path: "/tmp/v134-m-contact.png" });

await browser.close();
const fails = results.filter((r) => !r.pass);
console.log(`\n═══ V134 交互验证：${results.length - fails.length} PASS / ${fails.length} FAIL ═══`);
process.exit(fails.length ? 1 : 0);
