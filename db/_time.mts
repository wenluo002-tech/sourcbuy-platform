import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [r] = await c.query("SELECT member_id, created_at, synced_at FROM factories WHERE member_id='idony1688'") as any[];
console.log("新厂时间戳:", JSON.stringify(r[0]));
const [t] = await c.query("SELECT NOW() dbnow, @@session.time_zone tz") as any[];
console.log("DB 时间:", JSON.stringify(t[0]));
// 用 created_at 今天（按 DB 时间）统计新入
const [n] = await c.query("SELECT COUNT(*) c FROM factories WHERE tier='培育' AND deep_inspected=0 AND dup_of IS NULL AND is_trader=0 AND DATE(created_at)=CURDATE()") as any[];
console.log("按 DB 日期今日新入可见:", n[0].c);
await c.end();
