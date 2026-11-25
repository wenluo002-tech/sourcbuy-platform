import mysql from "mysql2/promise";
import fs from "node:fs";
import * as dotenv from "dotenv";
dotenv.config();
const rows = fs.readFileSync("/tmp/collector/result_detail.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing");
const conn = await mysql.createConnection(process.env.DATABASE_URL!);
const [dbRows] = await conn.query("SELECT id, member_id, name, repurchase_rate, area_sqm, employee_count, years, orders_30d, monthly_buyers, is_trader FROM factories") as any[];
const byMember = new Map(dbRows.map((r: any) => [String(r.member_id ?? "").toLowerCase(), r]));
let hit = 0, miss = 0;
const missList: string[] = [];
let enrichRepurchase = 0, enrichArea = 0, enrichEmployee = 0;
const dbMissingAll = { repurchase: 0, area: 0, employee: 0 };
for (const r of rows) {
  const key = String(r.winport ?? "").toLowerCase();
  const db = byMember.get(key);
  if (db) {
    hit++;
    if (!db.repurchase_rate && r.card?.shop?.repurchaseRate != null) enrichRepurchase++;
    if (!db.area_sqm && r.card?.biz?.areaSqm != null) enrichArea++;
    if (!db.employee_count && r.card?.biz?.employees != null) enrichEmployee++;
  } else { miss++; missList.push(`${r.winport}(${String(r.name ?? "").slice(0, 12)})`); }
}
for (const d of dbRows as any[]) {
  if (!d.repurchase_rate) dbMissingAll.repurchase++;
  if (!d.area_sqm) dbMissingAll.area++;
  if (!d.employee_count) dbMissingAll.employee++;
}
console.log(`采集 ${rows.length} 家 → 命中现有库 ${hit} 家 / 库外新厂 ${miss} 家`);
console.log(`命中可补: 复购 ${enrichRepurchase} / 面积 ${enrichArea} / 员工 ${enrichEmployee}`);
console.log(`全库 ${dbRows.length} 家缺口: 复购 ${dbMissingAll.repurchase} / 面积 ${dbMissingAll.area} / 员工 ${dbMissingAll.employee}`);
console.log(`库外样例: ${missList.slice(0, 8).join("、")}`);
await conn.end();
