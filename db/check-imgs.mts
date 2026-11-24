import mysql from "mysql2/promise";
import * as dotenv from "dotenv";
dotenv.config();
const conn = await mysql.createConnection(process.env.DATABASE_URL!);
const [rows] = await conn.query(
  "SELECT id, name, JSON_LENGTH(images) AS cats, JSON_KEYS(images) AS keys_ FROM factories ORDER BY id LIMIT 8"
) as any[];
let empty = 0, nonempty = 0, sampleUrl = "";
for (const r of rows as any[]) {
  const n = r.cats ?? 0;
  if (n > 0) { nonempty++; } else empty++;
}
console.log("前8家：有图", nonempty, "无图", empty);
const [r2] = await conn.query("SELECT COUNT(*) AS total, SUM(JSON_LENGTH(images) > 0) AS withImgs FROM factories") as any[];
console.log("全库：", r2[0]);
const [r3] = await conn.query("SELECT images FROM factories WHERE JSON_LENGTH(images) > 0 LIMIT 1") as any[];
if (r3[0]) {
  const imgs = r3[0].images;
  const firstCat = Object.keys(imgs)[0];
  console.log("样例分类:", firstCat, "→", imgs[firstCat]?.slice?.(0,2));
}
await conn.end();
