import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [r] = await c.query("SELECT member_id, name, tier, years, repurchase_rate, is_trader, deep_inspected, JSON_LENGTH(images) imgkeys FROM factories WHERE member_id IN ('idony1688','qunhai2013','jijihou')") as any[];
for (const x of r as any[]) console.log(x.member_id, "|", x.name, "|", x.tier, "| 年限", x.years, "| 复购", x.repurchase_rate, "| trader", x.is_trader, "| deep", x.deep_inspected, "| imgkeys", x.imgkeys);
await c.end();
