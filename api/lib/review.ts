// ═══ 工厂推荐语动态生成（V123，2026-12-02 罗总拍板：推荐语与字段严重不符、全面整改）═══
// 根因：review 列是上线前一次性批量快照，11 月字段经深采修正后文案冻结在旧值（50% 工厂漂移、评分 99% 漂移）。
// 根治：买家可见的推荐语不再读快照，一律由当前字段实时组装——字段更新即文案更新，机制上消灭漂移。
// 文案纪律：只陈述真实数据、只挑真实强项夸，绝不新增承诺性内容；缺数据维度直接跳过（绝不吐 "0㎡"）。
import { getDb } from "../queries/connection";
import { sql } from "drizzle-orm";

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function countImageGroups(images: unknown): number {
  if (!images || typeof images !== "object") return 0;
  let n = 0;
  for (const v of Object.values(images as Record<string, unknown>)) {
    if (Array.isArray(v) && v.some((u) => typeof u === "string" && /^https?:\/\//.test(u))) n++;
  }
  return n;
}

/** 全库回头率中位数（"同行中位"卖点：实时口径，缓存 1h——字段大改后一小时内自动跟上） */
let medianCache: { v: number | null; ts: number } = { v: null, ts: 0 };
export async function getRepurchaseMedian(): Promise<number | null> {
  if (Date.now() - medianCache.ts < 3600_000) return medianCache.v;
  try {
    const db = getDb();
    const [rows]: any = await db.execute(
      sql`SELECT repurchase_rate FROM factories
          WHERE dup_of IS NULL AND is_trader = 0 AND repurchase_rate IS NOT NULL
          ORDER BY repurchase_rate`
    );
    const vals = (rows as any[]).map((r) => Number(r.repurchase_rate)).filter((v) => Number.isFinite(v));
    const n = vals.length;
    const med = n === 0 ? null : n % 2 ? vals[(n - 1) / 2] : Math.round(((vals[n / 2 - 1] + vals[n / 2]) / 2) * 10) / 10;
    medianCache = { v: med, ts: Date.now() };
    return med;
  } catch {
    return medianCache.v; // 查询挂了用旧缓存，不挡主流程
  }
}

/** 从当前字段实时组装推荐语。返回 null=无足够数据可写（前端回落不展示该段）。 */
export function buildReview(f: Record<string, any>, medianRep: number | null): string | null {
  // location 是短城市名（"东莞"）、city 带"市"（"东莞市"）——沿用原快照短名风格
  // DECIMAL 列（67.7/12.0 等）展示统一取整——JS 模板直出会带小数（"回头率 67.7%"）
  const city = (f.location as string) || (f.city as string) || "";
  const areaRaw = num(f.area_sqm ?? f.areaSqm);
  const empRaw = num(f.employee_count ?? f.employeeCount);
  const yearsRaw = num(f.years);
  const replyRaw = num(f.reply_rate ?? f.replyRate);
  const repRaw = num(f.repurchase_rate ?? f.repurchaseRate);
  const score = num(f.score);
  const area = areaRaw != null ? Math.round(areaRaw) : null;
  const emp = empRaw != null ? Math.round(empRaw) : null;
  const years = yearsRaw != null ? Math.round(yearsRaw) : null;
  const reply = replyRaw != null ? Math.round(replyRaw) : null;
  const rep = repRaw != null ? Math.round(repRaw) : null;
  const cert = typeof f.cert === "string" && f.cert.trim() ? f.cert.trim() : null;
  const imgGroups = countImageGroups(f.images);

  if (!city && area == null && emp == null && years == null) return null;

  // 规模定性按当前值分档——定性词漂移（"精悍型小厂"实际 352 人）同根修复
  const scaleWord = emp == null ? "工厂" : emp < 50 ? "精简型小厂" : emp < 200 ? "中型工厂" : "规模型工厂";
  const sizeParts: string[] = [];
  if (area != null && area > 0) sizeParts.push(`${Math.round(area)}㎡`);
  if (emp != null && emp > 0) sizeParts.push(`${emp} 人`);
  const head = `${city}${sizeParts.length ? `${sizeParts.join("、")}的${scaleWord}` : scaleWord}`;

  const yearsSentence =
    years == null ? "" : years >= 10 ? `扎根行业 ${years} 年的老厂` : years >= 5 ? `稳定经营 ${years} 年` : `经营 ${years} 年`;

  // 强项池：只挑真实强项夸，最多两条；"高于同行中位"只在真高于时才说（46%<53% 的自相矛盾同根修复）
  const strengths: { text: string; comment: string }[] = [];
  if (rep != null && medianRep != null && rep >= medianRep + 10)
    strengths.push({ text: `老客户回头率 ${rep}%，高于同行中位 ${medianRep}%`, comment: "复购表现扎实，客户满意度经得起验证" });
  if (reply != null && reply >= 85 && strengths.length < 2)
    strengths.push({ text: `询盘回复率 ${reply}%，沟通几乎不拖沓`, comment: "响应快，对接顺畅" });
  if (area != null && area >= 3000 && strengths.length < 2)
    strengths.push({ text: `${Math.round(area)}㎡ 自有厂房，产能有底`, comment: "规模化交付能力看得见" });
  if (cert && strengths.length < 2)
    strengths.push({ text: `${cert} 认证在手`, comment: "资质经得起查" });

  const strengthText = strengths.slice(0, 2).map((s) => s.text).join("，");
  const comment = strengths.length > 0 ? strengths[0].comment : "各项数据已入库，可先远程验厂再决定";

  const scoreSentence = score != null ? `严选评分 ${Math.round(score * 10) / 10}` : "";
  const imgSentence =
    imgGroups >= 3 ? "大门、车间、设备、仓库实拍齐全，可远程初步验厂" : imgGroups >= 1 ? "有工厂实拍图，可远程初步验厂" : "";

  const body = [head, yearsSentence, strengthText].filter(Boolean).join("，");
  const tail = [scoreSentence, imgSentence].filter(Boolean).join("；");
  return `${body}——${comment}${tail ? `。${tail}` : ""}。建议先小批量试单验证品质与交期，再逐步放量`;
}
