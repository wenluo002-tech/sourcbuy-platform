/**
 * cs/context.ts — AI 客服上下文装配层（M1）
 *
 * 拍板口径（2026-12-17）：商品绑定式 AI 专员——打开会话即注入该商品全量抓取数据
 * （含未展示字段），不做全库 RAG。每个事实必须落在注入数据内（事实红线），
 * 证据注册表 evidence 供生成层引用、置信闸校验、前端"依据区"展示。
 *
 * 红线：资料来源只展示"商品档案/工厂档案/平台规则/订单记录"平台口径，
 * 绝不暴露上游平台名称；字段缺失本身要可见（"现有档案尚未包含"），禁止编造。
 */
import { getDb } from "../queries/connection";
import { offers, offerPool, factories } from "../../db/schema";
import { eq, like, or } from "drizzle-orm";

/** 证据条目：生成层引用 (ref:field)、置信闸校验、前端依据区展示共用 */
export interface EvidenceEntry {
  field: string; // 引用键，如 product.price_tiers
  label: string; // 展示名，如"价格阶梯"
  value: string; // 字符串化值（数字原文，不换算）
  source: "product" | "factory" | "policy" | "order";
  updatedAt: string | null; // 数据抓取时间（前端展示"更新时间"，价格类必须展示）
}

export interface ProductContext {
  found: boolean;
  offerId: string;
  product: {
    title: string;
    priceMin: string | null;
    priceMax: string | null;
    priceTiers: { minQty: number; price: number }[] | null;
    moq: number | null;
    sales: number | null;
    skus: { specText: string; price: number | null; stock: number | null; weightKg: number | null }[] | null;
    dispatchHours: number | null;
    unitWeightKg: string | null;
    status: string;
    fetchedAt: string | null;
  } | null;
  factory: FactorySummary | null;
  evidence: EvidenceEntry[];
  /** 缺口清单：买家常问但档案没有的字段——AI 只能答"现有档案尚未包含" */
  gaps: string[];
}

export interface FactorySummary {
  memberId: string;
  name: string; // 注意：买家侧展示需过 maskFactory（权益锁），此处为 AI 内部数据
  location: string | null;
  years: string | null;
  tier: string | null;
  score: string | null;
  cert: string | null;
  employeeCount: number | null;
  areaSqm: number | null;
  oemMode: string | null;
  productionType: string | null;
  deepInspected: boolean | null;
  replyRate: string | null;
  repurchaseRate: string | null;
  near90dSales: string | null;
  productCount: number | null;
}

function fmtDate(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString().slice(0, 19).replace("T", " ") : String(d);
}

/** 从 offers 行装配商品证据（纯函数，可单测） */
export function productEvidence(row: {
  title: string;
  priceMin: string | null;
  priceMax: string | null;
  priceTiers: { minQty: number; price: number }[] | null;
  moq: number | null;
  sales: number | null;
  skus: { specText: string; price: number | null; stock: number | null; weightKg: number | null }[] | null;
  dispatchHours: number | null;
  unitWeightKg: string | null;
  status: string;
  fetchedAt: string | null;
}): { evidence: EvidenceEntry[]; gaps: string[] } {
  const ev: EvidenceEntry[] = [];
  const gaps: string[] = [];
  const at = row.fetchedAt;
  const push = (field: string, label: string, value: string) =>
    ev.push({ field, label, value, source: "product", updatedAt: at });

  if (row.priceTiers?.length) {
    push(
      "product.price_tiers",
      "价格阶梯",
      row.priceTiers.map((t) => `≥${t.minQty}件 ¥${t.price}`).join("；")
    );
  } else if (row.priceMin != null) {
    push("product.price_range", "价格区间", `¥${row.priceMin}${row.priceMax && row.priceMax !== row.priceMin ? `–¥${row.priceMax}` : ""}`);
  } else {
    gaps.push("价格");
  }
  if (row.moq != null) push("product.moq", "起订量", `${row.moq} 件`);
  else gaps.push("起订量");
  if (row.sales != null) push("product.sales", "累计销量", `${row.sales}`);
  if (row.skus?.length) {
    push(
      "product.skus",
      "规格与库存",
      row.skus
        .slice(0, 20)
        .map((s) => `${s.specText}${s.price != null ? ` ¥${s.price}` : ""}${s.stock != null ? `（库存${s.stock}）` : ""}`)
        .join("；")
    );
  } else {
    gaps.push("规格明细");
  }
  if (row.dispatchHours != null) push("product.dispatch_hours", "承诺发货时效", `${row.dispatchHours} 小时`);
  else gaps.push("发货时效");
  if (row.unitWeightKg != null) push("product.unit_weight", "单件重量", `${row.unitWeightKg} kg`);
  push("product.status", "在售状态", row.status === "active" ? "在售" : "已下架/未知");
  return { evidence: ev, gaps };
}

/** 从 factories 行装配工厂证据（纯函数，可单测） */
export function factoryEvidence(f: FactorySummary): EvidenceEntry[] {
  const ev: EvidenceEntry[] = [];
  const push = (field: string, label: string, value: string | null | undefined) => {
    if (value != null && value !== "") ev.push({ field, label, value: String(value), source: "factory", updatedAt: null });
  };
  push("factory.tier", "严选等级", f.tier);
  push("factory.score", "严选评分", f.score);
  push("factory.location", "所在地", f.location);
  push("factory.years", "经营年限", f.years != null ? `${f.years} 年` : null);
  push("factory.cert", "认证", f.cert);
  push("factory.employees", "员工规模", f.employeeCount != null ? `${f.employeeCount} 人` : null);
  push("factory.area", "厂房面积", f.areaSqm != null ? `${f.areaSqm} ㎡` : null);
  push("factory.oem_mode", "代工模式", f.oemMode);
  push("factory.production_type", "生产类型", f.productionType);
  push("factory.deep_inspected", "深度验厂", f.deepInspected ? "已通过深度验厂" : null);
  push("factory.reply_rate", "响应率", f.replyRate != null ? `${f.replyRate}%` : null);
  push("factory.repurchase_rate", "复购率", f.repurchaseRate != null ? `${f.repurchaseRate}%` : null);
  push("factory.near90d_sales", "近90天销量", f.near90dSales); // 原样字符串，绝不换算（既有口径）
  return ev;
}

/** 装配商品上下文：offers 主表 + 工厂 join（memberId → sellerLoginId → sellerUserId 前缀兜底） */
export async function buildProductContext(offerId: string): Promise<ProductContext> {
  const db = getDb();
  const [offer] = await db.select().from(offers).where(eq(offers.offerId, offerId)).limit(1);
  if (!offer) return { found: false, offerId, product: null, factory: null, evidence: [], gaps: ["商品档案"] };

  const product = {
    title: offer.title,
    priceMin: offer.priceMin,
    priceMax: offer.priceMax,
    priceTiers: offer.priceTiers,
    moq: offer.moq,
    sales: offer.sales,
    skus: offer.skus?.map((s) => ({ specText: s.specText, price: s.price, stock: s.stock, weightKg: s.weightKg })) ?? null,
    dispatchHours: offer.dispatchHours,
    unitWeightKg: offer.unitWeightKg,
    status: offer.status,
    fetchedAt: fmtDate(offer.fetchedAt),
  };
  const { evidence, gaps } = productEvidence(product);

  // 工厂 join：三键兜底（与 offer_pool 同口径）
  let factoryRow: typeof factories.$inferSelect | undefined;
  if (offer.memberId) {
    [factoryRow] = await db.select().from(factories).where(eq(factories.memberId, offer.memberId)).limit(1);
  }
  if (!factoryRow && offer.sellerLoginId) {
    [factoryRow] = await db.select().from(factories).where(eq(factories.memberId, offer.sellerLoginId)).limit(1);
  }
  if (!factoryRow) {
    const [pool] = await db.select().from(offerPool).where(eq(offerPool.offerId, offerId)).limit(1);
    if (pool?.sellerUserId) {
      [factoryRow] = await db
        .select()
        .from(factories)
        .where(like(factories.memberId, `b2b-${pool.sellerUserId}%`))
        .limit(1);
    }
  }

  let factory: FactorySummary | null = null;
  if (factoryRow) {
    factory = {
      memberId: factoryRow.memberId,
      name: factoryRow.name,
      location: [factoryRow.province, factoryRow.city].filter(Boolean).join(" ") || factoryRow.location,
      years: factoryRow.years,
      tier: factoryRow.tier,
      score: factoryRow.score,
      cert: factoryRow.cert,
      employeeCount: factoryRow.employeeCount,
      areaSqm: factoryRow.areaSqm,
      oemMode: factoryRow.oemMode,
      productionType: factoryRow.productionType,
      deepInspected: factoryRow.deepInspected,
      replyRate: factoryRow.replyRate,
      repurchaseRate: factoryRow.repurchaseRate,
      near90dSales: factoryRow.near90dSales,
      productCount: factoryRow.productCount,
    };
    evidence.push(...factoryEvidence(factory));
  } else {
    gaps.push("工厂档案");
  }

  return { found: true, offerId, product, factory, evidence, gaps };
}

/** 猜你想问：只生成有数据支撑的问题（拍板：不许生成答不了的问题胶囊） */
export function suggestQuestions(ctx: ProductContext): { key: string; question: string }[] {
  if (!ctx.found || !ctx.product) return [];
  const out: { key: string; question: string }[] = [];
  const has = (f: string) => ctx.evidence.some((e) => e.field === f);
  if (has("product.price_tiers") || has("product.price_range")) out.push({ key: "price", question: "这个商品多少钱？" });
  if (has("product.moq")) out.push({ key: "moq", question: "起订量是多少？" });
  if (has("factory.oem_mode") || has("factory.production_type")) out.push({ key: "custom", question: "可以定制吗？" });
  if (ctx.factory) out.push({ key: "factory", question: "工厂资质怎么样？" });
  return out.slice(0, 4);
}
