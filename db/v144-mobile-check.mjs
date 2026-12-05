// V144 移动端侧边抽屉双端真实点击测试（罗总硬规矩：交互按钮改动必须双端真实点击）
// 移动390：顶栏三件套（汉堡/⊕/地球）→ 抽屉开合（遮罩/收起/Esc）→ 空态图 → 底部登录入口直接开 AuthModal（拍板④）
//   → 抽屉内注册全流程 → ···浮层切语言 → 地球下拉六语言 → ⊕新需求会话 → 占位记录
//   → ×归档+ThreadDeleteModal+DB archived_at 断言（拍板③=软删归档，不做物理删除）
// 桌面1440 回归：侧边栏/语言 pill 不受影响、useSidebar 页顶栏隐藏、非侧边栏页原顶栏保留
import { chromium } from "playwright-core";
import mysql from "mysql2/promise";

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const TS = Date.now().toString().slice(-8);
const EMAIL = `v144t${TS}@test.com`;
const PWD = "test1234abcd";

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const check = (ok, label) => { if (ok) { pass++; console.log("PASS", label); } else { fail++; console.log("FAIL", label); } };

const drawer = '[data-testid="mobile-drawer"]';
const dlg = 'div[role="dialog"]:not([data-testid="mobile-drawer"])'; // AuthModal（抽屉也是 role=dialog，排除之）
const url = new URL(process.env.DATABASE_URL);
const db = await mysql.createConnection({ host: url.hostname, port: +url.port, user: url.username, password: url.password, database: url.pathname.slice(1) });

// ========== 移动端：抽屉全链路 ==========
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });

  // 1) 顶栏三件套齐、旧 NAV/登录/select 已撤
  const head = await page.evaluate(() => {
    const h = document.querySelector("header");
    const vis = (el) => !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0;
    return {
      burger: vis(h.querySelector('button[aria-label="打开菜单"]')),
      newChat: vis(h.querySelector('a[aria-label="新采购需求"]')),
      globe: vis(h.querySelector('button[aria-label="Switch language"]')),
      nav: h.querySelectorAll("nav a").length,
      select: h.querySelectorAll("select").length,
      signin: [...h.querySelectorAll("a")].some((a) => a.textContent.trim() === "登录"),
    };
  });
  check(head.burger && head.newChat && head.globe, "mobile 顶栏三件套齐（汉堡/⊕/地球）");
  check(head.nav === 0 && head.select === 0 && !head.signin, "mobile 旧 NAV/登录入口/原生 select 已撤");
  await page.waitForTimeout(1500); // 目检截图纪律：等动画稳定
  await page.screenshot({ path: "/tmp/v144-mobile-header.png" });

  // 2) 汉堡开抽屉：logo/收起/四项/底部登录入口/空态图
  await page.click('header button[aria-label="打开菜单"]');
  await page.waitForSelector(drawer, { timeout: 8000 });
  const dr = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    const txts = [...d.querySelectorAll("nav a span")].map((s) => s.textContent.trim());
    return {
      logo: !!d.querySelector('img[src*="logo-hero"]'),
      collapse: !!d.querySelector('button[aria-label="收起侧边栏"]'),
      items: txts.join("|"),
      login: [...d.querySelectorAll("button")].some((b) => b.textContent.includes("登录/注册")),
      // empty-history.png 体积小于 vite 内联阈值，被编成 base64 data URI——按渲染尺寸 120×120 断言
      emptyImg: [...d.querySelectorAll("img")].some((im) => {
        const r = im.getBoundingClientRect();
        return Math.round(r.width) === 120 && Math.round(r.height) === 120;
      }),
    };
  }, drawer);
  check(dr.logo && dr.collapse && dr.items.includes("新采购需求") && dr.items.includes("供应商核查") && dr.items.includes("到手价试算") && dr.items.includes("消息"),
    `mobile 抽屉结构齐（logo+收起+四项=${dr.items}）`);
  check(dr.login, "mobile 抽屉底部未登录=登录/注册入口");
  check(dr.emptyImg, "mobile 抽屉空态=empty-history.png（未登录）");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/v144-mobile-drawer.png" });

  // 3) 拍板④：底部登录入口直接开 AuthModal，不跳 /login
  await page.click(`${drawer} button:has-text("登录/注册")`);
  await page.waitForSelector(dlg, { timeout: 8000 });
  check(page.url() === BASE + "/", "mobile 底部登录入口直接开 AuthModal（URL 不动，不跳 /login）");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/v144-mobile-auth.png" });

  // 4) 抽屉内注册全流程（复用 V143 字段交互）
  await page.click(`${dlg} button:has-text("注册")`);
  await page.waitForTimeout(300);
  await page.fill(`${dlg} input[autocomplete="email"]`, EMAIL);
  await page.fill(`${dlg} input[autocomplete="new-password"] >> nth=0`, PWD);
  await page.fill(`${dlg} input[autocomplete="new-password"] >> nth=1`, PWD);
  await page.locator(`${dlg} input`).nth(3).fill("V144称呼");
  // 协议默认勾选（V143 报备口径），不做勾选动作直接提交
  await page.click(`${dlg} button[type="submit"]`);
  await page.waitForSelector(dlg, { state: "detached", timeout: 15000 }).catch(() => {});
  check((await page.locator(dlg).count()) === 0, "mobile 抽屉内注册全流程成功（弹窗关闭）");

  // 注册后抽屉底部显示用户称呼（等 me 状态刷新）
  await page.waitForSelector(`${drawer} a:has-text("V144称呼")`, { timeout: 8000 }).catch(() => {});
  const bottom = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    return [...d.querySelectorAll("a")].some((a) => a.textContent.includes("V144称呼"));
  }, drawer);
  check(bottom, "mobile 注册后抽屉底部显示用户称呼");

  // 5) DB 插一条会话 → 抽屉最近列表可见（刷新让 threads.list 重取）
  const [urows] = await db.query("SELECT id FROM users WHERE email = ?", [EMAIL]);
  const uid = urows[0]?.id;
  check(!!uid, "mobile 注册入库（拿到 user id）");
  await db.query("INSERT INTO chat_threads (user_id, title, locale) VALUES (?, ?, 'zh')", [uid, "V144测试会话-手持小风扇"]);
  await page.reload({ waitUntil: "networkidle" });
  await page.click('header button[aria-label="打开菜单"]');
  await page.waitForSelector(drawer);
  await page.waitForTimeout(500);
  const thVisible = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    return [...d.querySelectorAll("a span")].some((s) => s.textContent.includes("V144测试会话-手持小风扇"));
  }, drawer);
  check(thVisible, "mobile 最近会话插入后抽屉可见");

  // 6) 拍板③：×删除=归档——确认窗 → 确定 → DB archived_at 落库（软删，非物理删除）
  const row = page.locator(`${drawer} a:has-text("V144测试会话-手持小风扇")`);
  await row.locator('button[aria-label="永久删除对话"]').click();
  await page.waitForSelector('div[role="alertdialog"]', { timeout: 8000 });
  check(true, "mobile ×删除弹确认窗（ThreadDeleteModal）");
  await page.click('div[role="alertdialog"] button:has-text("确定")');
  await page.waitForSelector('div[role="alertdialog"]', { state: "detached", timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(600);
  const [trows] = await db.query("SELECT archived_at FROM chat_threads WHERE title = 'V144测试会话-手持小风扇'");
  check(trows.length === 1 && trows[0].archived_at !== null, "mobile 归档入库 archived_at（软删留痕，不做物理删除）");
  const stillThere = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    return [...d.querySelectorAll("a span")].some((s) => s.textContent.includes("V144测试会话-手持小风扇"));
  }, drawer);
  check(!stillThere, "mobile 归档后记录从列表消失");

  // 7) ···浮层：MoreMenuCard + 切换语言手风琴 → 英文生效
  await page.click(`${drawer} button[aria-label="更多"]`);
  await page.waitForTimeout(300);
  const more = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    return { about: [...d.querySelectorAll("a")].some((a) => a.textContent.includes("关于我们")),
      langBtn: [...d.querySelectorAll("button")].some((b) => b.textContent.includes("切换语言")) };
  }, drawer);
  check(more.about && more.langBtn, "mobile ···浮层 MoreMenuCard（关于我们/切换语言）");
  await page.click(`${drawer} button:has-text("切换语言")`);
  await page.waitForTimeout(200);
  await page.click(`${drawer} button:has-text("English")`);
  await page.waitForTimeout(400);
  const enOk = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    return [...d.querySelectorAll("nav a span")].some((s) => s.textContent.trim() === "New Sourcing Request");
  }, drawer);
  check(enOk, "mobile 抽屉内切英文生效（New Sourcing Request）");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/v144-mobile-drawer-en.png" });

  // 8) 收起按钮关抽屉
  await page.click(`${drawer} button[aria-label="Collapse sidebar"]`);
  await page.waitForSelector(drawer, { state: "detached", timeout: 8000 });
  check(true, "mobile 收起按钮关闭抽屉");

  // 9) 顶栏地球下拉：六语言+当前✓（英文）→ 切回中文
  await page.click('header button[aria-label="Switch language"]');
  await page.waitForSelector('header div[role="listbox"]', { timeout: 8000 });
  const langDd = await page.evaluate(() => {
    const lb = document.querySelector('header div[role="listbox"]');
    const opts = [...lb.querySelectorAll('button[role="option"]')].map((b) => ({ t: b.textContent.trim(), sel: b.getAttribute("aria-selected") === "true" }));
    return opts;
  });
  check(langDd.length === 6 && langDd.find((o) => o.sel)?.t.startsWith("English"), `mobile 地球下拉六语言+当前✓=English (${langDd.map((o) => o.t).join("/")})`);
  await page.click('header div[role="listbox"] button:has-text("中文简体")');
  await page.waitForTimeout(400);
  const backZh = await page.evaluate(() => document.querySelector('header button[aria-label="打开菜单"]') !== null);
  check(backZh, "mobile 地球切回中文生效");

  // 10) ⊕新需求：首页→/buyer；对话页内再点=带 ?new= 开新会话
  await page.click('header a[aria-label="新采购需求"]');
  await page.waitForURL("**/buyer**", { timeout: 10000 });
  check(page.url().includes("/buyer") && !page.url().includes("new="), "mobile ⊕首页进对话页（不带参）");
  await page.waitForTimeout(800);
  await page.click('header a[aria-label="新采购需求"]');
  await page.waitForTimeout(800);
  // BuyerChat 处理完 ?new= 后 setParams({},{replace:true}) 会把参数抹掉——按 sessionStorage 占位标记断言开新会话
  const newFlag = await page.evaluate(() => sessionStorage.getItem("sb.newchat") !== null);
  check(newFlag, "mobile 对话页内⊕=开新会话（触发 newChat，占位标记写入）");

  // 11) 占位记录：?new= 后抽屉顶部插「未命名采购需求」
  await page.click('header button[aria-label="打开菜单"]');
  await page.waitForSelector(drawer);
  await page.waitForTimeout(500);
  const ph = await page.evaluate((drawer) => {
    const d = document.querySelector(drawer);
    return [...d.querySelectorAll("a span")].some((s) => s.textContent.includes("未命名采购需求"));
  }, drawer);
  check(ph, "mobile 新需求占位记录入抽屉（sb:newchat 同步）");

  // 12) 遮罩点击关闭 + Esc 关闭
  await page.mouse.click(340, 420); // 抽屉宽 70%≈273px，右侧遮罩区
  await page.waitForSelector(drawer, { state: "detached", timeout: 8000 });
  check(true, "mobile 遮罩点击关闭抽屉");
  await page.click('header button[aria-label="打开菜单"]');
  await page.waitForSelector(drawer);
  await page.keyboard.press("Escape");
  await page.waitForSelector(drawer, { state: "detached", timeout: 8000 });
  check(true, "mobile Esc 关闭抽屉");

  // 13) 移动端非侧边栏页（/login）原顶栏保留
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  const oldHead = await page.evaluate(() => {
    const h = document.querySelector("header");
    return { nav: h.querySelectorAll("nav a").length >= 4, select: h.querySelectorAll("select").length === 1 };
  });
  check(oldHead.nav && oldHead.select, "mobile 非侧边栏页 /login 原顶栏保留（NAV+select）");

  await ctx.close();
}

// ========== 桌面端回归 ==========
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
  const page = await ctx.newPage();
  await page.goto(BASE + "/", { waitUntil: "networkidle" });

  // 顶栏隐藏、侧边栏健在（V144 只动移动端）
  const desk = await page.evaluate(() => {
    const h = document.querySelector("header");
    const aside = document.querySelector("aside");
    const hidden = !h || getComputedStyle(h).display === "none";
    return { hidden, aside: !!aside && aside.getBoundingClientRect().width > 0 };
  });
  check(desk.hidden && desk.aside, "desktop 首页顶栏仍隐藏/侧边栏健在");

  // 侧边栏展开收起不受影响（默认收起 w-16 → 展开 w-60）
  const w0 = await page.evaluate(() => document.querySelector("aside").getBoundingClientRect().width);
  await page.click('aside button[aria-label="展开侧边栏"]');
  await page.waitForTimeout(400);
  const w1 = await page.evaluate(() => document.querySelector("aside").getBoundingClientRect().width);
  check(w0 <= 70 && w1 >= 230, `desktop 侧边栏展开收起正常（${w0}→${w1}）`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/tmp/v144-desktop-home.png" });

  // 桌面首页语言 pill 不受影响
  await page.click('button[aria-label="Switch language"]');
  await page.waitForSelector('div[role="listbox"]', { timeout: 8000 });
  check((await page.locator('div[role="listbox"] button[role="option"]').count()) === 6, "desktop 首页语言 pill 下拉六语言正常");
  await page.keyboard.press("Escape");
  await page.click('button[aria-label="Switch language"]'); // 再点收起

  // 桌面非侧边栏页原顶栏保留
  await page.goto(BASE + "/login", { waitUntil: "networkidle" });
  const oldHead = await page.evaluate(() => {
    const h = document.querySelector("header");
    const vis = getComputedStyle(h).display !== "none";
    return { vis, nav: h.querySelectorAll("nav a").length >= 4, select: h.querySelectorAll("select").length === 1 };
  });
  check(oldHead.vis && oldHead.nav && oldHead.select, "desktop 非侧边栏页 /login 原顶栏保留（NAV+select）");

  await ctx.close();
}

// 清理测试数据（测试账号与测试会话各跑一次清理）
await db.query("DELETE FROM chat_threads WHERE title LIKE 'V144测试%'");
await db.query("DELETE FROM users WHERE email LIKE 'v144t%@test.com'");
await db.end();

console.log(`\n${pass} PASS / ${fail} FAIL  (测试账号 ${EMAIL})`);
await browser.close();
process.exit(fail ? 1 : 0);
