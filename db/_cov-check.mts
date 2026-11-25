import fs from "node:fs";
const rows = fs.readFileSync("/tmp/collector/result_detail.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
// 采集数据自身质量分层
let matched = 0, unmatched = 0;
const cov = { repurchase: 0, years: 0, fans: 0, monthlyBuyers: 0, orders30d: 0,
  pick48h: 0, fulfill48h: 0, resp3min: 0, qualityReturn: 0, dispute: 0,
  area: 0, employees: 0, prodLines: 0, devices: 0, rd: 0, newModels: 0,
  imgProduct: 0, imgCert: 0, certs: 0, bizMode: 0, oemMode: 0, serviceScore: 0, mainCategory: 0, annualTx: 0 };
let imgProductTotal = 0, imgCertTotal = 0;
for (const r of rows) {
  if (r.matched) matched++; else unmatched++;
  const s = r.card?.shop ?? {}, t = r.card?.trade ?? {}, b = r.card?.biz ?? {};
  if (s.repurchaseRate != null) cov.repurchase++;
  if (s.yearsOn1688 != null) cov.years++;
  if (s.fans != null) cov.fans++;
  if (s.serviceScore != null) cov.serviceScore++;
  if (s.mainCategory) cov.mainCategory++;
  if (r.card?.monthlyBuyers != null) cov.monthlyBuyers++;
  if (r.card?.orders30d != null) cov.orders30d++;
  if (t.pick48hRate != null) cov.pick48h++;
  if (t.fulfill48hRate != null) cov.fulfill48h++;
  if (t.resp3minRate != null) cov.resp3min++;
  if (t.qualityReturnRate != null) cov.qualityReturn++;
  if (t.disputeRate != null) cov.dispute++;
  if (b.areaSqm != null) cov.area++;
  if (b.employees != null) cov.employees++;
  if (b.productionLines != null) cov.prodLines++;
  if (b.devices != null) cov.devices++;
  if (b.rdStaff != null) cov.rd++;
  if (b.newModelsPerYear != null) cov.newModels++;
  if (b.annualTx != null) cov.annualTx++;
  if (b.bizMode) cov.bizMode++;
  if (b.oemMode) cov.oemMode++;
  const ip = r.images?.product?.length ?? 0, ic = r.images?.cert?.length ?? 0;
  if (ip > 0) cov.imgProduct++;
  if (ic > 0) cov.imgCert++;
  imgProductTotal += ip; imgCertTotal += ic;
  if ((r.card?.certs?.length ?? 0) > 0) cov.certs++;
}
const n = rows.length;
console.log(`总数 ${n}，matched ${matched} / 未匹配 ${unmatched}`);
for (const [k, v] of Object.entries(cov)) console.log(`${k}: ${v} (${(v / n * 100).toFixed(1)}%)`);
console.log(`图片总量: product ${imgProductTotal} 张 / cert ${imgCertTotal} 张`);
// trade 五硬指标全有的（高价值）
const fullTrade = rows.filter((r) => { const t = r.card?.trade ?? {}; return t.pick48hRate != null && t.fulfill48hRate != null && t.resp3minRate != null && t.qualityReturnRate != null && t.disputeRate != null; }).length;
console.log(`trade 五指标齐全: ${fullTrade} 家`);
// bizMode 分布（贸易商/工厂判断）
const modes: Record<string, number> = {};
for (const r of rows) { const m = r.card?.biz?.bizMode ?? "(空)"; modes[m] = (modes[m] ?? 0) + 1; }
console.log("bizMode 分布:", JSON.stringify(modes));
