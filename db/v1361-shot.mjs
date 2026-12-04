import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
const page = await ctx.newPage();
await page.addInitScript(() => { localStorage.setItem("sb.salutation", "文哥"); });
await page.goto("http://127.0.0.1:3000/buyer", { waitUntil: "networkidle" });
await page.waitForSelector("h1");
await page.screenshot({ path: "/tmp/v1361-desktop-anon-wenge.png" });
await browser.close();
