import mysql from "mysql2/promise";
import fs from "node:fs";
import * as dotenv from "dotenv";
dotenv.config();
const rows = fs.readFileSync("/tmp/collector/result_detail.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const conn = await mysql.createConnection(process.env.DATABASE_URL!);
const [dbRows] = await conn.query("SELECT id, member_id, name, years, images, main_image, product_count, tier, deep_inspected, is_trader FROM factories") as any[];
const byMember = new Map(dbRows.map((r: any) => [String(r.member_id ?? "").toLowerCase(), r]));

// 全库缺口
let noYears = 0, noImages = 0, noMainImage = 0, zeroProduct = 0;
const tierDist: Record<string, number> = {};
for (const d of dbRows as any[]) {
  if (d.years == null) noYears++;
  const imgs = d.images ? (Array.isArray(d.images) ? d.images : Object.values(JSON.parse(typeof d.images === "string" ? d.images : JSON.stringify(d.images)))) : [];
  if (!imgs.length) noImages++;
  if (!d.main_image) noMainImage++;
  if (!d.product_count) zeroProduct++;
  tierDist[d.tier ?? "(空)"] = (tierDist[d.tier ?? "(空)"] ?? 0) + 1;
}
console.log(`全库 ${dbRows.length}: 缺years ${noYears} / 缺images ${noImages} / 缺mainImage ${noMainImage} / product_count=0 ${zeroProduct}`);
console.log("tier 分布:", JSON.stringify(tierDist));

// 命中 851：采集能补什么
let hitYears = 0, hitImages = 0, hitServiceScore = 0, yearsConflict = 0;
const newFactories: any[] = [];
for (const r of rows) {
  const key = String(r.winport ?? "").toLowerCase();
  const db = byMember.get(key);
  if (db) {
    if (db.years == null && r.card?.shop?.yearsOn1688 != null) hitYears++;
    const dbImgs = db.images ? Object.values(typeof db.images === "string" ? JSON.parse(db.images) : db.images).flat() : [];
    if (!dbImgs.length && (r.images?.product?.length ?? 0) > 0) hitImages++;
  } else {
    newFactories.push(r);
  }
}
console.log(`命中可补: years ${hitYears} / images(整厂无图) ${hitImages}`);
console.log(`库外新厂 ${newFactories.length} 家质量分层:`);
const nf = { full: 0, card: 0, thin: 0 };
const catDist: Record<string, number> = {};
for (const r of newFactories) {
  const s = r.card?.shop ?? {};
  const hasRepurchase = s.repurchaseRate != null, hasYears = s.yearsOn1688 != null, hasScore = s.serviceScore != null;
  if (hasRepurchase && hasYears && hasScore) nf.full++;
  else if (hasYears || hasScore) nf.card++;
  else nf.thin++;
  const c = s.mainCategory ?? "(无)";
  catDist[c] = (catDist[c] ?? 0) + 1;
}
console.log(`  三要素全(复购+年限+服务分): ${nf.full} / 部分: ${nf.card} / 薄: ${nf.thin}`);
const topCats = Object.entries(catDist).sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log("库外新厂类目 TOP12:", JSON.stringify(Object.fromEntries(topCats)));
await conn.end();
