import * as dotenv from "dotenv";
dotenv.config();
const BASE = process.env.SUNCLUB_BASE ?? "";
const ids = ["730579246386","719146626049","617154115073","645563292391","530655357484","544680807736","693836352622","704163007978","609694944489","37993071278"];
let wOk = 0, dOk = 0, ladder = 0, n = 0;
for (const id of ids) {
  const r = await fetch(`${BASE}/api/alibabaformat/offER?OFFERID=${id}`, { signal: AbortSignal.timeout(15000) });
  const j = await r.json();
  if (!j.Success) continue;
  n++;
  const d = j.Data ?? {};
  const info = d.Tags?.pieceWeightScale?.pieceWeightScaleInfo ?? [];
  const hasW = info.some((x: any) => (x.weight ?? 0) > 0);
  const hasD = info.some((x: any) => (x.length ?? 0) > 0 && (x.width ?? 0) > 0 && (x.height ?? 0) > 0);
  if (hasW) wOk++;
  if (hasD) dOk++;
  // 阶梯价：SKU 报价是否多档（价格区间 >1 档看 SkuMaps 里 distinct price tiers 或报价阶梯字段）
  const ladders = d.PriceRanges ?? d.priceRanges ?? d.LadderPrices ?? [];
  if (Array.isArray(ladders) && ladders.length >= 2) ladder++;
}
console.log(`精确验证 ${n} 条成功样本: 重量 ${wOk}/${n} (${(wOk/n*100).toFixed(0)}%，报告73%) / 长宽高 ${dOk}/${n} (${(dOk/n*100).toFixed(0)}%，报告65%) / 阶梯价≥2档 ${ladder}/${n} (报告20%)`);
