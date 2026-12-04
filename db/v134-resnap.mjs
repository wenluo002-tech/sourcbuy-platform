import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const ctx = await browser.newContext({ locale: "zh-CN", viewport: { width: 390, height: 844 } });
await ctx.addInitScript(() => { localStorage.setItem("sb-lang", "zh"); });
const p = await ctx.newPage();
await p.goto("https://sourcbuyai.com/contact", { waitUntil: "networkidle" });
await p.screenshot({ path: "/tmp/v134-m-contact-v2.png" });
await browser.close();
