// V143 登录/注册双端交互+全流程测试（罗总硬规矩：交互按钮真实点击）
// 桌面1440：首页收起态侧边栏人形图标 → AuthModal 双栏弹窗（左插画/关闭右上/表单交互/注册登录全流程+入库断言）
// 移动390：header「登录」链接 → /login 页共享 AuthForm（同套字段交互，表单同源不再漂移）
import { chromium } from "playwright-core";
import mysql from "mysql2/promise";

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const TS = Date.now().toString().slice(-8);
const EMAIL = `v143t${TS}@test.com`;
const PWD = "test1234abcd";

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log("PASS", label); } else { fail++; console.log("FAIL", label); } };

const dlg = 'div[role="dialog"]';

// ========== 桌面：AuthModal 双栏弹窗 ==========
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.click('aside button[title="登录/注册"]');
  await page.waitForSelector(dlg, { timeout: 8000 });
  check(true, "desktop 弹窗打开（收起态人形图标入口）");

  const imgVisible = await page.evaluate((dlg) => {
    const img = document.querySelector(`${dlg} img[src*="auth-bg"]`);
    if (!img) return false;
    const wrap = img.closest("div");
    return getComputedStyle(wrap).display !== "none" && img.getBoundingClientRect().width > 0;
  }, dlg);
  check(imgVisible, "desktop 左栏插画可见(双栏)");

  const closePos = await page.evaluate((dlg) => {
    const btn = document.querySelector(`${dlg} button[aria-label="Close"]`);
    const p = btn.parentElement.getBoundingClientRect(), b = btn.getBoundingClientRect();
    return { dx: p.right - b.right, dy: b.top - p.top };
  }, dlg);
  check(closePos.dx < 24 && closePos.dy < 24, "desktop 关闭按钮位于面板右上角");

  // tab 切注册
  await page.click(`${dlg} button:has-text("注册")`);
  await page.waitForTimeout(300);
  const regFields = await page.evaluate((dlg) => {
    const inputs = [...document.querySelectorAll(`${dlg} input`)];
    return { count: inputs.length, checkbox: !!document.querySelector(`${dlg} input[type="checkbox"]`) };
  }, dlg);
  check(regFields.count >= 7 && regFields.checkbox, "desktop 注册tab字段齐(邮箱/密码/确认/称呼/邀请码/业务员/勾选)");

  // 眼睛明密切换
  const pwdInput = `${dlg} input[autocomplete="new-password"] >> nth=0`;
  const t0 = await page.getAttribute(pwdInput, "type");
  await page.click(`${dlg} button[aria-label="显示密码"] >> nth=0`);
  const t1 = await page.getAttribute(pwdInput, "type");
  await page.click(`${dlg} button[aria-label="隐藏密码"] >> nth=0`);
  const t2 = await page.getAttribute(pwdInput, "type");
  check(t0 === "password" && t1 === "text" && t2 === "password", "desktop 眼睛明密切换 password→text→password");

  // 红星占位符
  const phState = await page.evaluate((dlg) => {
    const phs = [...document.querySelectorAll(`${dlg} span.pointer-events-none`)];
    return { withStar: phs.filter(s => s.textContent.includes("*")).length, anyVisible: phs.some(s => s.getBoundingClientRect().width > 0) };
  }, dlg);
  check(phState.withStar === 3 && phState.anyVisible, "desktop 红星占位符×3(邮箱/密码/确认)空值可见");

  // 协议勾选禁提交
  const submitBtn = `${dlg} button[type="submit"]`;
  await page.click(`${dlg} input[type="checkbox"]`);
  const dis1 = await page.isDisabled(submitBtn);
  await page.click(`${dlg} input[type="checkbox"]`);
  const dis2 = await page.isDisabled(submitBtn);
  check(dis1 === true && dis2 === false, "desktop 协议未勾选禁提交/勾选恢复");

  // 确认密码不一致报错
  await page.fill(`${dlg} input[autocomplete="email"]`, EMAIL);
  await page.fill(pwdInput, PWD);
  await page.fill(`${dlg} input[autocomplete="new-password"] >> nth=1`, PWD + "x");
  await page.click(submitBtn);
  await page.waitForTimeout(400);
  check((await page.locator(`${dlg} p:has-text("两次输入的密码不一致")`).count()) === 1, "desktop 确认密码不一致报错");

  // 注册全流程
  await page.fill(`${dlg} input[autocomplete="new-password"] >> nth=1`, PWD);
  const inputs = page.locator(`${dlg} input`);
  await inputs.nth(3).fill("测试称呼");
  await inputs.nth(4).fill("TESTINVITE01");
  await inputs.nth(5).fill("SM1001");
  await page.click(submitBtn);
  await page.waitForSelector(dlg, { state: "detached", timeout: 15000 }).catch(() => {});
  check((await page.locator(dlg).count()) === 0, "desktop 注册全流程成功(弹窗关闭)");

  // 入库断言
  const url = new URL(process.env.DATABASE_URL);
  const conn = await mysql.createConnection({ host: url.hostname, port: +url.port, user: url.username, password: url.password, database: url.pathname.slice(1) });
  const [rows] = await conn.query("SELECT invite_code, salesman_code, display_name FROM users WHERE email = ?", [EMAIL]);
  check(rows.length === 1 && rows[0].invite_code === "TESTINVITE01" && rows[0].salesman_code === "SM1001" && rows[0].display_name === "测试称呼",
    `desktop 邀请码/业务员编号/称呼入库 (invite=${rows[0]?.invite_code}, sm=${rows[0]?.salesman_code})`);
  await conn.end();

  await ctx.close();
}

// ========== 桌面端：干净会话测登录全流程 + 截图目检素材 ==========
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.click('aside button[title="登录/注册"]');
  await page.waitForSelector(dlg);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "/tmp/v143-desktop-login.png" });
  await page.click(`${dlg} button:has-text("注册")`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: "/tmp/v143-desktop-register.png" });
  await page.click(`${dlg} button:has-text("登录")`);
  await page.waitForTimeout(300);
  await page.fill(`${dlg} input[autocomplete="email"]`, EMAIL);
  await page.fill(`${dlg} input[autocomplete="current-password"]`, PWD);
  await page.click(`${dlg} button[type="submit"]`);
  await page.waitForSelector(dlg, { state: "detached", timeout: 15000 }).catch(() => {});
  check((await page.locator(dlg).count()) === 0, "desktop 登录全流程成功(弹窗关闭)");
  await ctx.close();
}

// ========== 移动端：/login 页共享表单 ==========
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  await page.click('header >> :text-is("登录")');
  await page.waitForURL("**/login**", { timeout: 8000 });
  check(true, "mobile header「登录」跳 /login 页");

  await page.click('button:has-text("注册")');
  await page.waitForTimeout(300);
  const regFields = await page.evaluate(() => {
    const inputs = [...document.querySelectorAll("input")];
    return { count: inputs.length, checkbox: !!document.querySelector('input[type="checkbox"]') };
  });
  check(regFields.count >= 7 && regFields.checkbox, "mobile /login 注册tab字段齐（共享表单同源）");

  const pwdInput = 'input[autocomplete="new-password"] >> nth=0';
  const t0 = await page.getAttribute(pwdInput, "type");
  await page.click('button[aria-label="显示密码"] >> nth=0');
  const t1 = await page.getAttribute(pwdInput, "type");
  check(t0 === "password" && t1 === "text", "mobile 眼睛明密切换");

  const phState = await page.evaluate(() => {
    const phs = [...document.querySelectorAll("span.pointer-events-none")];
    return { withStar: phs.filter(s => s.textContent.includes("*")).length, anyVisible: phs.some(s => s.getBoundingClientRect().width > 0) };
  });
  check(phState.withStar === 3 && phState.anyVisible, "mobile 红星占位符×3 空值可见");

  const submitBtn = 'button[type="submit"]';
  await page.click('input[type="checkbox"]');
  const dis1 = await page.isDisabled(submitBtn);
  await page.click('input[type="checkbox"]');
  const dis2 = await page.isDisabled(submitBtn);
  check(dis1 === true && dis2 === false, "mobile 协议未勾选禁提交/勾选恢复");

  await page.screenshot({ path: "/tmp/v143-mobile-register.png", fullPage: true });
  await ctx.close();
}

console.log(`\n${pass} PASS / ${fail} FAIL  (测试账号 ${EMAIL})`);
await browser.close();
process.exit(fail ? 1 : 0);
