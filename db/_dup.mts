import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [r] = await c.query("SELECT SUM(dup_of IS NOT NULL) dups, SUM(is_trader=1) traders, SUM(dup_of IS NULL AND is_trader=0) visible FROM factories") as any[];
console.log(JSON.stringify(r[0]));
// 新入库的 1,818 家里可见数
const [n] = await c.query("SELECT COUNT(*) c FROM factories WHERE dup_of IS NULL AND is_trader = 0 AND tier='培育' AND deep_inspected=0 AND created_at > '2026-11-25 09:00'") as any[];
console.log("今日新入且可见:", n[0].c);
await c.end();
