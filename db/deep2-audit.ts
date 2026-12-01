/** 深采第二批质检对账 + 第三批名单生成 */
import { getDb } from "../api/queries/connection";
import { sql } from "drizzle-orm";
import * as fs from "node:fs";

try { process.loadEnvFile(); } catch { /* noop */ }
const db = await getDb();
const BATCH = "deep_1858_20261201";

// ---------- ① 对账：库内批次统计 vs 采集端质检报告 ----------
const [s]: any = await db.execute(sql.raw(`
SELECT COUNT(*) total,
 SUM(orders30d IS NOT NULL) orders30d,
 SUM(pick48h_rate IS NOT NULL AND fulfill48h_rate IS NOT NULL AND resp3min_rate IS NOT NULL AND quality_return_rate IS NOT NULL AND dispute_rate IS NOT NULL) trade6,
 SUM(annual_tx IS NOT NULL AND annual_tx > 0) annual_tx,
 SUM(area_sqm IS NOT NULL) area, SUM(employees IS NOT NULL) emp,
 SUM(devices IS NOT NULL) devices, SUM(production_lines IS NOT NULL) plines,
 SUM(rd_staff IS NOT NULL) rd, SUM(oem_mode IS NOT NULL) oem, SUM(biz_mode IS NOT NULL) bizmode,
 SUM(radar_credit IS NOT NULL) radar, SUM(cert_image_count > 0) cert_imgs,
 SUM(cert_names IS NOT NULL) cert_names, SUM(auth_org IS NOT NULL) auth_org,
 SUM(repurchase_rate IS NOT NULL) repurchase, SUM(fans IS NOT NULL) fans
FROM factory_deep_profiles WHERE batch='${BATCH}'`));
console.log("=== 库内对账（对照采集端报告） ===");
console.log(JSON.stringify(s[0], null, 1));
console.log("采集端: orders30d=535 年交易额非0=128 面积=619 员工=463 设备=457 流水线=456 研发=465 代工=463 经营=628 雷达=1771 验厂图=490 证书名=479 认证机构=463 回头率=1758 粉丝=1208");

// ---------- ② 深采总覆盖 ----------
const [cov]: any = await db.execute(sql`
SELECT COUNT(DISTINCT factory_id) c FROM factory_deep_profiles`);
console.log(`\n=== 深采累计覆盖 ${cov[0].c} 家 ===`);

// ---------- ③ 第三批候选：未深采 + 有 winport + 非 DUP + 缺深采字段优先 ----------
// 先看 factories 有哪些相关列
const [cols]: any = await db.execute(sql`SHOW COLUMNS FROM factories`);
const colNames = cols.map((c: any) => c.Field);
console.log("\nfactories 列（winport 相关）:", colNames.filter((c: string) => /home|member|seller|dup|score|istrader|tier/i.test(c)).join(", "));

const [stat]: any = await db.execute(sql.raw(`
SELECT COUNT(*) total FROM factories f
LEFT JOIN factory_deep_profiles d ON d.factory_id = f.id
WHERE d.factory_id IS NULL AND (f.home IS NOT NULL AND f.home <> '' OR f.member_id IS NOT NULL AND f.member_id <> '')`));
console.log(`未深采且有 home/member_id 候选总数: ${stat[0].total}`);
process.exit(0);
