import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [rows] = await c.query("SELECT member_id, tags FROM factories WHERE tags IS NOT NULL AND JSON_LENGTH(tags) > 0 LIMIT 5") as any[];
for (const r of rows as any[]) console.log(r.member_id, "→", JSON.stringify(r.tags).slice(0, 160));
const [cnt] = await c.query("SELECT COUNT(tags) n FROM factories") as any[];
console.log("有 tags 的:", cnt[0].n);
await c.end();
