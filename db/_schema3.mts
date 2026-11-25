import mysql from "mysql2/promise";
import fs from "node:fs";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [nulls] = await c.query(`SELECT
  SUM(score IS NULL) scoreNull, SUM(location IS NULL) locNull, SUM(province IS NULL) provNull,
  SUM(years IS NULL) yearsNull, SUM(product_count IS NULL) pcNull, SUM(monthly_buyers IS NULL) mbNull
  FROM factories`) as any[];
console.log("NULL 分布:", JSON.stringify(nulls[0]));
const [def] = await c.query(`SELECT COLUMN_NAME, IS_NULLABLE, COLUMN_DEFAULT FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_NAME='factories' AND COLUMN_NAME IN ('score','location','years','product_count','deep_inspected','is_trader','tier','seller_user_id','dup_of')`) as any[];
for (const r of def as any[]) console.log(`${r.COLUMN_NAME}: nullable=${r.IS_NULLABLE} default=${r.COLUMN_DEFAULT}`);
await c.end();
// 采集库外新厂 winport 内部重复检查
const rows = fs.readFileSync("/tmp/collector/result_detail.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const seen = new Map<string, number>();
for (const r of rows) { const k = String(r.winport ?? "").toLowerCase(); seen.set(k, (seen.get(k) ?? 0) + 1); }
const dups = [...seen.entries()].filter(([, n]) => n > 1);
console.log("采集内部重复 winport:", dups.length ? JSON.stringify(dups) : "无");
