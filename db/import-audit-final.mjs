// ═══ 验厂补采最终批入库（2026-12-19，5,516 家，PG 生产线）═══
// 用法（在服务器项目根目录）：
//   DRY=1 node db/import-audit-final.mjs /path/入库_验厂补采_最终_20261219.jsonl   # 预演，不写库
//   DRY=0 node db/import-audit-final.mjs /path/入库_验厂补采_最终_20261219.jsonl   # 正式入库
//
// 纪律（2026-12-10 首批同口径）：
//   ① join key = member_id（唯一索引）；名单 id 与 factories.id 不一致 → 隔离跳过进报告，绝不硬写
//   ② 档案字段只填 NULL（COALESCE），绝不覆盖已有值；audit_checked_at 为幂等断点，重跑零写入
//   ③ 原文含「万」「件」「%」的单位归一只做去单位（58%→58、3件→3），数字本身绝不换算
//   ④ 范围值（如员工「11~50人」）不推断，跳过并计入 format_skipped 报告
//   ⑤ 分批 autocommit + 断点可续跑；入完必须实际 SELECT 抽查并打印覆盖率
import pg from "pg";
import { readFileSync, writeFileSync } from "node:fs";

const DRY = process.env.DRY !== "0";
const file = process.argv[2];
if (!file) {
  console.error("用法: DRY=0 node db/import-audit-final.mjs <入库jsonl路径>");
  process.exit(1);
}
const envText = readFileSync(new URL("../.env", import.meta.url), "utf8");
const url = process.env.DATABASE_URL ?? envText.match(/^DATABASE_URL=(\S+)/m)?.[1];
if (!url) {
  console.error("缺少 DATABASE_URL");
  process.exit(1);
}

const ORGS = ["TUV", "TÜV", "SGS", "INTERTEK", "CTI", "BV"];
function parseOrg(s) {
  if (!s) return null;
  const up = s.toUpperCase();
  for (const o of ORGS) if (up.includes(o)) return o === "TÜV" ? "TUV" : o;
  return null;
}
const cleanStr = (v, max) => {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s || s === "-" || s.toLowerCase() === "null") return null;
  return max ? s.slice(0, max) : s;
};
const intOrNull = (v) => {
  const s = cleanStr(v);
  if (!s) return null;
  const m = s.replace(/,/g, "").match(/^(\d+)(?:件)?$/);
  return m ? parseInt(m[1], 10) : null; // 范围/混杂格式返回 null → 不推断
};
const areaOrNull = (v) => {
  const s = cleanStr(v);
  if (!s) return null;
  const m = s.replace(/,/g, "").match(/^(\d+(?:\.\d+)?)\s*(?:㎡|m²|平方米)?$/i);
  return m ? Math.round(parseFloat(m[1])) : null;
};
const pctOrNull = (v) => {
  const s = cleanStr(v);
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*%?$/);
  return m ? parseFloat(m[1]) : null;
};
const decOrNull = (v) => {
  const s = cleanStr(v);
  if (!s) return null;
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : null;
};

const rows = readFileSync(file, "utf8")
  .split("\n")
  .filter((l) => l.trim())
  .map((l) => JSON.parse(l));
console.log(`读取 ${rows.length} 行，DRY=${DRY ? 1 : 0}（${DRY ? "预演不写库" : "正式写入"}）`);

const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 15000 });
await client.connect();

// ── 预飞检：9 个补采列 + 4 个历史漂移列必须存在（已拍板 schema，GitHub 17a29cf）──
// gitee 分叉点在 17a29cf 之前，PG 库可能缺列；ADD COLUMN IF NOT EXISTS 幂等安全。
// DRY=1 只检查不修改；DRY=0 自动补齐后再导入。
const REQUIRED_COLUMNS = [
  ["found_year", "VARCHAR(8)"],
  ["service_score", "NUMERIC(3,1)"],
  ["fans", "VARCHAR(16)"],
  ["factory_auth", "VARCHAR(255)"],
  ["factory_auth_org", "VARCHAR(32)"],
  ["patent_count", "INTEGER"],
  ["guoshang", "VARCHAR(16)"],
  ["ranking_tags", "VARCHAR(255)"],
  ["audit_checked_at", "TIMESTAMPTZ"],
  ["seller_user_id", "VARCHAR(32)"],
  ["cards_checked_at", "TIMESTAMPTZ"],
  ["shopinfo_checked_at", "TIMESTAMPTZ"],
  ["orders_30d", "INTEGER"],
];
const { rows: colRows } = await client.query(
  `SELECT column_name FROM information_schema.columns WHERE table_name='factories'`);
const have = new Set(colRows.map((r) => r.column_name));
const missingCols = REQUIRED_COLUMNS.filter(([c]) => !have.has(c));
if (missingCols.length) {
  console.log(`缺列 ${missingCols.length} 个：${missingCols.map(([c]) => c).join(", ")}`);
  if (DRY) {
    console.log("DRY=1 不修改库；正式跑（DRY=0）会自动 ADD COLUMN IF NOT EXISTS 补齐");
  } else {
    for (const [c, t] of missingCols) {
      await client.query(`ALTER TABLE factories ADD COLUMN IF NOT EXISTS ${c} ${t}`);
      console.log(`  已补列 ${c} ${t}`);
    }
  }
} else {
  console.log("预飞检：13 列全部在位");
}

let written = 0, already = 0, unmatched = 0, mismatch = 0, formatSkipped = 0;
const unmatchedList = [], mismatchList = [], formatList = [];

for (const r of rows) {
  const memberId = cleanStr(r.member_id, 64);
  if (!memberId) { unmatched++; unmatchedList.push({ id: r.id, name: r.name, reason: "no_member_id" }); continue; }

  const patch = {
    found_year: cleanStr(r.foundYear, 8),
    service_score: decOrNull(r.serviceScore),
    fans: cleanStr(r.fans, 16),
    factory_auth: cleanStr(r.factoryAuth, 255),
    factory_auth_org: parseOrg(r.factoryAuth),
    patent_count: intOrNull(r.patentCount),
    guoshang: cleanStr(r.guoshang, 16),
    ranking_tags: cleanStr(r.rankingTags, 255),
    orders_30d: intOrNull(r.order30d),
    employee_count: intOrNull(r.employees),
    area_sqm: areaOrNull(r.factoryArea),
    repurchase_rate: pctOrNull(r.returnRate),
    years: decOrNull(r.years),
  };
  // 有原始值但解析不出（范围值等）→ 记 format_skipped，绝不推断
  for (const [k, raw] of [["employees", r.employees], ["factoryArea", r.factoryArea]]) {
    if (cleanStr(raw) && ((k === "employees" && patch.employee_count == null) || (k === "factoryArea" && patch.area_sqm == null))) {
      formatSkipped++;
      formatList.push({ id: r.id, member_id: memberId, field: k, raw: String(raw).slice(0, 40) });
    }
  }

  const { rows: found } = await client.query(
    "SELECT id, audit_checked_at FROM factories WHERE member_id=$1 LIMIT 1", [memberId]
  );
  if (!found.length) { unmatched++; unmatchedList.push({ id: r.id, member_id: memberId, name: r.name }); continue; }
  const f = found[0];
  if (String(f.id) !== String(r.id)) {
    mismatch++;
    mismatchList.push({ id: r.id, db_id: f.id, member_id: memberId, name: r.name });
    continue; // 隔离：id 对不上绝不写
  }
  if (f.audit_checked_at) { already++; continue; } // 幂等断点：本批已写

  if (!DRY) {
    await client.query(
      `UPDATE factories SET
         found_year      = COALESCE(found_year, $2),
         service_score   = COALESCE(service_score, $3),
         fans            = COALESCE(fans, $4),
         factory_auth    = COALESCE(factory_auth, $5),
         factory_auth_org= COALESCE(factory_auth_org, $6),
         patent_count    = COALESCE(patent_count, $7),
         guoshang        = COALESCE(guoshang, $8),
         ranking_tags    = COALESCE(ranking_tags, $9),
         orders_30d      = COALESCE(orders_30d, $10),
         employee_count  = COALESCE(employee_count, $11),
         area_sqm        = COALESCE(area_sqm, $12),
         repurchase_rate = COALESCE(repurchase_rate, $13),
         years           = COALESCE(years, $14),
         audit_checked_at= now()
       WHERE member_id=$1 AND audit_checked_at IS NULL`,
      [memberId, patch.found_year, patch.service_score, patch.fans, patch.factory_auth,
       patch.factory_auth_org, patch.patent_count, patch.guoshang, patch.ranking_tags,
       patch.orders_30d, patch.employee_count, patch.area_sqm, patch.repurchase_rate, patch.years]
    );
  }
  written++;
}

// ── 验收：实际 SELECT（入库铁律）──
const { rows: [stat] } = await client.query(`
  SELECT COUNT(*)::int AS total,
         COUNT(audit_checked_at)::int AS audited,
         COUNT(found_year)::int AS found_year,
         COUNT(service_score)::int AS service_score,
         COUNT(fans)::int AS fans,
         COUNT(factory_auth)::int AS factory_auth,
         COUNT(ranking_tags)::int AS ranking_tags,
         COUNT(orders_30d)::int AS orders_30d
  FROM factories`);
console.log("库内现状:", JSON.stringify(stat));
const { rows: sample } = await client.query(
  `SELECT id, member_id, name, found_year, service_score, fans, factory_auth, factory_auth_org, patent_count, guoshang, ranking_tags
   FROM factories WHERE audit_checked_at IS NOT NULL ORDER BY id DESC LIMIT 3`);
console.log("抽查 3 家:", JSON.stringify(sample, null, 1));

const report = {
  ts: new Date().toISOString(), dry: DRY, input_rows: rows.length,
  written, already_done: already, unmatched, mismatch, format_skipped: formatSkipped,
  unmatched_list: unmatchedList, mismatch_list: mismatchList, format_skipped_list: formatList.slice(0, 200),
};
const out = new URL(`./import-audit-final-report-${Date.now()}.json`, import.meta.url).pathname;
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(`完成: 写入 ${written} / 已写过 ${already} / 未匹配 ${unmatched} / id不一致隔离 ${mismatch} / 格式跳过 ${formatSkipped}`);
console.log(`报告: ${out}`);
await client.end();
