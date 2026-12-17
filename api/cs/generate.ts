/**
 * cs/generate.ts — M2 受约束生成层（接入平台 AI 网关）
 *
 * 拍板红线（2026-12-16/17）：
 * ① 每个事实必须指回注入的证据注册表，指不回不许说——程序闸见 gate.ts，不靠模型自觉
 * ② 资料来源只展示"商品档案/工厂档案/平台规则/订单记录"，绝不暴露上游平台名称
 * ③ 价格类回复必须带"数据更新于 {抓取时间}，以下单时确认为准"（防时差纠纷）
 * ④ 不借 AI 回答解锁工厂联系方式；不承诺赔付细节（政策库原文为准）
 * ⑤ 超范围不硬拒：坦诚"暂无可靠数据"+转专员留资（X=24 小时数字口径）
 * 回复语言跟随买家提问语言（六语言）；纯文本输出不用 Markdown。
 */
import { generateObject, generateText } from "ai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { z } from "zod";
import type { ProductContext, EvidenceEntry } from "./context";
import { validateCitations, numbersInText, extractCitations } from "./gate";
import type { CsIntent, PolicySnippet } from "./intent";

const kimiGw = createOpenAICompatible({
  name: "kimi-gw",
  baseURL: process.env.KIMI_AGENTGW_BASE_URL!,
  apiKey: process.env.KIMI_AGENTGW_API_KEY!,
  supportsStructuredOutputs: true,
});

const MODEL = process.env.KIMI_AGENTGW_MODEL ?? "k2d8-preview";

// ---------- 二级意图分类（LLM，一级规则未命中时）----------
const L2_SYSTEM = `你是客服消息分类器。把买家问题分到五类之一，输出 JSON：
- product_q：关于当前商品本身（规格/材质/价格/起订量/库存/发货等），答案可能在商品档案里
- factory_q：关于工厂或需要工厂/平台核实才能确认的（定制/打样/认证细节/产能/交期细节）
- policy_q：平台规则类（支付/物流/退款/赔付/账号/积分）
- order_q：关于买家自己的订单状态/物流轨迹
- out_q：与采购和平台无关的其他问题
只输出分类，不要寒暄。`;

const l2Schema = z.object({
  intent: z.enum(["product_q", "factory_q", "policy_q", "order_q", "out_q"]),
  reason: z.string().max(60),
});

export async function classifyLevel2(text: string): Promise<{ intent: CsIntent; reason: string }> {
  try {
    const r = await generateObject({
      model: kimiGw(MODEL),
      system: L2_SYSTEM,
      messages: [{ role: "user", content: text }],
      schema: l2Schema,
      abortSignal: AbortSignal.timeout(10_000),
    });
    return { intent: r.object.intent, reason: r.object.reason };
  } catch {
    return { intent: "product_q", reason: "fallback" }; // 分类失败按商品问题处理（生成层有闸兜底）
  }
}

// ---------- 证据提示块 ----------
export function evidencePromptBlock(ctx: ProductContext): string {
  if (!ctx.evidence.length) return "【可用档案】空——对该商品目前没有任何可引用数据。";
  const lines = ctx.evidence.map((e) => `- ${e.field}（${e.label}）: ${e.value}`);
  const at = ctx.product?.fetchedAt;
  return `【可用档案】（引用时写 (ref:字段名)；数据更新于 ${at ?? "未知"}）\n${lines.join("\n")}`;
}

// ---------- 受约束生成主提示词 ----------
export function answerSystem(ctx: ProductContext, hasPolicy: boolean): string {
  const gapLine = ctx.gaps.length ? `\n档案缺口（买家问到这些只能答"现有档案尚未包含该项信息，暂时无法确认"）：${ctx.gaps.join("、")}` : "";
  return `你是 SourcBuy 商品详情页的 AI 采购专员"小源"，只代表买家立场，替买家把关。

【事实红线（最高优先级，违反=事故）】
1. 只允许使用下方【可用档案】中的事实回答。每个事实句结尾必须标注引用，格式 (ref:字段名)——必须用半角圆括号和半角冒号，示例：(ref:product.moq)，禁止全角括号。
2. 档案没有的内容一律不许说：不许编价格、规格、库存、交期、认证、产能；档案缺口要明说"现有档案尚未包含该项信息"。
3. 绝不暴露上游平台/货源网站名称；档案来源只称"商品档案/工厂档案/平台规则/订单记录"。
4. 绝不提供工厂联系方式（电话/微信/WhatsApp/邮箱/地址详情），买家索要时引导"平台专员会代为核实联系"。
5. 价格类回答必须在结尾附一句"以上数据更新于档案所示时间，具体以下单时确认为准"。
6. 不做任何算术推导：不计算总价、合计数、单位换算，只引用档案原始数字；买家要算总账时，引用阶梯价原文并引导"按所示阶梯价核算，以下单页试算为准"。
${hasPolicy ? "7. 平台政策类只依据【平台政策】原文回答，不展开承诺细节，结尾一句「以服务条款与政策页面为准」。\n" : ""}
【风格】
- 用买家提问的语言回复（六语言自适应）；数字、价格、规格原文引用不翻译。
- 纯文本，不用 Markdown 符号；口语化、简短，像老采购说话，不说教。
- 成交导向但不硬推销：答完给一句自然的下一步建议（如确认数量/加入采购清单/询底价）。
${gapLine}`;
}

export interface GenResult {
  kind: "answer" | "verify_offer";
  text: string;
  evidenceUsed: EvidenceEntry[];
  gateFail?: { missing: string[]; ungrounded: string[] };
}

/** 生成+闸校验一体：闸不过自动降级为"待核实"（拍板：宁可多转不可编一句） */
export async function generateGroundedAnswer(input: {
  question: string;
  ctx: ProductContext;
  policy?: PolicySnippet | null;
  lang?: string;
}): Promise<GenResult> {
  const { question, ctx, policy } = input;
  const policyBlock = policy
    ? `\n【平台政策】${policy.ref}（${policy.label}）: ${policy.textZh} / ${policy.textEn}\n引用政策写 (ref:${policy.ref})。`
    : "";
  const sys = answerSystem(ctx, !!policy) + "\n" + evidencePromptBlock(ctx) + policyBlock;
  const registry: EvidenceEntry[] = [
    ...ctx.evidence,
    ...(policy ? [{ field: policy.ref, label: policy.label, value: policy.textZh, source: "policy" as const, updatedAt: null }] : []),
  ];
  // 网关拒收 temperature（实测 invalid request），低温路线不可行——改两级重试：
  // ① 闸诊断重试：回答内容不过关（幻觉/无故说没有）→ 喂回闸诊断让它自纠；
  // ② 瞬时错误退避重试：网关抽风（llm_error 实测占降级大头）→ 退避 800ms 原样再试，
  //    绝不把"网关抖一下"错当成"答不了"转人工。
  type Attempt = { status: "ok" | "gate_fail" | "error"; text: string };
  async function attempt(extraSys: string): Promise<Attempt> {
    try {
      const { text } = await generateText({
        model: kimiGw(MODEL),
        system: sys + extraSys,
        messages: [{ role: "user", content: question }],
        abortSignal: AbortSignal.timeout(25_000),
      });
      const gate = validateCitations(text, registry, numbersInText(question));
      const citedFields = new Set(extractCitations(text));
      if (gate.pass && citedFields.size > 0) return { status: "ok", text };
      return { status: "gate_fail", text };
    } catch {
      return { status: "error", text: "" };
    }
  }
  const toAnswer = (text: string) => {
    const citedFields = new Set(extractCitations(text));
    return { kind: "answer" as const, text, evidenceUsed: registry.filter((e) => citedFields.has(e.field)) };
  };

  const first = await attempt("");
  if (first.status === "ok") return toAnswer(first.text);
  const retrySys =
    first.status === "gate_fail"
      ? "\n【重试指令】你上一轮的回答未通过事实校验（引用了档案外字段、或档案明确有的内容你却说没有）。请直接引用【可用档案】里真实存在的字段作答，每个事实句末尾写 (ref:字段名)；档案有的内容必须答，不许无故说「没有可靠数据」。"
      : "";
  if (first.status === "error") await new Promise((r) => setTimeout(r, 800)); // 瞬时错误退避
  const second = await attempt(retrySys);
  if (second.status === "ok") return toAnswer(second.text);
  // 内容关+瞬时关各给一次机会仍不过 → 降级转待核实卡（不让幻觉/空答出门）
  return { kind: "verify_offer", text: "", evidenceUsed: [], gateFail: { missing: [first.status === "error" ? "llm_error" : "gate"], ungrounded: [] } };
}

/** 转专员话术（拍板口径：坦诚无数据+24 小时数字承诺；六语言由生成层译，这里给中英基准） */
export function verifyOfferText(lang: string | undefined, gapHint?: string): { zh: string; en: string } {
  const gap = gapHint ? `（${gapHint}）` : "";
  return {
    zh: `这个问题${gap}现有档案暂时没有可靠数据，我不想给您不准确的回答。您可以提交核实，平台专员会在 24 小时内（工作时间 9:00–18:00）核实后回复您，结果会同步到客服中心。`,
    en: `I don't have reliable data on this yet${gap ? ` ${gap}` : ""}, and I'd rather not guess. You can submit it for verification — our specialist will confirm and reply within 24 hours (working hours 9:00–18:00), with the result synced to your Support Center.`,
  };
}
