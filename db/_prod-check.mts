import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [t] = await c.query("SHOW TABLES LIKE '%product%'") as any[];
console.log("产品相关表:", JSON.stringify(t));
try {
  const [cnt] = await c.query("SELECT COUNT(*) c FROM products") as any[];
  console.log("products 总数:", cnt[0].c);
  const [cols] = await c.query("SHOW COLUMNS FROM products") as any[];
  console.log("列:", (cols as any[]).map((x: any) => x.Field).join(", "));
} catch (e: any) { console.log("products 表:", e.message); }
await c.end();
