// ═══ AQL 抽样判定内核（QC-M1，2026-12-04 罗总拍板需求冻结）═══
// 标准：ANSI/ISO 2859-1 Table II-A（单次抽样·正常检验·一般检验水平 II）
// 本文件是 Ac/Re 判定表的全站唯一事实源。
// 修正记录：交接文档 v2.0 §7.2 字码表 Ac/Re 自 D–J 段整体右错一档（共 10 格），
//   已按 ISO 2859-1 II-A 修正——D(0/1,0/1)、E(0/1,1/2)、F(0/1,1/2)、
//   G(1/2,2/3)、H(1/2,3/4)、J(2/3,5/6)。文档样例（批量500、major 2 判 HOLD）
//   只有按修正值才自洽。
// 判定口径（文档 §7.2/§7.3）：致命 AQL=0（发现 1 个即整批拒收）；
//   主要按 AQL 1.0、次要按 AQL 2.5；三类独立计数，任一超限即 HOLD。
// 诚实降级：批量 <2 或 >150,000 超出已校验表范围，抛错走人工，绝不猜。

export type SampleCode =
  | "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "J" | "K" | "L" | "M" | "N";

export interface AcceptReject {
  readonly ac: number; // 接收数（含）
  readonly re: number; // 拒收数（达到即拒）
}

export interface AqlPlan {
  readonly code: SampleCode;
  readonly lotMin: number; // 批量区间下限（含）
  readonly lotMax: number; // 批量区间上限（含）
  readonly n: number;      // 样本量
  readonly major: AcceptReject; // AQL 1.0
  readonly minor: AcceptReject; // AQL 2.5
  // 致命缺陷固定 Ac=0 Re=1，不入表
}

export const AQL_PLANS: readonly AqlPlan[] = [
  { code: "A", lotMin: 2,     lotMax: 8,      n: 2,   major: { ac: 0, re: 1 },  minor: { ac: 0, re: 1 } },
  { code: "B", lotMin: 9,     lotMax: 15,     n: 3,   major: { ac: 0, re: 1 },  minor: { ac: 0, re: 1 } },
  { code: "C", lotMin: 16,    lotMax: 25,     n: 5,   major: { ac: 0, re: 1 },  minor: { ac: 0, re: 1 } },
  { code: "D", lotMin: 26,    lotMax: 50,     n: 8,   major: { ac: 0, re: 1 },  minor: { ac: 0, re: 1 } },
  { code: "E", lotMin: 51,    lotMax: 90,     n: 13,  major: { ac: 0, re: 1 },  minor: { ac: 1, re: 2 } },
  { code: "F", lotMin: 91,    lotMax: 150,    n: 20,  major: { ac: 0, re: 1 },  minor: { ac: 1, re: 2 } },
  { code: "G", lotMin: 151,   lotMax: 280,    n: 32,  major: { ac: 1, re: 2 },  minor: { ac: 2, re: 3 } },
  { code: "H", lotMin: 281,   lotMax: 500,    n: 50,  major: { ac: 1, re: 2 },  minor: { ac: 3, re: 4 } },
  { code: "J", lotMin: 501,   lotMax: 1200,   n: 80,  major: { ac: 2, re: 3 },  minor: { ac: 5, re: 6 } },
  { code: "K", lotMin: 1201,  lotMax: 3200,   n: 125, major: { ac: 3, re: 4 },  minor: { ac: 7, re: 8 } },
  { code: "L", lotMin: 3201,  lotMax: 10000,  n: 200, major: { ac: 5, re: 6 },  minor: { ac: 10, re: 11 } },
  { code: "M", lotMin: 10001, lotMax: 35000,  n: 315, major: { ac: 7, re: 8 },  minor: { ac: 14, re: 15 } },
  { code: "N", lotMin: 35001, lotMax: 150000, n: 500, major: { ac: 10, re: 11 }, minor: { ac: 21, re: 22 } },
];

// 质检环节枚举：交接文档示例（pre_dispatch）与注释（factory_exit）原本矛盾，
// 统一为 pre_dispatch | consolidation。对应既有人工体系 InspPhase 1 | 2。
export type QcStage = "pre_dispatch" | "consolidation";
export const STAGE_TO_PHASE: Record<QcStage, 1 | 2> = {
  pre_dispatch: 1,
  consolidation: 2,
};

export const MAX_VERIFIED_LOT = 150000;

/** 按批量取抽样方案；越界抛错（诚实降级走人工，绝不猜） */
export function aqlPlanFor(lotSize: number): AqlPlan {
  if (!Number.isInteger(lotSize) || lotSize < 2 || lotSize > MAX_VERIFIED_LOT) {
    throw new RangeError(`批量 ${lotSize} 超出 AQL 已校验范围（2–${MAX_VERIFIED_LOT}），须人工核定抽样方案`);
  }
  for (const p of AQL_PLANS) {
    if (lotSize >= p.lotMin && lotSize <= p.lotMax) return p;
  }
  throw new RangeError(`批量 ${lotSize} 未命中任何字码段（表内部错误）`);
}

export interface QcDefectCounts {
  readonly critical: number;
  readonly major: number;
  readonly minor: number;
}

export type QcVerdict = "PASS" | "HOLD";
export type ExceededClass = "critical" | "major" | "minor";

export interface QcJudgement {
  readonly lotSize: number;
  readonly code: SampleCode;
  readonly n: number;
  readonly counts: QcDefectCounts;
  readonly limits: { critical: AcceptReject; major: AcceptReject; minor: AcceptReject };
  readonly exceeded: readonly ExceededClass[]; // 超限的缺陷类（空数组=全部在限内）
  readonly verdict: QcVerdict;
}

/**
 * 按 ISO 2859-1 II-A 判定 PASS/HOLD。
 * counts 为样本中三类缺陷的实际计数（defects 条目的 count 字段汇总，契约修正①）。
 */
export function judgeAql(lotSize: number, counts: QcDefectCounts): QcJudgement {
  const plan = aqlPlanFor(lotSize);
  const criticalLimit: AcceptReject = { ac: 0, re: 1 };
  const exceeded: ExceededClass[] = [];
  if (counts.critical >= criticalLimit.re) exceeded.push("critical");
  if (counts.major >= plan.major.re) exceeded.push("major");
  if (counts.minor >= plan.minor.re) exceeded.push("minor");
  return {
    lotSize,
    code: plan.code,
    n: plan.n,
    counts,
    limits: { critical: criticalLimit, major: plan.major, minor: plan.minor },
    exceeded,
    verdict: exceeded.length === 0 ? "PASS" : "HOLD",
  };
}
