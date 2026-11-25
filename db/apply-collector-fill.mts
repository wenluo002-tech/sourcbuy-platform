// 采集数据落地：补缺不覆盖（2026-11-25 罗总任务 2，第一批无争议补缺）
// 1) 命中工厂 images 为空的 → 补 {product:[剥缩略后缀 URLs]}
// 2) main_image 为空的 → 补第一张产品图原图 URL
// 3) repurchase_rate 为空的 → 补采集 shop.repurchaseRate
// 用法: npx tsx db/apply-collector-fill.mts [--write]
import mysql from "mysql2/promise";
import fs from "node:fs";
import * as dotenv from "dotenv";
dotenv.config();
const WRITE = process.argv.includes("--write");
// 1688 缩略后缀: xxx.jpg_60x60q90.jpg → xxx.jpg（保留真实扩展名前的部分）
const stripThumb = (u: string) => u.replace(/(\.(?:jpg|jpeg|png|webp))_.+$/i, "$1");

const rows = fs.readFileSync("/tmp/collector/result_detail.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const conn = await mysql.createConnection(process.env.DATABASE_URL!);
const [dbRows] = await conn.query("SELECT id, member_id, name, images, main_image, repurchase_rate FROM factories") as any[];
const byMember = new Map(dbRows.map((r: any) => [String(r.member_id ?? "").toLowerCase(), r]));

let imgFill = 0, mainFill = 0, repurchaseFill = 0;
const samples: string[] = [];
for (const r of rows) {
  const db = byMember.get(String(r.winport ?? "").toLowerCase());
  if (!db) continue;
  const products: string[] = (r.images?.product ?? []).map(stripThumb).filter((u: string) => /^https?:\/\//i.test(u));
  const dbImgs = db.images ? (typeof db.images === "string" ? JSON.parse(db.images) : db.images) : {};
  const dbHasImgs = Object.values(dbImgs).some((v: any) => Array.isArray(v) && v.length > 0);
  let touched = false;
  const sets: string[] = [];
  const vals: any[] = [];
  if (!dbHasImgs && products.length > 0) {
    sets.push("images = ?");
    vals.push(JSON.stringify({ product: products }));
    imgFill++; touched = true;
  }
  if (!db.main_image && products.length > 0) {
    sets.push("main_image = ?");
    vals.push(products[0]);
    mainFill++; touched = true;
  }
  if (db.repurchase_rate == null && r.card?.shop?.repurchaseRate != null) {
    sets.push("repurchase_rate = ?");
    vals.push(r.card.shop.repurchaseRate);
    repurchaseFill++; touched = true;
  }
  if (touched && WRITE) {
    vals.push(db.id);
    await conn.query(`UPDATE factories SET ${sets.join(", ")} WHERE id = ?`, vals);
  }
  if (touched && samples.length < 5) samples.push(`${db.member_id}: ${sets.join(" + ")}`);
}
console.log(`${WRITE ? "已写入" : "DRY-RUN"}: images 补缺 ${imgFill} 家 / main_image 补缺 ${mainFill} 家 / repurchase_rate 补缺 ${repurchaseFill} 家`);
console.log("样例:\n" + samples.join("\n"));
await conn.end();
