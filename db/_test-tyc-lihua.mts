// 罗总实测 case 端到端：「利华干果食品有限公司」（缺区划前缀）核查报告管线
process.loadEnvFile();
import { getDb } from "../api/queries/connection";
import { sql as dsql } from "drizzle-orm";
import { runPipeline } from "../api/queries/verification";

const db = getDb();
const r: any = await db.execute(dsql`INSERT INTO verification_reports
  (report_no, user_id, company_name, company_key, locale, product_word)
  VALUES ('SB-VR-TEST-LH01', 999000001, '利华干果食品有限公司', '利华干果食品有限公司', 'zh', '干果')`);
const id = Number(r[0]?.insertId);
console.log("report id:", id, "→ 跑管线…");
const t0 = Date.now();
await runPipeline(id);
const row: any = await db.execute(dsql`SELECT status, error, JSON_EXTRACT(report,'$.meta.companyName') AS meta_name, JSON_EXTRACT(report,'$.matrix[1].detail') AS name_item, JSON_EXTRACT(report,'$.facts.status') AS reg_status FROM verification_reports WHERE id = ${id}`);
const row0 = row[0]?.[0];
console.log(`耗时 ${((Date.now() - t0) / 1000).toFixed(0)}s status=${row0?.status} error=${row0?.error ?? "-"}`);
console.log("企业名称项:", String(row0?.name_item ?? "").slice(0, 220));
console.log("工商状态:", row0?.reg_status);
process.exit(row0?.status === "ready" ? 0 : 1);
