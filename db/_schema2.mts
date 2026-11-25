import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
// slug 样例 + 命名规则
const [slugs] = await c.query("SELECT member_id, slug, name FROM factories ORDER BY id DESC LIMIT 5") as any[];
for (const r of slugs as any[]) console.log("slug样例:", r.member_id, "→", r.slug, "|", r.name);
// score vs tier 分布
const [dist] = await c.query("SELECT tier, COUNT(*) n, MIN(score) mn, MAX(score) mx, AVG(score) av FROM factories GROUP BY tier") as any[];
for (const r of dist as any[]) console.log(`tier=${r.tier} n=${r.n} score ${r.mn}~${r.mx} avg=${Number(r.av).toFixed(1)}`);
// 索引（member_id 唯一约束?）
const [idx] = await c.query("SHOW INDEX FROM factories") as any[];
const uniq = new Set((idx as any[]).filter((i) => i.Non_unique === 0).map((i) => i.Key_name + ":" + i.Column_name));
console.log("唯一索引:", [...uniq].join(", "));
// is_trader NULL 值情况
const [tr] = await c.query("SELECT is_trader, COUNT(*) n FROM factories GROUP BY is_trader") as any[];
console.log("is_trader 分布:", JSON.stringify(tr));
await c.end();
