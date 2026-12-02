// ═══ 权益锁（2026-11-07 罗总授权）：首单付款后解锁完整工厂档案 ═══
// 未解锁访客：厂名→确定性代号「严选工厂 No.XXXX」，memberId/home/sellerUserId 等可反查身份的字段一律抽空；
// 地区/分层/评分/年限照常展示（不构成身份泄露，且是买家筛选所需）。
// 解锁判定：存在已付款订单（状态进入 sourcing 及以后；pending_payment 是未付款，不解锁）。
// 纪律：mask 只做减法（替换/抽空），绝不编造字段；代号由 id 确定性生成，同一厂永远同一代号。
import { getDb } from "../queries/connection";
import { sql } from "drizzle-orm";
import { PAID_STATUSES } from "../../contracts/orderFlow";

export async function isUnlockedBuyer(userId: number | null | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    const db = getDb();
    // 已付款状态从 ORDER_FLOW 派生（sourcing 及以后全部主态，2026-11-09 状态机扩展后不再硬编码清单）
    const [r]: any = await db.execute(
      sql`SELECT 1 FROM orders WHERE user_id = ${userId} AND status IN (${sql.join(
        PAID_STATUSES.map((s) => sql`${s}`),
        sql`, `
      )}) LIMIT 1`
    );
    return Array.isArray(r) && r.length > 0;
  } catch {
    return false; // 解锁判定挂了按未解锁处理，不挡公共接口
  }
}

// ═══ 上游平台品牌名前台禁露（contracts/copy.ts FORBIDDEN_TERMS 红线的数据出口双保险）═══
// 库内已清洗（V120 清 3,810 处残留），此防线兜底：将来采集/同步再带回来也漏不到买家端。
// 只做替换/删除，不改语义；对 null/undefined 原样放行。
export function sanitizeUpstreamText<T extends string | null | undefined>(s: T, opts?: { keepTerminalPunctuation?: boolean }): T {
  if (s == null) return s;
  let out = s
    .replace(/1688\s*超级工厂/g, "平台超级工厂")
    .replace(/1688\s*金牌制造榜/g, "金牌制造榜")
    .replace(/阿里巴巴(?:集团|批发网)?/g, "")
    .replace(/1688|alibaba|天下工厂|TXGC/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/([，。、；：])\s*([，。、；：])/g, "$1")
    .replace(/^[，。、；：\s]+/g, "");
  // V124 推荐语由平台实时生成，句末标点属文案完整性；其他字段仍按旧纪律去掉悬空收尾符号。
  if (!opts?.keepTerminalPunctuation) out = out.replace(/[，。、；：\s]+$/g, "");
  return out.trim() as T;
}

export function maskedFactoryName(id: number | string | bigint): string {
  const n = Number(id);
  return `严选工厂 No.${String(Number.isFinite(n) ? n : 0).padStart(4, "0")}`;
}

type AnyFactory = Record<string, any> & { id?: number | bigint; name?: string | null };

/** 工厂行遮罩：未解锁时厂名换代号、身份字段抽空、masked=true（前端据此显示解锁提示）。
    上游品牌名清洗与解锁状态无关——买家可见处永不露上游平台名（V120 双保险）。 */
export function maskFactory<T extends AnyFactory>(f: T, unlocked: boolean): T & { masked: boolean };
export function maskFactory<T extends AnyFactory>(f: T | null | undefined, unlocked: boolean): (T & { masked: boolean }) | null;
export function maskFactory(f: any, unlocked: boolean): any {
  if (!f) return null;
  const clean = {
    ...f,
    review: sanitizeUpstreamText(f.review, { keepTerminalPunctuation: true }),
    cert: sanitizeUpstreamText(f.cert),
    certNote: sanitizeUpstreamText(f.certNote),
    medal: sanitizeUpstreamText(f.medal),
    serviceCapability: sanitizeUpstreamText(f.serviceCapability),
    tags: Array.isArray(f.tags) ? f.tags.map((x: any) => sanitizeUpstreamText(x)).filter(Boolean) : f.tags,
  };
  if (unlocked) return { ...clean, masked: false };
  return {
    ...clean,
    name: maskedFactoryName(f.id ?? 0),
    memberId: null,
    member_id: null,
    sellerUserId: null,
    seller_user_id: null,
    home: null,
    masked: true,
  };
}

/** 商品/报价遮罩：上游店铺名与卖家身份键未解锁一律抽空（shopName/sellerName/memberId/sellerLoginId） */
export function maskOffer<T extends Record<string, any>>(o: T | null | undefined, unlocked: boolean): T | null {
  if (!o) return null;
  if (unlocked) return o;
  const out = { ...o };
  for (const k of ["shopName", "sellerName", "memberId", "sellerLoginId", "sellerUserId"]) {
    if (k in out) (out as any)[k] = null;
  }
  return out;
}
