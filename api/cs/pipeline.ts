/**
 * cs/pipeline.ts — M2 对话轮编排（纯函数式，不依赖 DB，便于对抗测试直调）
 * 流程：一级规则 → 二级 LLM → 按意图分流：
 *   product_q → 受约束生成+闸（不过降级待核实卡）
 *   factory_q → 先尝试用档案答（MOQ/代工模式等已在库），答不了 → 待核实卡
 *   policy_q  → 政策库模板直出（确定性，无需生成，零幻觉面）
 *   order_q   → 一期只读：引导关联订单选择卡（前端组件），AI 不执行高风险操作
 *   out_q     → 不硬拒：坦诚+转专员留资（拍板口径）
 */
import type { ProductContext } from "./context";
import { classifyLevel1, matchPolicy, type CsIntent } from "./intent";
import { classifyLevel2, generateGroundedAnswer, verifyOfferText } from "./generate";
import type { EvidenceEntry } from "./context";

/** 平台响应时效（拍板：X=24 小时，工作时间口径）——SLA 数字属平台口径，进依据区，不算编造 */
export const SLA_EVIDENCE: EvidenceEntry = {
  field: "policy.sla",
  label: "专员响应时效",
  value: "24 小时（工作时间 9:00–18:00）",
  source: "policy",
  updatedAt: null,
};

/** 待核实/超范围回复的依据区统一携带 SLA 证据 */
function withSla(payload: CsTurnResult["payload"]): CsTurnResult["payload"] {
  return { ...payload, evidence: [...(payload.evidence ?? []), SLA_EVIDENCE] };
}

export interface CsTurnResult {
  intent: CsIntent;
  route: "l1" | "l2";
  aiText: string;
  payload: {
    evidence?: EvidenceEntry[];
    gaps?: string[];
    /** 待核实卡：前端渲染 提交核实/补充信息 两按钮 */
    verifyCard?: { question: string; gapHint?: string };
    /** 订单选择卡（order_q 一期只读） */
    orderCard?: { mode: "pick_or_single" };
    /** 引导语（如下单 CTA） */
    cta?: "confirm_qty" | "add_list" | "ask_price" | null;
  };
}

export async function runCsTurn(input: {
  question: string;
  ctx: ProductContext;
  lang?: string;
}): Promise<CsTurnResult> {
  const { question, ctx, lang } = input;
  let intent = classifyLevel1(question);
  let route: "l1" | "l2" = "l1";
  if (!intent) {
    const l2 = await classifyLevel2(question);
    intent = l2.intent;
    route = "l2";
  }

  // 商品档案缺失时：商品/工厂类问题一律转核实（物理上无据可答）
  if ((intent === "product_q" || intent === "factory_q") && !ctx.found) {
    const t = verifyOfferText(lang, "商品档案");
    return {
      intent,
      route,
      aiText: lang?.startsWith("zh") ? t.zh : t.en,
      payload: withSla({ verifyCard: { question, gapHint: "商品档案" } }),
    };
  }

  if (intent === "policy_q") {
    const snip = matchPolicy(question);
    if (snip) {
      const text = lang?.startsWith("zh") ? snip.textZh : snip.textEn;
      return {
        intent,
        route,
        aiText: text,
        payload: {
          evidence: [{ field: snip.ref, label: snip.label, value: snip.textZh, source: "policy", updatedAt: null }],
        },
      };
    }
    // 政策库没有的主题 → 生成层走档案+无政策（闸兜底）
  }

  if (intent === "order_q") {
    return {
      intent,
      route,
      aiText: lang?.startsWith("zh")
        ? "我帮您查订单。请先在下方选择要查询的订单；涉及改地址、退款等操作，我会为您转接专员办理，聊天里不直接操作，保障您的订单安全。"
        : "Let me check your order. Please pick the order below; for address changes or refunds I'll hand it to our specialist — I don't perform high-risk operations in chat, to keep your orders safe.",
      payload: { orderCard: { mode: "pick_or_single" } },
    };
  }

  if (intent === "out_q") {
    return {
      intent,
      route,
      aiText: lang?.startsWith("zh")
        ? "这个超出了我能解答的采购范畴。如果和您的采购有关，欢迎换个方式问我；也可以留言给专员，24 小时内（工作时间 9:00–18:00）回复您。"
        : "That's beyond what I can help with on sourcing. If it's related to your purchase, feel free to rephrase and ask me; or leave a message for our specialist — reply within 24 hours (working hours 9:00–18:00).",
      payload: withSla({}),
    };
  }

  // product_q / factory_q：受约束生成 + 程序闸
  const r = await generateGroundedAnswer({ question, ctx, lang });
  if (r.kind === "answer") {
    return {
      intent,
      route,
      aiText: r.text,
      payload: { evidence: r.evidenceUsed, gaps: ctx.gaps.length ? ctx.gaps : undefined, cta: "confirm_qty" },
    };
  }
  // 闸降级 → 待核实卡（拍板：不能用生成式回答补齐事实）
  const hint = ctx.gaps[0];
  const t = verifyOfferText(lang, hint);
  return {
    intent,
    route,
    aiText: lang?.startsWith("zh") ? t.zh : t.en,
    payload: { verifyCard: { question, gapHint: hint } },
  };
}
