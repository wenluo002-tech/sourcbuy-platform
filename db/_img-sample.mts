import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const c = await mysql.createConnection(process.env.DATABASE_URL!);
const [rows] = await c.query("SELECT member_id, images, main_image FROM factories WHERE images IS NOT NULL AND JSON_LENGTH(images) > 0 LIMIT 3") as any[];
for (const r of rows as any[]) {
  const imgs = typeof r.images === "string" ? JSON.parse(r.images) : r.images;
  console.log(r.member_id, "keys:", Object.keys(imgs), "| sample:", JSON.stringify(imgs).slice(0, 300));
  console.log("  main_image:", String(r.main_image ?? "").slice(0, 120));
}
await c.end();
