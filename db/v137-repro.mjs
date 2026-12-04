/* V137 回归：AI 对话页「假完成卡」修复验证（罗总 12-04 三连反馈）
   场景：发「找做连帽卫衣的工厂，预算到手价 $4 以内」→ 缺数量出确认卡（路径 B）
   断言 1（修复点）：确认卡轮不得挂「已完成 6 步采购分析」假完成卡（process-done 数=0）
   断言 2：选数量点「开跑」→ 真寻源轮挂且只挂一张完成卡（process-done 数=1）
   断言 3：开跑轮不再重复弹确认卡（confirm-card 数=0，确认卡变 doneSummary 小字）
   断言 4：开跑轮有真实回复内容（reply 气泡非空）
   用法：本地 :3000 起好后 node db/v137-repro.mjs */
import { chromium } from "playwright-core";

const BASE = process.env.V137_BASE ?? "http://127.0.0.1:3000";
const MSG = "找做连帽卫衣的工厂，预算到手价 $4 以内";

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "zh-CN" });
const fail = [];
const ok = (name, cond) => { console.log(`${cond ? "PASS" : "FAIL"} ${name}`); if (!cond) fail.push(name); };

await page.goto(`${BASE}/buyer`, { waitUntil: "networkidle" });

// 发第一条需求（hero 态输入框）
await page.fill("textarea", MSG);
await page.press("textarea", "Enter");

// 等确认卡出现（路径 B：缺数量）
await page.waitForSelector('[data-testid="confirm-card"]', { timeout: 120_000 });
await page.waitForTimeout(800);
const t1 = {
  confirmCard: await page.locator('[data-testid="confirm-card"]').count(),
  processDone: await page.locator('[data-testid="process-done"]').count(),
};
console.log("[T1]", JSON.stringify(t1));
await page.screenshot({ path: "/tmp/v137-fixed-t1.png", fullPage: false });
ok("T1 确认卡出现", t1.confirmCard === 1);
ok("T1 确认轮不挂假完成卡", t1.processDone === 0);

// 选数量（第二个胶囊=100–500 件）→ 开跑（卡内唯一非胶囊按钮）。语言无关选择器
await page.locator('[data-testid="confirm-card"] button.rounded-full').nth(1).click();
await page.locator('[data-testid="confirm-card"] button:not(.rounded-full)').first().click();

// 等真寻源轮跑完：等 sourcing-process 出现再消失（loading 结束）
await page.waitForSelector('[data-testid="sourcing-process"]', { timeout: 30_000 }).catch(() => {});
await page.waitForSelector('[data-testid="sourcing-process"]', { state: "detached", timeout: 180_000 });
await page.waitForTimeout(800);

const t2 = {
  confirmCard: await page.locator('[data-testid="confirm-card"]').count(),
  processDone: await page.locator('[data-testid="process-done"]').count(),
};
// 最后一条 assistant 回合的文本量（有真实回复）
const lastAssistant = await page.locator(".space-y-6 > .space-y-3").last().innerText().catch(() => "");
console.log("[T2]", JSON.stringify(t2));
await page.screenshot({ path: "/tmp/v137-fixed-t2.png", fullPage: false });
ok("T2 开跑轮不重复弹确认卡", t2.confirmCard === 0);
ok("T2 真寻源轮挂且只挂一张完成卡", t2.processDone === 1);
ok("T2 开跑轮有真实回复内容", lastAssistant.length > 50);

await browser.close();
console.log(fail.length ? `\n${fail.length} 项 FAIL` : "\n全部 PASS");
process.exit(fail.length ? 1 : 0);
