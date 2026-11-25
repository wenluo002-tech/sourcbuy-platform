import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [cols] = await c.query("SHOW COLUMNS FROM factories") as any[];
console.log(cols.map((x: any) => x.Field + " : " + x.Type).join("\n"));
const [cnt] = await c.query("SELECT COUNT(*) c FROM factories") as any[];
console.log("TOTAL:", cnt[0].c);
await c.end();
