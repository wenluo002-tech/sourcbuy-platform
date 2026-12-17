/**
 * dataGate.ts — 闸 1：数据出口闸（机制层，2026-12-17 罗总拍板"建机制"）
 * 病灶：¥0.92 羽绒服出厂价被当"硬证据"抛给买家——脏数据（配件/瑕疵链接/单位错位）
 *        从货源池直通话术与卡片，全平台可信度崩点。
 * 两层防线（文哥 P0-1 评审口径）：
 *   ① 常识阈值【拦截】：类目物理下限注册表——成衣不可能 ¥0.43，不管分布说什么直接拦；
 *      未注册类目回退通用物理约束（DEFAULT_FLOOR），新品类零维护接入。
 *   ② 统计检测【只告警，不拦截】：同品类价格分布 IQR/分位——样本 <8 冷启动跳过
 *      （3 家厂的中位数无意义）；上线攒样本，切换拦截需显式改 STATS_MODE。
 * 维护原则：只写"物理不可能"的底线，不写市场判断——宁漏勿杀（误杀真工厂比脏数据更贵）。
 */

export interface GateWarn {
  kind: "floor" | "stats";
  detail: string;
}

/** 类目常识阈值（¥，出厂价物理下限）：正则命中商品文本即取对应下限，先命中先生效 */
const CATEGORY_PRICE_FLOOR: [RegExp, number][] = [
  [/羽绒服|down\s*jacket|parka|puffer/i, 30],
  [/棉服|棉衣|棉袄|padded\s*jacket|cotton[-\s]padded/i, 15],
  [/大衣|风衣|wool\s*coat|overcoat|trench/i, 20],
  [/外套|夹克|卫衣|西装|jacket|coat|hoodie|blazer/i, 8],
  [/毛衣|针织|sweater|cardigan|knit/i, 5],
  [/裤|牛仔裤|pants|jeans|trousers/i, 5],
  [/鞋|靴|sneaker|shoes?|boots?|loafer/i, 5],
  [/包|背包|手提|行李箱|bag|backpack|handbag|luggage|suitcase/i, 3],
  [/手机|平板|笔记本|耳机|音箱|phone|tablet|laptop|earphone|headphone|speaker/i, 10],
  [/手表|watch/i, 5],
  [/家具|沙发|床|桌椅|furniture|sofa|desk|mattress/i, 30],
  [/家电|冰箱|洗衣机|空调|电视|refrigerator|washer|air\s*conditioner|television|tv\b/i, 50],
  [/玩具|toy/i, 1],
  [/T恤|t-?shirt|衬衫|shirt/i, 2],
];

/** 通用物理约束：成件工业品出厂价不可能低于 ¥1（配件/散料链接混入的兜底防线） */
const DEFAULT_FLOOR = 1;

/** 统计检测模式：warn=只告警（一期口径，攒样本）；block=拦截（切换需评审） */
const STATS_MODE: "warn" | "block" = "warn";
/** 冷启动阈值：样本量低于此不跑统计（文哥 P0-1：样本 3 的中位数无意义） */
const STATS_MIN_SAMPLE = 8;

export function priceFloorFor(categoryText: string): number {
  for (const [re, floor] of CATEGORY_PRICE_FLOOR) {
    if (re.test(categoryText)) return floor;
  }
  return DEFAULT_FLOOR;
}

export interface Priced {
  price: number;
  promotionPrice?: number | null;
  title?: string;
}

export interface GateResult<T extends Priced> {
  kept: T[];
  dropped: T[];
  warns: GateWarn[];
}

/**
 * 常识阈值过滤【拦截层】：生效价（促销价优先）低于类目物理下限的直接剔除。
 * categoryText 用本轮查询关键词/商品标题拼——越具体命中越准。
 */
export function gateByFloor<T extends Priced>(items: T[], categoryText: string): GateResult<T> {
  const floor = priceFloorFor(categoryText);
  const kept: T[] = [];
  const dropped: T[] = [];
  const warns: GateWarn[] = [];
  for (const it of items) {
    const p = it.promotionPrice ?? it.price;
    if (p > 0 && p < floor) {
      dropped.push(it);
      warns.push({ kind: "floor", detail: `¥${p} < 类目下限 ¥${floor}（${(it.title ?? "").slice(0, 40)}）` });
    } else {
      kept.push(it);
    }
  }
  return { kept, dropped, warns };
}

/**
 * 统计异常检测【只告警层】：IQR 口径，样本 <STATS_MIN_SAMPLE 直接跳过（冷启动不判）。
 * 返回告警文案（null=无异常）；STATS_MODE=warn 时绝不拦截。
 */
export function statsCheck(prices: number[], categoryText: string): GateWarn | null {
  const xs = prices.filter((n) => n > 0).sort((a, b) => a - b);
  if (xs.length < STATS_MIN_SAMPLE) return null;
  const q = (p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
  const q1 = q(0.25);
  const q3 = q(0.75);
  const iqr = q3 - q1;
  if (iqr <= 0) return null;
  const lo = q1 - 3 * iqr; // 3×IQR 宽口径：只抓 ¥0.43 级荒谬值，不误伤正常低价款
  const outliers = xs.filter((n) => n < lo);
  if (!outliers.length) return null;
  return {
    kind: "stats",
    detail: `${categoryText.slice(0, 30)} 分布 Q1=¥${q1} IQR=¥${iqr}，${outliers.length} 条低于 ¥${lo.toFixed(2)}（mode=${STATS_MODE}）`,
  };
}

/**
 * 文本内嵌单价校验：话术/卡片要引用单个价格前过一道（linkedOffer 类）。
 * 低于类目下限返回 null（调用方省略价格表述），否则原样返回。
 */
export function priceOrNull(price: number, categoryText: string): number | null {
  return price > 0 && price >= priceFloorFor(categoryText) ? price : null;
}
