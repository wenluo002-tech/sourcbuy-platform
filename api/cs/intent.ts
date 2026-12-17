/**
 * cs/intent.ts — 意图路由第一层（规则，0 成本）
 *
 * 一级规则先拦高确定性意图；返回 null 的走二级小模型分类（M2 接入）。
 * 拍板口径：factory_q（需工厂确认）不直接转人工——能答先答，真答不了才转留资。
 * 多语言：一期规则覆盖 zh/en 高频词，es/fr/pt/ka 由二级模型兜底。
 */
export type CsIntent = "product_q" | "policy_q" | "factory_q" | "order_q" | "out_q";

const FACTORY_CONFIRM_RE =
  /定制|定做|订制|贴牌|印(logo|刷|字)|OEM|ODM|OBM|现货|库存够|有货吗|几天发|多久发|交期|交货期|样品|打样|customi[sz]e|custom|private label|in stock|lead time|sample/i;

const POLICY_RE =
  /退款|退货|退单|取消订单|物流|运费|邮费|快递|清关|关税|支付|付款|发票|账号|密码|积分|优惠券|靠谱|可信|保证|骗|refund|return|cancel|shipping|freight|delivery|customs|tariff|payment|\bpay(?:ing|ment)?\b|\bpaid\b|invoice|account|password|coupon|points|trust|safe|reliable|scam|guarantee/i;

const ORDER_RE =
  /我的(订单|货|包裹)|货到哪|订单号|运单|包裹|签收|发货了吗|到哪了|我(要|想)(退款|退货)|帮我退|my order|where.{0,20}(order|package|parcel)|tracking|order status|shipment|cancel my order|i want a refund/i;

/** 一级规则：命中即返回，优先级 order > factory > policy（订单语境最具体） */
export function classifyLevel1(text: string): CsIntent | null {
  const t = text.trim();
  if (!t) return null;
  if (ORDER_RE.test(t)) return "order_q";
  if (FACTORY_CONFIRM_RE.test(t)) return "factory_q";
  if (POLICY_RE.test(t)) return "policy_q";
  return null;
}

/** 平台政策库（policy_q 的依据区来源：只放平台口径，不暴露上游） */
export interface PolicySnippet {
  topic: string;
  keywords: RegExp;
  ref: string; // 引用键 policy.*
  label: string;
  textZh: string;
  textEn: string;
}

export const POLICY_SNIPPETS: PolicySnippet[] = [
  {
    topic: "trust",
    keywords: /靠谱|可信|安全|骗|出问题|保证|100%|trust|safe|reliable|scam|guarantee/i,
    ref: "policy.trust",
    label: "平台保障",
    textZh: "平台不做绝对化承诺，但提供全程订单保障：货款托管、按履约节点结算，货不对板、损坏、丢失由平台先行赔付。以服务条款为准。",
    textEn: "We don't make absolute promises, but every order is protected end-to-end: funds are held in escrow and settled at fulfillment milestones; goods not as described, damaged or lost are compensated first by the platform. Subject to the Terms of Service.",
  },
  {
    topic: "payment",
    keywords: /支付|付款|payment|pay/i,
    ref: "policy.payment",
    label: "支付方式",
    textZh: "平台支持在线支付，订单款由平台托管，确认履约节点后结算，全程订单保障。",
    textEn: "Online payment is supported. Funds are held by the platform and settled at confirmed fulfillment milestones, with full order protection.",
  },
  {
    topic: "compensation",
    keywords: /赔付|赔偿|损坏|丢失|货不对板|compensat|damaged|lost|not as described/i,
    ref: "policy.compensation",
    label: "先行赔付",
    textZh: "货不对板、损坏、丢失、扣件由平台先行赔付，再由平台向责任方追偿。以服务条款与退换货政策为准。",
    textEn: "For goods not as described, damaged, lost or detained, SourcBuy compensates the buyer first, then recovers from the responsible party. Subject to the Terms of Service and Returns Policy.",
  },
  {
    topic: "logistics",
    keywords: /物流|运费|邮费|快递|时效|清关|关税|shipping|freight|delivery|customs|tariff/i,
    ref: "policy.logistics",
    label: "物流与交付",
    textZh: "平台全程代办国内采购与国际运输，物流节点在订单页可追踪。运费按重量与渠道试算，以下单页为准。",
    textEn: "SourcBuy handles domestic sourcing and international shipping end-to-end. Milestones are trackable on the order page. Freight is quoted by weight and channel at checkout.",
  },
  {
    topic: "returns",
    keywords: /退款|退货|退单|refund|return/i,
    ref: "policy.returns",
    label: "退换货政策",
    textZh: "退换货按平台退换货政策办理；已付款订单的取消需平台审核，退款原路退回。",
    textEn: "Returns follow the platform Returns Policy. Cancellations of paid orders require platform review; refunds go back via the original payment method.",
  },
];

export function matchPolicy(text: string): PolicySnippet | null {
  for (const p of POLICY_SNIPPETS) if (p.keywords.test(text)) return p;
  return null;
}
