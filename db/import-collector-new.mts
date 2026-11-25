// 库外新厂入库（2026-11-25 罗总拍板 A 方案）：全量挂「培育」档进背调流水线
// 纪律：只入采集实采字段，不编任何能力标签/评分；is_trader 仅 bizMode 明确为经销批发/贸易型时标 1
// 用法: npx tsx db/import-collector-new.mts [--write]
import mysql from "mysql2/promise";
import fs from "node:fs";
import * as dotenv from "dotenv";
dotenv.config();
const WRITE = process.argv.includes("--write");
const stripThumb = (u: string) => u.replace(/(\.(?:jpg|jpeg|png|webp))_.+$/i, "$1");
const TRADER_MODES = new Set(["经销批发", "贸易型"]);

const rows = fs.readFileSync("/mnt/agents/output/collector-archive/result_detail_2669_20261125.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const conn = await mysql.createConnection(process.env.DATABASE_URL!);
const [dbRows] = await conn.query("SELECT member_id FROM factories") as any[];
const existing = new Set(dbRows.map((r: any) => String(r.member_id ?? "").toLowerCase()));

let toInsert = 0, skipDup = 0, skipNoName = 0, traderCnt = 0;
const samples: string[] = [];
for (const r of rows) {
  const memberId = String(r.winport ?? "").trim();
  if (existing.has(memberId.toLowerCase())) { skipDup++; continue; }
  const name = String(r.name ?? "").trim();
  if (!memberId || !name) { skipNoName++; continue; }
  const shop = r.card?.shop ?? {};
  const products: string[] = (r.images?.product ?? []).map(stripThumb).filter((u: string) => /^https?:\/\//i.test(u));
  const tags: string[] = [];
  if (shop.mainCategory) tags.push(shop.mainCategory);
  const isTrader = TRADER_MODES.has(r.card?.biz?.bizMode ?? "") ? 1 : 0;
  if (isTrader) traderCnt++;
  const rec = {
    member_id: memberId,
    name,
    years: shop.yearsOn1688 ?? null,
    repurchase_rate: shop.repurchaseRate ?? null,
    images: products.length ? JSON.stringify({ product: products }) : null,
    main_image: products[0] ?? null,
    tier: "培育",
    score: null,
    is_trader: isTrader,
    deep_inspected: 0,
    tags: tags.length ? JSON.stringify(tags) : null,
  };
  toInsert++;
  if (WRITE) {
    await conn.query(
      "INSERT IGNORE INTO factories (member_id, name, years, repurchase_rate, images, main_image, tier, score, is_trader, deep_inspected, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
      [rec.member_id, rec.name, rec.years, rec.repurchase_rate, rec.images, rec.main_image, rec.tier, rec.score, rec.is_trader, rec.deep_inspected, rec.tags]
    );
  }
  if (samples.length < 5) samples.push(`${rec.member_id} | ${rec.name.slice(0, 16)} | 年限${rec.years} 复购${rec.repurchase_rate} 图${products.length} trader=${rec.is_trader}`);
}
console.log(`${WRITE ? "已写入" : "DRY-RUN"}: 待入库 ${toInsert} 家（跳过库内重复 ${skipDup} / 缺名 ${skipNoName}），其中贸易商标记 ${traderCnt}`);
console.log("样例:\n" + samples.join("\n"));
if (WRITE) {
  const [cnt] = await conn.query("SELECT COUNT(*) c FROM factories") as any[];
  console.log("入库后全库总数:", cnt[0].c);
}
await conn.end();
