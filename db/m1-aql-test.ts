// QC-M1 判定内核自测（2026-12-04）
// 覆盖：AQL 字码边界批量逐格、PASS/HOLD 判定、文档样例回放、诚实降级越界、缺陷词典完整性。
// 跑法：npx tsx db/m1-aql-test.ts
import { aqlPlanFor, judgeAql, MAX_VERIFIED_LOT, STAGE_TO_PHASE, type SampleCode } from "../contracts/aql";
import { DEFECT_DICT_V1, defectByKey, type DefectCategory } from "../contracts/qcDefectDict";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`PASS  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}  ${detail}`); }
}

// ── 1. 字码边界批量逐格（文档任务清单验收口径：8/9/50/51/500/501 等）──
const boundaries: Array<[number, SampleCode, number]> = [
  [2, "A", 2], [8, "A", 2],
  [9, "B", 3], [15, "B", 3],
  [16, "C", 5], [25, "C", 5],
  [26, "D", 8], [50, "D", 8],
  [51, "E", 13], [90, "E", 13],
  [91, "F", 20], [150, "F", 20],
  [151, "G", 32], [280, "G", 32],
  [281, "H", 50], [500, "H", 50],
  [501, "J", 80], [1200, "J", 80],
  [1201, "K", 125], [3200, "K", 125],
  [3201, "L", 200], [10000, "L", 200],
  [10001, "M", 315], [35000, "M", 315],
  [35001, "N", 500], [150000, "N", 500],
];
for (const [lot, code, n] of boundaries) {
  const p = aqlPlanFor(lot);
  check(`批量 ${lot} → 字码 ${code} n=${n}`, p.code === code && p.n === n,
    `实际 ${p.code} n=${p.n}`);
}

// ── 2. 修正值抽查（ISO 2859-1 II-A，文档 D–J 段错 10 格的纠正）──
const ar: Array<[SampleCode, [number, number], [number, number]]> = [
  ["D", [0, 1], [0, 1]], ["E", [0, 1], [1, 2]], ["F", [0, 1], [1, 2]],
  ["G", [1, 2], [2, 3]], ["H", [1, 2], [3, 4]], ["J", [2, 3], [5, 6]],
];
for (const [code, major, minor] of ar) {
  const p = aqlPlanFor({ A: 2, B: 9, C: 16, D: 26, E: 51, F: 91, G: 151, H: 281, J: 501, K: 1201, L: 3201, M: 10001, N: 35001 }[code] as number);
  check(`字码 ${code} 修正值 major ${major} minor ${minor}`,
    p.major.ac === major[0] && p.major.re === major[1] && p.minor.ac === minor[0] && p.minor.re === minor[1],
    `实际 major ${p.major.ac}/${p.major.re} minor ${p.minor.ac}/${p.minor.re}`);
}

// ── 3. 判定逻辑 ──
const jDocSample = judgeAql(500, { critical: 0, major: 2, minor: 5 }); // 文档 8.2 样例回放
check("文档样例回放：批量500 major2 minor5 → HOLD", jDocSample.verdict === "HOLD");
check("文档样例回放：major 与 minor 双超限", jDocSample.exceeded.includes("major") && jDocSample.exceeded.includes("minor"));
check("文档样例回放：n=50 字码 H", jDocSample.n === 50 && jDocSample.code === "H");

check("PASS 边界：批量500 major1 minor3（Ac 上限内）", judgeAql(500, { critical: 0, major: 1, minor: 3 }).verdict === "PASS");
check("致命 1 个即 HOLD（AQL=0）", judgeAql(500, { critical: 1, major: 0, minor: 0 }).verdict === "HOLD");
check("次要超限单独 HOLD：批量500 minor4", judgeAql(500, { critical: 0, major: 0, minor: 4 }).verdict === "HOLD");
check("小批量严格：批量8 minor1 即 HOLD（字码 A，Ac=0）", judgeAql(8, { critical: 0, major: 0, minor: 1 }).verdict === "HOLD");
check("大批量放宽：批量5000 minor10 仍 PASS（字码 L，Ac=10）", judgeAql(5000, { critical: 0, major: 5, minor: 10 }).verdict === "PASS");

// ── 4. 诚实降级：越界批量抛错走人工 ──
let threwLow = false;
let threwHigh = false;
try { aqlPlanFor(1); } catch { threwLow = true; }
try { aqlPlanFor(MAX_VERIFIED_LOT + 1); } catch { threwHigh = true; }
check("批量 1 抛错（不猜）", threwLow);
check(`批量 ${MAX_VERIFIED_LOT + 1} 抛错（超出已校验表，走人工）`, threwHigh);

// ── 5. 缺陷词典完整性 ──
check("词典 30 条", DEFECT_DICT_V1.length === 30, `实际 ${DEFECT_DICT_V1.length}`);
const keys = DEFECT_DICT_V1.map((d) => d.dictKey);
check("dictKey 全部唯一", new Set(keys).size === keys.length);
const cats = new Set<DefectCategory>(DEFECT_DICT_V1.map((d) => d.category));
check("四类齐全", cats.size === 4 && cats.has("packing_mark") && cats.has("label") && cats.has("printing") && cats.has("appearance"));
check("各类条数 8/8/7/7",
  DEFECT_DICT_V1.filter((d) => d.category === "packing_mark").length === 8 &&
  DEFECT_DICT_V1.filter((d) => d.category === "label").length === 8 &&
  DEFECT_DICT_V1.filter((d) => d.category === "printing").length === 7 &&
  DEFECT_DICT_V1.filter((d) => d.category === "appearance").length === 7);
check("含 critical 词条（AQL=0 兜底）", DEFECT_DICT_V1.some((d) => d.defaultClass === "critical"));
check("中英双文案非空", DEFECT_DICT_V1.every((d) => d.zh.length > 0 && d.en.length > 0));
check("defectByKey 命中", defectByKey("carton_label_missing_batch")?.defaultClass === "major");
check("defectByKey 未命中返回 undefined（不编造）", defectByKey("not_exists") === undefined);

// ── 6. stage 枚举映射（契约修正②）──
check("stage 映射：pre_dispatch→1 / consolidation→2", STAGE_TO_PHASE.pre_dispatch === 1 && STAGE_TO_PHASE.consolidation === 2);

console.log(`\n═══ M1 判定内核自测：${pass} PASS / ${fail} FAIL ═══`);
process.exit(fail === 0 ? 0 : 1);
