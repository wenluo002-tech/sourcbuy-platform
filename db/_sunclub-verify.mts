import * as dotenv from "dotenv";
dotenv.config();
const BASE = process.env.SUNCLUB_BASE ?? "";
if (!BASE) throw new Error("SUNCLUB_BASE missing");
const ids = ["730579246386","719146626049","617154115073","645563292391","530655357484","544680807736","745708303401","693836352622","772026846966","704163007978","609694944489","37993071278"];
let ok = 0, fail = 0;
const cov = { weight: 0, dims: 0, ladder2: 0, video: 0, saleCount: 0 };
for (const id of ids) {
  try {
    const r = await fetch(`${BASE}/api/alibabaformat/offER?OFFERID=${id}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    if (!j.Success) { fail++; console.log(`${id}: FAIL ${j.Message ?? ""}`); continue; }
    ok++;
    const d = j.Data ?? j.data ?? j;
    const txt = JSON.stringify(d);
    if (/pieceWeight|重量|"weight"/i.test(txt) && !/"weight":\s*0[,\}]/.test(txt)) cov.weight++;
    if (/length|width|height|长|宽|高/i.test(txt)) cov.dims++;
    const skus = d.SkuMaps ?? d.skuMaps ?? [];
    if (/OriginalPrice|阶梯|priceRange|LadderPrice/i.test(txt)) cov.ladder2++;
    if (/video/i.test(txt)) cov.video++;
    const sc = d.SaleCount ?? d.saleCount ?? 0;
    if (sc > 0) cov.saleCount++;
  } catch (e: any) { fail++; console.log(`${id}: ERROR ${e.message}`); }
}
console.log(`\n实测 ${ids.length} 条: 成功 ${ok} / 失败 ${fail}（成功率 ${(ok / ids.length * 100).toFixed(0)}%，报告称 83%）`);
console.log(`字段命中: 重量 ${cov.weight} / 尺寸 ${cov.dims} / 阶梯价痕迹 ${cov.ladder2} / 视频 ${cov.video} / 销量>0 ${cov.saleCount}`);
