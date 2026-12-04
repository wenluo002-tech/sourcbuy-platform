// V139 截图目检：对话页浮窗语言展开 / 雷达收起态浮窗 / 首页 pill / 移动端对话页
import { chromium } from "playwright-core";
const BASE = "http://localhost:3000";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });

const d = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" })).newPage();
await d.goto(BASE + "/buyer", { waitUntil: "domcontentloaded" });
await d.waitForTimeout(1200);
await d.locator('aside button[aria-label="更多"]').click();
await d.waitForTimeout(300);
await d.locator("aside button", { hasText: "切换语言" }).click();
await d.waitForTimeout(300);
await d.screenshot({ path: "/tmp/v139-buyer-popup-lang.png" });

const c = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" })).newPage();
await c.goto(BASE + "/radar", { waitUntil: "domcontentloaded" });
await c.waitForTimeout(1200);
await c.locator('aside button[aria-label="更多"]').click();
await c.waitForTimeout(400);
await c.screenshot({ path: "/tmp/v139-radar-collapsed-popup.png" });

await d.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await d.waitForTimeout(1500);
await d.screenshot({ path: "/tmp/v139-home-pill.png", clip: { x: 900, y: 0, width: 540, height: 200 } });

const m = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN", hasTouch: true })).newPage();
await m.goto(BASE + "/buyer", { waitUntil: "domcontentloaded" });
await m.waitForTimeout(1200);
await m.screenshot({ path: "/tmp/v139-mobile-buyer.png", clip: { x: 0, y: 0, width: 390, height: 200 } });

console.log("shots done");
await browser.close();
