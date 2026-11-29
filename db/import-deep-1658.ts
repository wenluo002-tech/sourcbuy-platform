/**
 * 1688 深采批次 deep_1658_20261130 入库
 * ① 建表 factory_deep_profiles（不存在则建）② 1658 条快照入库 ③ 回补 factories NULL 列
 * 口径：null=页面未展示不补齐；factories 只补 NULL 不覆盖已有值；oem_mode 逗号转斜杠对齐主表格式
 * 运行：npx tsx db/import-deep-1658.ts [jsonl路径]
 */
import { getDb } from "../api/queries/connection";
import { sql } from "drizzle-orm";
import * as fs from "node:fs";

try { process.loadEnvFile(); } catch { /* noop */ }

const BATCH = "deep_1658_20261130";
const JSONL = process.argv[2] || "/tmp/deep1658/result_deep.jsonl";

const db = await getDb();

// ---------- ① 建表 ----------
await db.execute(sql`
CREATE TABLE IF NOT EXISTS factory_deep_profiles (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  factory_id BIGINT UNSIGNED NOT NULL,
  batch VARCHAR(32) NOT NULL,
  orders30d INT NULL,
  pick48h_rate DECIMAL(6,2) NULL,
  fulfill48h_rate DECIMAL(6,2) NULL,
  resp3min_rate DECIMAL(6,2) NULL,
  quality_return_rate DECIMAL(6,2) NULL,
  dispute_rate DECIMAL(6,2) NULL,
  annual_tx BIGINT NULL,
  area_sqm INT NULL,
  employees INT NULL,
  devices INT NULL,
  production_lines INT NULL,
  rd_staff INT NULL,
  new_models_per_year INT NULL,
  biz_mode VARCHAR(128) NULL,
  oem_mode VARCHAR(255) NULL,
  self_sample VARCHAR(32) NULL,
  auth_org VARCHAR(255) NULL,
  cert_names JSON NULL,
  cert_count_declared INT NULL,
  fans INT NULL,
  service_score DECIMAL(3,1) NULL,
  years_on1688 INT NULL,
  repurchase_rate DECIMAL(5,1) NULL,
  main_category VARCHAR(128) NULL,
  found_year INT NULL,
  radar_credit DECIMAL(3,1) NULL,
  radar_production DECIMAL(3,1) NULL,
  radar_rd DECIMAL(3,1) NULL,
  radar_qualification DECIMAL(3,1) NULL,
  radar_operation DECIMAL(3,1) NULL,
  radar_summary TEXT NULL,
  cert_image_count INT NULL,
  cert_images JSON NULL,
  product_image_count INT NULL,
  collected_at TIMESTAMP NULL,
  raw JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_deep_profile_factory (factory_id, batch),
  KEY ix_deep_profile_batch (batch),
  CONSTRAINT fk_deep_profile_factory FOREIGN KEY (factory_id) REFERENCES factories(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
console.log("[1] 表 factory_deep_profiles 就绪");

// ---------- ② 解析 jsonl：每 id 取 status=ok（补采重采在后）----------
const byId = new Map<number, any>();
for (const line of fs.readFileSync(JSONL, "utf8").split("\n")) {
  const s = line.trim();
  if (!s) continue;
  let r: any;
  try { r = JSON.parse(s); } catch { continue; }
  if (r.status !== "ok") continue;
  byId.set(r.id, r); // 后者覆盖前者，补采的新数据赢
}
console.log(`[2] 解析 ok 记录 ${byId.size} 条`);

const num = (v: any) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: any) => (typeof v === "string" && v.trim() ? v.trim() : null);

// ---------- ③ 入库（幂等：删旧批次再插）----------
await db.execute(sql`DELETE FROM factory_deep_profiles WHERE batch = ${BATCH}`);
let inserted = 0, skippedNoFactory = 0;
for (const [id, r] of byId) {
  const [f]: any = await db.execute(sql`SELECT id FROM factories WHERE id = ${id} LIMIT 1`);
  if (!f.length) { skippedNoFactory++; continue; }
  const c = r.card || {}, t = c.trade || {}, b = c.biz || {}, s = c.shop || {}, p = r.profile || {}, img = r.images || {};
  const radar = p.radar || {};
  await db.execute(sql`INSERT INTO factory_deep_profiles
    (factory_id, batch, orders30d, pick48h_rate, fulfill48h_rate, resp3min_rate, quality_return_rate, dispute_rate,
     annual_tx, area_sqm, employees, devices, production_lines, rd_staff, new_models_per_year,
     biz_mode, oem_mode, self_sample, auth_org, cert_names, cert_count_declared,
     fans, service_score, years_on1688, repurchase_rate, main_category, found_year,
     radar_credit, radar_production, radar_rd, radar_qualification, radar_operation, radar_summary,
     cert_image_count, cert_images, product_image_count, collected_at, raw)
    VALUES (${id}, ${BATCH}, ${num(c.orders30d)}, ${num(t.pick48hRate)}, ${num(t.fulfill48hRate)}, ${num(t.resp3minRate)}, ${num(t.qualityReturnRate)}, ${num(t.disputeRate)},
     ${num(b.annualTx)}, ${num(b.areaSqm)}, ${num(b.employees)}, ${num(b.devices)}, ${num(b.productionLines)}, ${num(b.rdStaff)}, ${num(b.newModelsPerYear)},
     ${str(b.bizMode)}, ${str(b.oemMode)}, ${str(b.selfSample)}, ${str(c.authOrg)}, ${Array.isArray(c.certNames) && c.certNames.length ? JSON.stringify(c.certNames) : null}, ${num(c.certCountDeclared)},
     ${num(s.fans)}, ${num(s.serviceScore)}, ${num(s.yearsOn1688)}, ${num(s.repurchaseRate)}, ${str(s.mainCategory)}, ${num(s.foundYear)},
     ${num(radar["企业信用"])}, ${num(radar["生产水平"])}, ${num(radar["研发能力"])}, ${num(radar["经营资质"])}, ${num(radar["经营状况"])}, ${str(p.summary)},
     ${Array.isArray(img.cert) ? img.cert.length : 0}, ${Array.isArray(img.cert) && img.cert.length ? JSON.stringify(img.cert) : null}, ${Array.isArray(img.product) ? img.product.length : 0},
     ${r.ts ? new Date(r.ts) : null}, ${JSON.stringify(r)})`);
  inserted++;
}
console.log(`[3] 深采快照入库 ${inserted} 条（跳过无对应工厂 ${skippedNoFactory}）`);

// ---------- ④ 回补 factories NULL 列（只补空，不覆盖；oem 逗号→斜杠）----------
const backfill = async (col: string, deepCol: string, transform?: (v: any) => any) => {
  const [rows]: any = await db.execute(sql.raw(
    `SELECT d.factory_id, d.${deepCol} v FROM factory_deep_profiles d JOIN factories f ON f.id = d.factory_id
     WHERE d.batch = '${BATCH}' AND d.${deepCol} IS NOT NULL AND f.${col} IS NULL`));
  let n = 0;
  for (const r of rows) {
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

// ---------- ⑤ 验收 ----------
const [v]: any = await db.execute(sql`SELECT COUNT(*) c FROM factory_deep_profiles WHERE batch = ${BATCH}`);
const [r]: any = await db.execute(sql.raw(
  `SELECT COUNT(*) radar_c, AVG(radar_credit IS NOT NULL) _x FROM factory_deep_profiles WHERE batch='${BATCH}'`));
console.log(`[5] 验收：批次总量 ${v[0].c}，雷达五维覆盖 ${r[0].radar_c}`);
process.exit(0);
