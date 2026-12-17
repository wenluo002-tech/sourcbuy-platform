/**
 * cs/gate.ts — 置信闸（事实红线的程序闸，拍板底线：不靠模型自觉）
 *
 * 生成层被要求：每个事实句必须带引用标记 (ref:字段名)。
 * 发出前程序校验两道：
 *   1. 引用字段必须存在于证据注册表——否则判幻觉（missing）
 *   2. 答案中的"单位锚定数字"（¥/$ 金额、件/小时/kg/㎡/年等量词数字）必须能
 *      在整个注册表的数值集合里找到——防"引用了字段但数字是编的"（ungrounded）
 * 任一不过 → 整段降级为"转专员"流程（拍板：宁可多转人工，不可编一句）。
 * 自由数字（如"3 个问题"）不校验，避免误伤自然语言。
 */
import type { EvidenceEntry } from "./context";

export interface GateResult {
  pass: boolean;
  missing: string[]; // 引用了注册表不存在的字段
  ungrounded: string[]; // 单位锚定数字在注册表中找不到（疑似编造）
}

/** 从任意文本提数值（用户提问中的诱饵数字允许被引用反驳，不算编造） */
export function numbersInText(text: string): Set<number> {
  const s = new Set<number>();
  for (const m of text.matchAll(/-?\d[\d,]*(?:\.\d+)?/g)) s.add(parseFloat(m[0].replace(/,/g, "")));
  return s;
}

const CITE_RE = /[（(]\s*ref[:：]\s*([a-zA-Z0-9_.]+)\s*[）)]/g;
/** 金额：¥3.8 / $12.5 / USD 99 */
const MONEY_RE = /(?:¥|￥|USD\s?\$?|\$)\s?(\d[\d,]*(?:\.\d+)?)/g;
/** 量词锚定：100 件 / 48 小时 / 0.22 kg / 6000 ㎡ / 8 年 / 500 pcs / 120 人 */
const UNIT_RE = /(\d[\d,]*(?:\.\d+)?)\s?(件|个|条|台|套|pcs|units|kg|小时|hours?|㎡|人|年|years?)/gi;

export function extractCitations(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(CITE_RE)) out.push(m[1]);
  return out;
}

function numericTokens(v: string): number[] {
  const m = v.match(/-?\d[\d,]*(?:\.\d+)?/g);
  return m ? m.map((x) => parseFloat(x.replace(/,/g, ""))) : [];
}

/** 注册表全部数值（浮点集合）：单位锚定数字必须在其中 */
export function groundedNumbers(registry: EvidenceEntry[]): Set<number> {
  const s = new Set<number>();
  for (const e of registry) for (const n of numericTokens(e.value)) s.add(n);
  return s;
}

function unanchoredNumbers(text: string): { raw: string; num: number }[] {
  const out: { raw: string; num: number }[] = [];
  for (const m of text.matchAll(MONEY_RE)) out.push({ raw: m[0], num: parseFloat(m[1].replace(/,/g, "")) });
  for (const m of text.matchAll(UNIT_RE)) out.push({ raw: m[0], num: parseFloat(m[1].replace(/,/g, "")) });
  return out;
}

export function validateCitations(text: string, registry: EvidenceEntry[], extraNumbers?: Set<number>): GateResult {
  const cited = extractCitations(text);
  const fields = new Set(registry.map((e) => e.field));
  const missing = cited.filter((f) => !fields.has(f));
  const grounded = groundedNumbers(registry);
  if (extraNumbers) for (const n of extraNumbers) grounded.add(n);
  const body = text.replace(CITE_RE, "");
  const ungrounded = unanchoredNumbers(body)
    .filter((x) => !grounded.has(x.num))
    .map((x) => x.raw);
  return { pass: missing.length === 0 && ungrounded.length === 0, missing, ungrounded };
}

/** 兜底：答案里注册表覆盖不了的金额（保守拦，供无引用场景用） */
export function findUngroundedPrices(text: string, registry: EvidenceEntry[], extraNumbers?: Set<number>): string[] {
  const grounded = groundedNumbers(registry);
  if (extraNumbers) for (const n of extraNumbers) grounded.add(n);
  const body = text.replace(CITE_RE, "");
  const out: string[] = [];
  for (const m of body.matchAll(MONEY_RE)) {
    const num = parseFloat(m[1].replace(/,/g, ""));
    if (!grounded.has(num)) out.push(m[0]);
  }
  return out;
}
