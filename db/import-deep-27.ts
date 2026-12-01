/**
 * 1688 深采第三批新增 27 家入库（batch=deep_27_20261201）
 * 数据源：第三批全量 120 家中 data_source=batch3_new 的 27 行（另 93 家=batch2_reused 复用第二批，已随 deep_1858 在库，不入）
 * 输入：/tmp/deep3_new27.jsonl（python 从 CSV 转出，字段名=CSV 列名）
 * 口径：null=页面未展示不补齐；factories 只补 NULL 不覆盖；oem_mode 逗号转斜杠；幂等=删旧批次再插
 */
import { getDb } from "../api/queries/connection";
import { sql } from "drizzle-orm";
import * as fs from "node:fs";

try { process.loadEnvFile(); } catch { /* noop */ }

const BATCH = "deep_27_20261201";
const JSONL = process.argv[2] || "/tmp/deep3_new27.jsonl";

const db = await getDb();
const num = (v: any) => { const n = Number(v); return v !== "" && v != null && Number.isFinite(n) ? n : null; };
const str = (v: any) => (typeof v === "string" && v.trim() ? v.trim() : null);
const pipeArr = (v: any) => (typeof v === "string" && v.trim() ? v.split("|").map((s) => s.trim()).filter(Boolean) : null);

// 入库前对账：27 个 id 必须全部命中 factories 且名字一致
const rows = fs.readFileSync(JSONL, "utf8").split("\n").filter((s) => s.trim()).map((s) => JSON.parse(s));
console.log(`[1] jsonl ${rows.length} 行`);
let mismatch = 0;
for (const r of rows) {
  const id = Number(r.id);
  const [f]: any = await db.execute(sql`SELECT id, name FROM factories WHERE id = ${id} LIMIT 1`);
  if (!f.length) { console.log(`  ✗ id=${id} 库内不存在`); mismatch++; continue; }
  if (f[0].name !== r.name) { console.log(`  ✗ id=${id} 名字不符: 库=${f[0].name} vs CSV=${r.name}`); mismatch++; }
}
if (mismatch) { console.log(`[×] 对账失败 ${mismatch} 处，中止入库`); process.exit(1); }
console.log(`[2] id/厂名对账 ${rows.length}/${rows.length} 一致`);

await db.execute(sql`DELETE FROM factory_deep_profiles WHERE batch = ${BATCH}`);
let inserted = 0;
for (const r of rows) {
  const id = Number(r.id);
  const certs = pipeArr(r.certImages);
  const certNames = pipeArr(r.certNames);
  await db.execute(sql`INSERT INTO factory_deep_profiles
    (factory_id, batch, orders30d, pick48h_rate, fulfill48h_rate, resp3min_rate, quality_return_rate, dispute_rate,
     annual_tx, area_sqm, employees, devices, production_lines, rd_staff, new_models_per_year,
     biz_mode, oem_mode, self_sample, auth_org, cert_names, cert_count_declared,
     fans, service_score, years_on1688, repurchase_rate, main_category, found_year,
     radar_credit, radar_production, radar_rd, radar_qualification, radar_operation, radar_summary,
     cert_image_count, cert_images, product_image_count, collected_at, raw)
    VALUES (${id}, ${BATCH}, ${num(r.orders30d)}, ${num(r.pick48hRate)}, ${num(r.fulfill48hRate)}, ${num(r.resp3minRate)}, ${num(r.qualityReturnRate)}, ${num(r.disputeRate)},
     ${num(r.annualTx)}, ${num(r.areaSqm)}, ${num(r.employees)}, ${num(r.devices)}, ${num(r.productionLines)}, ${num(r.rdStaff)}, ${num(r.newModelsPerYear)},
     ${str(r.bizMode)}, ${str(r.oemMode)}, ${str(r.selfSample)}, ${str(r.authOrg)}, ${certNames ? JSON.stringify(certNames) : null}, ${num(r.certCountDeclared)},
     ${num(r.fans)}, ${num(r.serviceScore)}, ${num(r.yearsOn1688)}, ${num(r.repurchaseRate)}, ${str(r.mainCategory)}, ${num(r.foundYear)},
     ${num(r["radar_企业信用"])}, ${num(r["radar_生产水平"])}, ${num(r["radar_研发能力"])}, ${num(r["radar_经营资质"])}, ${num(r["radar_经营状况"])}, ${str(r.leidaSummary)},
     ${certs ? certs.length : 0}, ${certs ? JSON.stringify(certs) : null}, ${num(r.productImageCount)},
     ${r.ts ? new Date(r.ts) : null}, ${JSON.stringify(r)})`);
  inserted++;
}
console.log(`[3] 深采快照入库 ${inserted} 条`);

const backfill = async (col: string, deepCol: string, transform?: (v: any) => any) => {
  const [rs]: any = await db.execute(sql.raw(
    `SELECT d.factory_id, d.${deepCol} v FROM factory_deep_profiles d JOIN factories f ON f.id = d.factory_id
     WHERE d.batch = '${BATCH}' AND d.${deepCol} IS NOT NULL AND f.${col} IS NULL`));
  let n = 0;
  for (const r of rs) {
    const v = transform ? transform(r.v) : r.v;
    if (v === null || v === undefined || v === "") continue;
    await db.execute(sql.raw(`UPDATE factories SET ${col} = ${typeof v === "number" ? v : `'${String(v).replace(/'/g, "''")}'`} WHERE id = ${r.factory_id} AND ${col} IS NULL`));
    n++;
  }
  console.log(`[4] factories.${col} 回补 ${n} 家`);
};
await backfill("employee_count", "employees");
await backfill("area_sqm", "area_sqm");
await backfill("repurchase_rate", "repurchase_rate");
await backfill("oem_mode", "oem_mode", (v) => String(v).replace(/\s*,\s*/g, "/"));

const [v]: any = await db.execute(sql`SELECT COUNT(*) c FROM factory_deep_profiles WHERE batch = ${BATCH}`);
const [t]: any = await db.execute(sql`SELECT COUNT(*) c FROM factory_deep_profiles`);
console.log(`[5] 验收：批次 ${v[0].c} 条；深采累计 ${t[0].c} 条`);
process.exit(0);
