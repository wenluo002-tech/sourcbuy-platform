/* V138 回归（罗总 12-04 图1-5 二连反馈）：
   场景 A：「找做保温杯的工厂…1000个」→ 结果区默认选中「严选工厂库」tab（不是 AI优选）
   场景 B：「保温杯 1000 个…」（不提工厂）→ 默认选中「AI优选」tab（旧行为保持）
   场景 C：「找做连帽卫衣的工厂，预算到手价 $4 以内」（缺数量）
           → 确认卡等待期不得播六步大卡（sourcing-process 零出现）
           → 点「开跑」后真跑轮播且只播一遍大卡 → 出结果挂一张完成卡
   用法：本地 :3000 起好后 node db/v138-check.mjs */
import { chromium } from "playwright-core";

const BASE = process.env.V138_BASE ?? "http://127.0.0.1:3000";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
let pass = 0, fail = 0;
const ok = (name, cond) => { if (cond) { pass++; console.log("PASS", name); } else { fail++; console.log("FAIL", name); } };

async function newChatPage() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
  await page.goto(`${BASE}/buyer`, { waitUntil: "networkidle" });
  return page;
}
async function sendMsg(page, msg) {
  await page.fill("textarea", msg);
  await page.press("textarea", "Enter");
}
async function waitResult(page) {
  await page.waitForSelector('[data-testid="sourcing-process"]', { timeout: 30_000 }).catch(() => {});
  await page.waitForSelector('[data-testid="sourcing-process"]', { state: "detached", timeout: 180_000 });
  await page.waitForTimeout(600);
}

// ── 场景 A：点名找工厂 → 默认严选工厂库 tab
{
  const page = await newChatPage();
  await sendMsg(page, "找做保温杯的工厂，预算到手价 $4 以内，1000个");
  await page.waitForSelector('[data-testid="result-tabs"]', { timeout: 240_000 });
  await waitResult(page).catch(() => {});
  const sel = await page.locator('[data-testid="result-tabs"] [role="tab"][aria-selected="true"]').innerText();
  console.log("[A] 选中 tab =", sel);
  ok("A 找工厂回合默认亮严选工厂库", sel.includes("工厂"));
  await page.screenshot({ path: "/tmp/v138-a-factory-tab.png" });
  await page.close();
}

// ── 场景 B：不提工厂 → 默认 AI优选 tab
{
  const page = await newChatPage();
  await sendMsg(page, "保温杯 1000 个，预算到手价 $4 以内");
  await page.waitForSelector('[data-testid="result-tabs"]', { timeout: 240_000 });
  await waitResult(page).catch(() => {});
  const sel = await page.locator('[data-testid="result-tabs"] [role="tab"][aria-selected="true"]').innerText();
  console.log("[B] 选中 tab =", sel);
  ok("B 不提工厂回合默认亮 AI优选", sel.includes("AI"));
  await page.screenshot({ path: "/tmp/v138-b-offers-tab.png" });
  await page.close();
}

// ── 场景 C：缺数量确认轮不播大卡，开跑真跑轮播且只播一遍
{
  const page = await newChatPage();
  let bigCardWindows = 0; // 大卡出现的连续窗口数
  let bigVisible = false;
  const watcher = setInterval(async () => {
    try {
      const n = await page.locator('[data-testid="sourcing-process"]').count();
      if (n > 0 && !bigVisible) { bigCardWindows++; bigVisible = true; }
      if (n === 0) bigVisible = false;
    } catch { /* 页面导航中忽略 */ }
  }, 250);

  await sendMsg(page, "找做连帽卫衣的工厂，预算到手价 $4 以内");
  await page.waitForSelector('[data-testid="confirm-card"]', { timeout: 120_000 });
  await page.waitForTimeout(500);
  ok("C1 确认卡出现", true);
  ok("C2 确认轮全程未播六步大卡", bigCardWindows === 0);
  ok("C3 确认轮无假完成卡", (await page.locator('[data-testid="process-done"]').count()) === 0);
  await page.screenshot({ path: "/tmp/v138-c1-confirm.png" });

  // 选数量开跑
  await page.locator('[data-testid="confirm-card"] button.rounded-full').nth(1).click();
  await page.locator('[data-testid="confirm-card"] button:not(.rounded-full)').first().click();
  await page.waitForSelector('[data-testid="process-done"]', { timeout: 240_000 });
  await page.waitForTimeout(600);
  clearInterval(watcher);
  console.log("[C] 大卡出现窗口数 =", bigCardWindows);
  ok("C4 开跑真跑轮播了大卡", bigCardWindows >= 1);
  ok("C5 全程大卡只播一遍（确认轮 0 + 开跑轮 1）", bigCardWindows === 1);
  ok("C6 真跑轮挂且只挂一张完成卡", (await page.locator('[data-testid="process-done"]').count()) === 1);
  await page.screenshot({ path: "/tmp/v138-c2-result.png" });
  await page.close();
}

await browser.close();
console.log(`\n==== ${pass} PASS / ${fail} FAIL ====`);
process.exit(fail ? 1 : 0);
